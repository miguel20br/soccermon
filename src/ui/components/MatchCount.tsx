import { type CSSProperties, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { playSfx } from '../../game/audio';
import { useT } from '../../i18n/react';
import { TIER_NAMES } from '../../store/medals';
import type { CountItem, MedalNear, MedalUp } from '../../store/tally';
import { type LevelPrize, levelRank, XP_RULES, xpLevel } from '../../store/xp';
import { Burst, coinLadder, useBeats } from '../kit/moment-fx';
import { MEDAL_GLYPH, MedalDisc } from '../profile/Medals';
import { reduceMotionOn } from '../reduce-motion';
import { PackArt } from './CardPack';
import { CountUp } from './CountUp';
import { DayDots } from './DayDots';
import { HudIcon } from './MatchHud';
import { PixelTrophy } from './PixelTrophy';
import { cardSprite } from './PokeCard';

/**
 * A contagem do fim da partida (onda 1 do "number go up"; ADR 0010 e 0011): o que a partida deu, um número por vez,
 * entre o apito e o Resultado, no palco da revelação (MatchReveal). Cada um conta, estoura e voa pro bolso embaixo do
 * placar (o lugar dele até o Resultado); o último fica, com o "Ver resultado". Tocar adianta.
 */
type Beat = 'in' | 'count' | 'pop' | 'fly' | 'done';
/**
 * Conta, estoura e voa pro bolso; o último (e com Reduzir movimento, todos) não voa: fica até o toque. Curta porque se
 * repete toda partida (~1 s por número: um UT cheio, 8 números, cabe em ~8 s).
 */
const FLY = [
    ['in', 0],
    ['count', 120],
    ['pop', 560],
    ['fly', 760],
    ['done', 1000],
] as const satisfies readonly (readonly [Beat, number])[];
/** Título novo (raro: 5 na vida toda): a placa fica uns 2 s no palco antes de voar. */
const RANK_FLY = [
    ['in', 0],
    ['count', 120],
    ['pop', 560],
    ['fly', 2600],
    ['done', 2840],
] as const satisfies readonly (readonly [Beat, number])[];
const STAY = [
    ['in', 0],
    ['count', 120],
    ['pop', 560],
    ['done', 760],
] as const satisfies readonly (readonly [Beat, number])[];

/** O número rola até o estouro (`count` → `pop`). */
const COUNT_MS = 420;
const plus = (n: number) => `+${n}`;
const PLUS_RECORDS = new Set(['bestMargin', 'bestUpset']);
const frac = (pts: number, step: number) => (pts % step) / step;
/** Quanto da barra do nível o XP enche. */
const xpFrac = (xp: number) => {
    const l = xpLevel(xp);
    return l.n / l.goal;
};

/** A estrela do nível (a da barra de cima), grande, com o número contornado. */
function LevelStar({ children }: { children: ReactNode }) {
    return (
        <span className="res-lv mc-star">
            <b className="cb-num">{children}</b>
        </span>
    );
}

/** "+100 Fichas · Pacote Grande · Pick Ouro": o que o nível novo deu. */
function usePrizeLine() {
    const { t, tn, d } = useT();
    return (p: LevelPrize) =>
        [
            p.fichas ? `+${p.fichas} ${t('result.count.fichas')}` : '',
            p.big ? tn('result.count.bigPacks', p.big) : '',
            ...p.picks.map((m) => t('ultimate.pick.metal', { metal: d.common.metal[m] })),
        ]
            .filter(Boolean)
            // cada prêmio inteiro numa linha: quebra só entre eles ("Pick / Prata" ficava órfão no 390)
            .map((s) => s.replace(/ /g, '\u00a0'))
            .join(' · ');
}

function MedalArt({ up, big = false }: { up: Pick<MedalUp, 'id' | 'tier'>; big?: boolean }) {
    return (
        <MedalDisc
            glyph={MEDAL_GLYPH[up.id] ?? 'pokebola'}
            tier={up.tier}
            className={big ? 'mc-medal' : 'mc-medal-sm'}
        />
    );
}

/** O bolso: um chip por número que já voou (os que ainda vão vir esperam apagados, guardando o lugar). */
export function CountPocket({ items, on }: { items: readonly CountItem[]; on: (k: number) => boolean }) {
    const { t } = useT();
    if (!items.length) return null;
    return (
        <div className="mc-pocket" aria-hidden>
            {items.map((c, k) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: a ordem da contagem é a chave
                <span key={k} data-pocket={k} className={`mc-chip${on(k) ? ' is-on' : ''}`}>
                    {c.kind === 'money' || c.kind === 'fichas' ? (
                        <>
                            <HudIcon kind="coin" />
                            {c.kind === 'money' ? `+${t('shop.money', { n: c.n })}` : plus(c.n)}
                        </>
                    ) : c.kind === 'pass' ? (
                        <>
                            <HudIcon kind="crown" />
                            {plus(c.pass.to - c.pass.from)}
                        </>
                    ) : c.kind === 'xp' ? (
                        <>
                            <HudIcon kind="star" />
                            {`${plus(c.xp.to - c.xp.from)} XP`}
                        </>
                    ) : c.kind === 'level' ? (
                        <>
                            <HudIcon kind="star" />
                            {c.to}
                        </>
                    ) : c.kind === 'chest' ? (
                        <HudIcon kind="chest" />
                    ) : c.kind === 'evo' ? (
                        <>
                            <img className="pixel" src={cardSprite(c.evo)} alt="" />
                            {`${c.evo.to}/${c.evo.of}`}
                        </>
                    ) : c.kind === 'record' ? (
                        <>
                            <HudIcon kind="cup" />
                            {c.hit.to}
                        </>
                    ) : (
                        <MedalArt up={c.up} />
                    )}
                </span>
            ))}
        </div>
    );
}

/** "Artilheiro Ouro: faltam 12": discreto, embaixo do botão do fim, uma vez por degrau. */
export function NearLine({ near }: { near: MedalNear | null | undefined }) {
    const { tn, d } = useT();
    if (!near) return null;
    return (
        <p className="mc-near k-pop">
            <MedalArt up={near} />
            {tn('result.count.near', near.left, {
                medal: d.profile.medals.names[near.id] ?? near.id,
                tier: d.profile.medals.tiers[TIER_NAMES[near.tier]],
            })}
        </p>
    );
}

/** Um número da contagem: entra, conta (a barra enche), estoura e voa pro chip `pocket` do bolso. */
export function CountStep({
    item,
    pocket,
    last,
    onNext,
    near,
}: {
    item: CountItem;
    /** O chip do bolso pra onde ele voa. */
    pocket: number;
    last: boolean;
    onNext: () => void;
    near?: MedalNear | null;
}) {
    const { t, tn, d } = useT();
    const prizeLine = usePrizeLine();
    const reduce = reduceMotionOn();
    // o último (e com Reduzir movimento, todos) fica no palco: não voa
    const flies = !last && !reduce;
    /** Título novo (10, 20, 30, 40, 50): a placa do metal carimba depois do estouro do nível. */
    const rank = item.kind === 'level' && levelRank(item.to) > levelRank(item.from) ? levelRank(item.to) : 0;
    const { beat, past, to } = useBeats(flies ? (rank ? RANK_FLY : FLY) : STAY);
    const hero = useRef<HTMLDivElement>(null);
    const btn = useRef<HTMLButtonElement>(null);
    const [fly, setFly] = useState<CSSProperties | null>(null);
    const big = item.kind === 'record' || item.kind === 'medal' || item.kind === 'level' || item.kind === 'chest';
    // sons: a escada de moedinhas enquanto conta, o estouro no fim
    useEffect(() => {
        if (beat === 'in') playSfx('whoosh');
        else if (beat === 'count') {
            if (item.kind === 'money' || item.kind === 'fichas') return coinLadder(5, 70);
            if (item.kind === 'pass' || item.kind === 'evo' || item.kind === 'xp') return coinLadder(4, 90);
            playSfx('thud');
        } else if (beat === 'pop') playSfx(big ? 'goal' : 'select');
    }, [beat, item, big]);
    // o voo: do meio do palco até o chip do bolso (medido; o palco tem zoom, então a conta volta pra escala dele)
    useLayoutEffect(() => {
        if (beat !== 'fly' || !hero.current) return;
        const chip = document.querySelector(`.mc-pocket [data-pocket="${pocket}"]`);
        if (!chip) return;
        const a = hero.current.getBoundingClientRect();
        const b = chip.getBoundingClientRect();
        const k = a.width / (hero.current.offsetWidth || a.width) || 1;
        setFly({
            '--fx': `${(b.left + b.width / 2 - (a.left + a.width / 2)) / k}px`,
            '--fy': `${(b.top + b.height / 2 - (a.top + a.height / 2)) / k}px`,
        } as CSSProperties);
    }, [beat, pocket]);
    useEffect(() => {
        if (beat === 'done' && !last && !reduce) onNext();
    }, [beat, last, reduce, onNext]);
    const shown = past('pop');
    useEffect(() => {
        if (shown) btn.current?.focus({ preventScroll: true });
    }, [shown]);
    const tap = () => (shown ? !last && onNext() : to('pop'));
    const counting = past('count');

    let title = '';
    let art: ReactNode = null;
    let num: ReactNode = null;
    let label = '';
    let bar: [number, number] | null = null;
    let chip = '';
    let dots: ReactNode = null;
    if (item.kind === 'xp') {
        const x = item.xp;
        title = t('result.count.xp');
        art = <LevelStar>{xpLevel(x.from).level}</LevelStar>;
        num = <CountUp from={0} to={counting ? x.to - x.from : 0} ms={COUNT_MS} format={(v) => `${plus(v)} XP`} />;
        bar = [xpFrac(x.from), x.up ? 1 : xpFrac(x.to)];
        if (x.double) chip = t('result.count.double');
        // a 1ª do dia acende a bolinha dela
        if (x.lit)
            dots = (
                <DayDots
                    lit={counting ? x.lit : x.lit - 1}
                    fresh={counting}
                    rests={x.rests}
                    label={t('result.count.days', { n: x.lit })}
                />
            );
    } else if (item.kind === 'level') {
        title = t('result.count.level');
        art = (
            <LevelStar>
                <CountUp from={item.from} to={counting ? item.to : item.from} ms={COUNT_MS} />
            </LevelStar>
        );
        label = prizeLine(item.prize);
    } else if (item.kind === 'chest') {
        title = t('result.count.chest');
        art = (
            <span className="mc-pack">
                <PackArt look="" />
            </span>
        );
        label = t('result.count.chestPrize', { pack: t('ultimate.packs.mini'), n: XP_RULES.chest });
    } else if (item.kind === 'money' || item.kind === 'fichas') {
        title = t(item.kind === 'money' ? 'result.count.money' : 'result.count.fichas');
        art = <HudIcon kind="coin" className="mc-icon" />;
        num = (
            <CountUp
                from={0}
                to={counting ? item.n : 0}
                ms={COUNT_MS}
                format={(x) => (item.kind === 'money' ? `+${t('shop.money', { n: x })}` : plus(x))}
            />
        );
        label = item.kind === 'money' ? (item.sub ?? '') : '';
    } else if (item.kind === 'pass') {
        const p = item.pass;
        title = t('result.count.pass');
        art = <HudIcon kind="crown" className="mc-icon" />;
        num = <CountUp from={0} to={counting ? p.to - p.from : 0} ms={COUNT_MS} format={plus} />;
        bar = [frac(p.from, p.step), p.marks.length ? 1 : frac(p.to, p.step)];
        if (p.marks.length) chip = tn('ultimate.result.marks', p.marks.length, { n: p.marks.join(', ') });
    } else if (item.kind === 'evo') {
        const e = item.evo;
        title = t('result.count.evo');
        art = <img className="pixel mc-mon" src={cardSprite(e)} alt="" />;
        num = <CountUp from={e.from} to={counting ? e.to : e.from} ms={COUNT_MS} format={(x) => `${x}/${e.of}`} />;
        label = d.ultimate.evo.stat[e.role];
        bar = [e.from / e.of, Math.min(1, e.to / e.of)];
        if (e.to >= e.of) chip = t('ultimate.evo.ready');
    } else if (item.kind === 'record') {
        const h = item.hit;
        const f = PLUS_RECORDS.has(h.id) ? plus : String;
        title = t('result.count.record');
        art = h.mon ? (
            <img className="pixel mc-mon" src={cardSprite(h.mon)} alt="" />
        ) : (
            <PixelTrophy kind="taca" metal="ouro" className="mc-trophy" />
        );
        num = <CountUp from={h.from} to={counting ? h.to : h.from} ms={COUNT_MS} format={f} />;
        label = d.result.count.records[h.id];
    } else {
        const up = item.up;
        title = t('result.count.medal');
        art = <MedalArt up={up} big />;
        label = `${d.profile.medals.names[up.id] ?? up.id} ${d.profile.medals.tiers[TIER_NAMES[up.tier]]}`;
    }

    return (
        // biome-ignore lint/a11y/useKeyWithClickEvents: o botão do fim tem o teclado; o toque só adianta
        // biome-ignore lint/a11y/noStaticElementInteractions: idem
        <div className={`mr-reveal mc-step is-${item.kind} b-${beat}`} onClick={tap}>
            <div className="mr-head">
                {counting && <h2 className={`mr-title k-pop${big ? ' is-gold' : ''}`}>{title}</h2>}
            </div>
            <div
                ref={hero}
                className={`mc-hero${flies && (beat === 'fly' || beat === 'done') ? ' is-fly' : ''}`}
                style={fly ?? undefined}
            >
                <span className="mc-art">
                    {art}
                    {shown && <Burst n={big ? 18 : 10} d={big ? 100 : 70} />}
                </span>
                {num && <b className="mc-num cb-num">{num}</b>}
                {label && <span className="mc-label">{label}</span>}
                {bar && (
                    <span className="mc-bar">
                        <i style={{ '--p': counting ? bar[1] : bar[0] } as CSSProperties} />
                    </span>
                )}
                {chip && shown && <span className="mc-mark k-pop">{chip}</span>}
                {rank > 0 && shown && (
                    <span className={`mc-rank lv-rank-${rank}`}>
                        <small>{t('result.count.rank')}</small>
                        {d.profile.level.ranks[rank]}
                        <i className="cb-shine" aria-hidden />
                    </span>
                )}
                {dots}
            </div>
            <div className="mr-foot mc-foot">
                {shown && (last || reduce) && (
                    <button
                        type="button"
                        ref={btn}
                        className="btn confirm big mr-go k-pop"
                        onClick={(e) => {
                            e.stopPropagation();
                            onNext();
                        }}
                    >
                        {last ? t('result.reveal.go') : t('common.ui.continue')}
                    </button>
                )}
                {shown && last && <NearLine near={near} />}
            </div>
        </div>
    );
}
