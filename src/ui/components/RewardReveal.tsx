import { type CSSProperties, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { playSfx } from '../../game/audio';
import { type TKey, tn } from '../../i18n';
import type { Lang } from '../../i18n/lang';
import { useT } from '../../i18n/react';
import type { DesafioItem } from '../../store/desafio-natal';
import { useGame } from '../../store/game-store';
import { type RevealDest, revealDest, shiftReveal, useReveal } from '../../store/reveal';
import { titleClass } from '../../store/title-codes';
import { Burst, coinLadder, useBeats } from '../kit/moment-fx';
import { useWipeBusy } from '../kit/wipe-store';
import { titleName } from '../profile/club';
import { RARE_ORNAMENT } from '../profile/ornaments';
import { reduceMotionOn } from '../reduce-motion';
import { PACK_NAME_KEY, packArt } from '../ultimate/pack-art';
import { HudIcon } from './MatchHud';

type T = (key: TKey, vars?: Record<string, string | number>) => string;
export const fmtInt = (n: number, lang: Lang) => n.toLocaleString(lang === 'pt' ? 'pt-BR' : 'en-US');

/** O nome, a linha do que vem e onde o prêmio fica (a tela de prêmio e o painel do Desafio de Natal). */
export function prizeText(item: DesafioItem, t: T, lang: Lang): { name: string; hint: string; where: string } {
    const packs = t('natal.reveal.wherePacks');
    switch (item.kind) {
        case 'ornament': {
            const rare = item.id === RARE_ORNAMENT;
            return {
                name: t(rare ? 'natal.item.star' : 'natal.item.ornament'),
                hint: t(rare ? 'natal.item.starHint' : 'natal.item.ornamentHint'),
                where: t('natal.reveal.whereProfile'),
            };
        }
        case 'fichas':
            return {
                name: t('natal.item.fichas', { n: fmtInt(item.n, lang) }),
                hint: t('natal.item.fichasHint'),
                where: t('natal.reveal.whereFichas'),
            };
        case 'title':
            return {
                name: t('natal.item.title', { name: titleName(item.id) }),
                hint: t('natal.item.titleHint'),
                where: t('natal.reveal.whereTitle'),
            };
        case 'pick': {
            const gold = item.pick.min === 'ouro';
            return {
                name: t(gold ? 'natal.item.pickGold' : 'natal.item.pick'),
                hint: t(gold ? 'natal.item.pickGoldHint' : 'natal.item.pickHint'),
                where: packs,
            };
        }
        case 'pack':
            return {
                name: item.pack === 'big' ? tn('natal.item.bigN', item.n, {}, lang) : t(PACK_NAME_KEY[item.pack]),
                hint: t(
                    item.pack === 'evmini'
                        ? 'natal.item.evMiniHint'
                        : item.pack === 'evbig'
                          ? 'natal.item.evBigHint'
                          : 'natal.item.bigHint',
                ),
                where: packs,
            };
    }
}

/** O desenho do prêmio: o pacote de verdade, o título com o visual dele, a moeda, o enfeite. */
export function PrizeArt({ item }: { item: DesafioItem }) {
    const { lang } = useT();
    switch (item.kind) {
        case 'pack':
        case 'pick': {
            const gold = item.kind === 'pick' && item.pick.min === 'ouro';
            const art = item.kind === 'pick' ? `evento-${item.pick.event}` : packArt(item.pack);
            const n = item.kind === 'pack' ? item.n : 1;
            return (
                <span className={`dn-art dn-art-pack${gold ? ' is-gold' : ''}`}>
                    {n > 1 && (
                        <img className="dn-packimg dn-back" src={`assets/ui/pacotes/${lang}/${art}.png`} alt="" />
                    )}
                    <img className="dn-packimg" src={`assets/ui/pacotes/${lang}/${art}.png`} alt="" decoding="async" />
                    {n > 1 && <b className="dn-art-x cb-num">x{n}</b>}
                </span>
            );
        }
        case 'fichas':
            return (
                <span className="dn-art dn-art-coin">
                    <b className="cb-num">{item.n}</b>
                </span>
            );
        case 'title':
            return (
                <span className="dn-art dn-art-title">
                    <span className="dn-title-plate">
                        <span className={titleClass(item.id)}>{titleName(item.id)}</span>
                    </span>
                </span>
            );
        case 'ornament':
            return (
                <span className={`dn-art dn-art-orn${item.id === RARE_ORNAMENT ? ' is-rare' : ''}`}>
                    <HudIcon kind={item.id === RARE_ORNAMENT ? 'star' : 'sparkle'} />
                </span>
            );
    }
}

/** Pra onde o prêmio voa (o lugar dele na tela); sem ele na tela (fora do Time Ultimate), sobe e some. */
export const DEST_EL: Record<RevealDest, string> = {
    shop: '#ut-tab-shop',
    fichas: '.ut-wallet',
    profile: '[data-reveal-dest="profile"]',
};
const DEST_KEY = {
    shop: 'natal.reveal.toShop',
    fichas: 'natal.reveal.toFichas',
    profile: 'natal.reveal.toProfile',
} as const;

type Beat = 'drop' | 'land' | 'shake' | 'open' | 'show';
const BEATS = [
    ['drop', 0],
    ['land', 380],
    ['shake', 760],
    ['open', 2050],
    ['show', 2550],
] as const satisfies readonly (readonly [Beat, number])[];
/** O voo até o lugar do prêmio (ms); o lugar pula quando ele chega. */
const FLY_MS = 640;
const HIT_MS = 420;

/**
 * Tela de prêmio, no molde "Prêmio novo" (E-08, ADR 0010): cada prêmio da fila (`store/reveal.ts`), um por vez. O
 * presente de pixel cai, quica, treme três vezes subindo o tom e a tampa voa; o prêmio sobe girando, e embaixo só o
 * nome, 1 linha e o botão que diz o destino. Tocar nele faz o prêmio voar até o lugar dele (pacote → aba Loja, Fichas →
 * o contador, título e enfeite → Perfil) e o número de lá pular (as Fichas e a Loja seguram o valor até ele chegar:
 * `heldFichas`, `heldPacks`). Sem o lugar na tela, o prêmio sobe e some. Só na Home e no Time Ultimate, nunca por cima
 * de uma transição ou do selo de missão (UnlockNotice). Tocar no presente abre na hora; Esc manda pro lugar. Reduzir
 * movimento: nasce aberto e chega na hora.
 */
export function RewardReveal() {
    const queue = useReveal((s) => s.queue);
    const free = useGame((s) => (s.screen === 'home' || s.screen === 'ultimate') && s.unlockQueue.length === 0);
    const busy = useWipeBusy();
    // cada prêmio monta o seu (as batidas recomeçam); a chave é a posição na leva
    const [n, setN] = useState(0);
    useEffect(() => {
        if (!queue.length) setN(0);
    }, [queue.length]);
    const r = queue[0];
    if (!r || !free || busy) return null;
    return (
        <PrizeMoment
            key={n}
            item={r.item}
            onArrive={() => {
                setN((x) => x + 1);
                shiftReveal();
            }}
        />
    );
}

function PrizeMoment({ item, onArrive }: { item: DesafioItem; onArrive: () => void }) {
    const { t, lang } = useT();
    const id = useId();
    const { beat, past, to } = useBeats(BEATS);
    const [fly, setFly] = useState<CSSProperties | null>(null);
    const art = useRef<HTMLSpanElement>(null);
    const btn = useRef<HTMLButtonElement>(null);
    const txt = prizeText(item, t, lang);
    const dest = revealDest(item);
    useEffect(() => {
        if (beat === 'land') playSfx('thud');
        else if (beat === 'shake') return coinLadder(3, 420);
        else if (beat === 'open') playSfx('goal');
    }, [beat]);
    useEffect(() => {
        if (beat === 'show') btn.current?.focus({ preventScroll: true });
    }, [beat]);
    const send = () => {
        if (fly) return;
        const goal = document.querySelector(DEST_EL[dest]);
        const box = goal?.getBoundingClientRect();
        const from = art.current?.getBoundingClientRect();
        const dx = from && box ? box.left + box.width / 2 - (from.left + from.width / 2) : 0;
        const dy = from && box ? box.top + box.height / 2 - (from.top + from.height / 2) : -window.innerHeight * 0.6;
        playSfx('whoosh');
        setFly({ '--fx': `${dx}px`, '--fy': `${dy}px` } as CSSProperties);
        window.setTimeout(
            () => {
                // o lugar pula quando o prêmio chega (o número dele muda junto: a fila anda)
                if (goal) {
                    goal.classList.remove('mfx-hit');
                    void (goal as HTMLElement).offsetWidth;
                    goal.classList.add('mfx-hit');
                    window.setTimeout(() => goal.classList.remove('mfx-hit'), HIT_MS);
                    playSfx('select', 1.5);
                }
                onArrive();
            },
            reduceMotionOn() ? 0 : FLY_MS,
        );
    };
    const show = past('show');
    return createPortal(
        <div
            className={`rr-back b-${beat} to-${dest}${fly ? ' is-flying' : ''}`}
            role="dialog"
            aria-modal="true"
            aria-labelledby={id}
            onKeyDown={(e) => {
                if (e.key !== 'Escape') return;
                if (show) send();
                else to('show');
            }}
        >
            <i className="rr-rays" aria-hidden />
            <button
                type="button"
                className="rr-hit"
                onClick={() => (show ? undefined : to('open'))}
                aria-label={t('natal.reveal.open')}
                tabIndex={show ? -1 : 0}
            />
            <div className="rr-stage">
                {!show && <GiftCrate open={past('open')} />}
                {beat === 'open' && <Burst n={20} d={120} />}
                {past('open') && (
                    <span ref={art} className="rr-art" style={fly ?? undefined}>
                        <PrizeArt item={item} />
                    </span>
                )}
            </div>
            <div className="rr-text">
                <h2 id={id} className="rr-name" hidden={!show}>
                    {txt.name}
                </h2>
                {show && (
                    <>
                        <p className="rr-hint">{txt.hint}</p>
                        <button type="button" ref={btn} className="btn confirm big rr-go" onClick={send}>
                            {t(DEST_KEY[dest])}
                        </button>
                    </>
                )}
            </div>
        </div>,
        document.body,
    );
}

/**
 * O presente de prêmio em pixel art (16x16, a mesma geometria do presente do Ditto), em azul da transmissão com fita
 * dourada; `open` = a tampa voa.
 */
function GiftCrate({ open }: { open: boolean }) {
    return (
        <span className={`rr-crate${open ? ' is-open' : ''}`}>
            <svg viewBox="0 -2 16 18" shapeRendering="crispEdges" aria-hidden>
                <g className="rr-crate-body">
                    <rect x="1" y="7" width="14" height="9" fill="#2f63d6" />
                    <rect x="12" y="7" width="3" height="9" fill="#2049a8" />
                    <rect x="1" y="7" width="14" height="1" fill="#14307a" />
                    <rect x="1" y="15" width="14" height="1" fill="#14307a" />
                    <rect x="7" y="7" width="2" height="9" fill="#f2c230" />
                    <rect x="3" y="9" width="1" height="1" fill="#7fb0ff" />
                    <rect x="4" y="10" width="1" height="1" fill="#7fb0ff" />
                </g>
                <g className="rr-crate-lid">
                    <rect x="0" y="4" width="16" height="3" fill="#4a82f0" />
                    <rect x="13" y="4" width="3" height="3" fill="#2f63d6" />
                    <rect x="0" y="4" width="16" height="1" fill="#7fb0ff" />
                    <rect x="7" y="4" width="2" height="3" fill="#ffd84a" />
                    <rect x="3" y="1" width="4" height="3" fill="#ffd84a" />
                    <rect x="4" y="2" width="2" height="1" fill="#c8961e" />
                    <rect x="9" y="1" width="4" height="3" fill="#ffd84a" />
                    <rect x="10" y="2" width="2" height="1" fill="#c8961e" />
                    <rect x="7" y="2" width="2" height="2" fill="#f2c230" />
                </g>
            </svg>
            <i className="rr-crate-glow" aria-hidden />
        </span>
    );
}
