import { type CSSProperties, type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import type { SfxName } from '../../game/audio';
import { useT } from '../../i18n/react';
import { DAILY_TZ } from '../../store/daily';
import { useGame } from '../../store/game-store';
import { utNow } from '../../store/ultimate/clock';
import { ClockCtx, useSceneClock } from '../ambientes/clock';
import { type FieldAnim, FieldSprite } from '../ambientes/FieldSprite';
import { reduceMotionOn } from '../reduce-motion';
import { PackImg } from './pack-art';
import './ditto-gift.css';

/**
 * O presente de Natal do Time Ultimate, que é o Ditto disfarçado (conceito aprovado pelo Miguel, `?lab=presente&v=d` na
 * branch presente-conceitos). Na mesma língua do Ditto no jogo: o Transformar da partida (amassa como gelatina, pisca
 * em branco acelerando, explode em anel roxo duplo).
 * - Do começo do evento de Natal até 24/12 ("Abre em N dias"): respira parado e, com o slide na tela, faz uma gracinha
 *   sorteada a cada poucos segundos, mais seguidas e mais agitadas perto do dia 25; de noite (Brasília) cochila. Tocar
 *   dá uma reação. Com Reduzir movimento fica parado.
 * - De 25/12 a 05/01 ("Chegou!"): pula de ansiedade com a cara do Ditto; o toque abre (amassa, pisca, explode com o
 *   grito do Ditto) e sai o Ditto de gorro com o Pick de Natal; no fim o prêmio vem pelo `ultimateGift` (o mesmo
 *   caminho de sempre: um por save, na tela de prêmio).
 */

/** As gracinhas de antes do dia 25 (ms de cada uma). */
export const GAGS = {
    espiada: 2600,
    gota: 1500,
    espirro: 2000,
    arvore: 2600,
    pikachu: 2300,
    meowth: 3900,
    doce: 3800,
    neve: 3600,
    fuga: 3200,
    antenas: 2800,
    cutucada: 3600,
    snorlax: 5600,
    jiggly: 5400,
} as const;
/** A tremedeira só faltando até 3 dias; o soninho só de noite (no lugar das outras). */
const EXTRA = { tremedeira: 1800, soninho: 4400 } as const;
/** Reações ao toque antes do dia 25. */
const TAPS = { risada: 1300, esconde: 1900, bravo: 1300 } as const;
export type Gag = keyof typeof GAGS | keyof typeof EXTRA | keyof typeof TAPS;
const DUR: Record<Gag, number> = { ...GAGS, ...EXTRA, ...TAPS };

/** Quanto mais perto do dia 25, mais agitado: 0 até 8 dias antes, 1 na véspera. */
export const hypeOf = (days: number) => Math.min(1, Math.max(0, (8 - days) / 7));

/** A próxima gracinha: nenhuma com Reduzir movimento ou no dia; de noite o soninho; perto do dia 25 a tremedeira. */
export function nextGag(
    o: { days: number; night: boolean; reduce: boolean; last?: Gag | null },
    r: () => number = Math.random,
): Gag | null {
    if (o.reduce || o.days <= 0) return null;
    if (o.night) return 'soninho';
    const near: Gag[] = o.days <= 3 ? ['tremedeira', 'tremedeira'] : [];
    const pool = [...(Object.keys(GAGS) as Gag[]), ...near].filter((g) => g !== o.last);
    return pool[Math.floor(r() * pool.length)];
}

/** Espera até a próxima (ms): 3,4 a 5,6 s longe do dia 25, 1,4 a 2,4 s na véspera. */
export const gagWait = (days: number, r: () => number = Math.random) => {
    const h = hypeOf(days);
    return 3400 - 2000 * h + r() * (2200 - 1200 * h);
};

const hourFmt = new Intl.DateTimeFormat('en-US', { timeZone: DAILY_TZ, hour: 'numeric', hourCycle: 'h23' });
/** De noite em Brasília (22h às 6h) o presente cochila. */
export const nightAt = (now: number) => {
    const h = Number(hourFmt.format(now));
    return h >= 22 || h < 6;
};

/** Os efeitos de cada gracinha: [som, tom, em que fração dela]. Só os que já existem (audio.ts). */
const SOUND: Partial<Record<Gag, [SfxName, number, number][]>> = {
    espiada: [['thud', 1.8, 0.86]],
    espirro: [['whoosh', 1.3, 0.46]],
    meowth: [['whoosh', 1.4, 0.55]],
    doce: [['select', 1.6, 0.4]],
    neve: [['whoosh', 0.9, 0.66]],
    fuga: [
        ['whoosh', 1, 0.12],
        ['thud', 1.6, 0.7],
    ],
    cutucada: [
        ['select', 2, 0.4],
        ['kick', 1.4, 0.58],
    ],
    risada: [['select', 1.5, 0]],
    bravo: [['back', 1, 0]],
};
/** O áudio (zzfx) carrega na hora do primeiro som, como no CupBar. */
const audio = (f: (a: typeof import('../../game/audio')) => void) => void import('../../game/audio').then(f);
/** Os que trazem um Pokémon (o sprite só baixa quando a gracinha sai). */
const VISITS = new Set<Gag>(['meowth', 'cutucada', 'snorlax', 'jiggly']);

type Beat = 'squash' | 'blink' | 'pop' | 'pack';
const BEATS: [Beat, number][] = [
    ['blink', 420],
    ['pop', 1150],
    ['pack', 1750],
];
/** O prêmio entra depois do Ditto levantar o Pick (a tela de prêmio vem por cima). */
export const GIVE_MS = 3400;

/** Na tela de verdade: com o slide visível (o carrossel e a rolagem cortam) e a página aberta. */
function useOnScreen(ref: RefObject<HTMLElement | null>) {
    const [on, setOn] = useState(false);
    useEffect(() => {
        const el = ref.current;
        if (!el || typeof IntersectionObserver === 'undefined') return;
        let inView = false;
        const sync = () => setOn(inView && !document.hidden);
        const io = new IntersectionObserver(
            ([e]) => {
                inView = e.isIntersecting;
                sync();
            },
            { threshold: 0.6 },
        );
        io.observe(el);
        document.addEventListener('visibilitychange', sync);
        return () => {
            io.disconnect();
            document.removeEventListener('visibilitychange', sync);
        };
    }, [ref]);
    return on;
}

const pickOf = <T,>(xs: readonly T[], not?: T | null) => {
    const ok = xs.filter((x) => x !== not);
    return ok[Math.floor(Math.random() * ok.length)];
};

/** O número grande no "Abre em N dias". */
const bigNumber = (s: string) =>
    // biome-ignore lint/suspicious/noArrayIndexKey: pedaços fixos do texto
    s.split(/(\d+)/).map((x, i) => (i % 2 ? <em key={i}>{x}</em> : x));

/** Tempo da rolagem suave até o presente antes de ele abrir. */
const SCROLL_MS = 320;
/** Quanto rolar pra caixa `r` ficar inteira entre o topo e a barra de baixo (`bar` px), com 12 px de folga; 0 se já cabe. */
export function giftScroll(r: { top: number; bottom: number }, vh: number, bar: number): number {
    const room = vh - bar - 12;
    if (r.bottom > room) return Math.min(r.bottom - room, Math.max(0, r.top - 12));
    if (r.top < 0) return r.top - 12;
    return 0;
}
/** A altura da barra de baixo do Time Ultimate (`--ut-nav-h`; deitado ela é a coluna da esquerda e vale 0). */
const navHeight = (el: Element) => Number.parseFloat(getComputedStyle(el).getPropertyValue('--ut-nav-h')) || 0;

export function DittoGift({ days, small = false }: { days: number; small?: boolean }) {
    const { t, tn } = useT();
    const ref = useRef<HTMLButtonElement>(null);
    const seen = useOnScreen(ref);
    const reduce = useGame((s) => reduceMotionOn(s.settings.reduceMotion));
    const give = useGame((s) => s.ultimateGift);
    const day = days <= 0;
    const [beat, setBeat] = useState<Beat | null>(null);
    const [gag, setGag] = useState<{ g: Gag | null; n: number; last?: Gag }>({ g: null, n: 0 });
    // no dev e nas prévias, `&gag=nome` repete uma gracinha só (prints e GIFs)
    const [forced] = useState(() =>
        __SMOKE__ ? (new URLSearchParams(location.search).get('gag') as Gag | null) : null,
    );
    const timers = useRef<number[]>([]);
    useEffect(() => () => timers.current.forEach(clearTimeout), []);
    const at = (ms: number, f: () => void) => {
        timers.current = [...timers.current.slice(-12), window.setTimeout(f, ms)];
    };
    const play = (g: Gag) => {
        // som só depois de a pessoa ter tocado na página (sem isso o navegador bloqueia e reclama no console)
        if (navigator.userActivation?.hasBeenActive === false) return;
        for (const [name, pitch, f] of SOUND[g] ?? []) at(f * DUR[g], () => audio((a) => a.playSfx(name, pitch)));
    };
    const start = (g: Gag) => {
        setGag((x) => ({ g, n: x.n + 1, last: x.last }));
        play(g);
    };
    // as gracinhas: uma de cada vez, só com o slide na tela, nunca com Reduzir movimento, nem no dia ou abrindo
    // biome-ignore lint/correctness/useExhaustiveDependencies: `start` só agenda (muda a cada render)
    useEffect(() => {
        if (day || beat) return;
        if (gag.g) {
            const id = window.setTimeout(() => setGag((x) => ({ g: null, n: x.n, last: x.g ?? x.last })), DUR[gag.g]);
            return () => clearTimeout(id);
        }
        if (!seen || reduce) return;
        const id = window.setTimeout(
            () => {
                const g = forced ?? nextGag({ days, night: nightAt(utNow()), reduce, last: gag.last });
                if (g) start(g);
            },
            forced ? 900 : gagWait(days),
        );
        return () => clearTimeout(id);
    }, [day, beat, gag.g, gag.last, seen, reduce, days]);
    const tap = () => {
        if (beat) return;
        if (!day) {
            if (!reduce) start(pickOf(Object.keys(TAPS) as Gag[], gag.g));
            return;
        }
        const cry = () => audio((a) => a.playCry(132, useGame.getState().settings.cries));
        // o presente inteiro à vista, acima da barra de baixo, antes de abrir (QA 05/12: em 390x844 ele fica na dobra e
        // o "Era o Ditto!" acontecia meio atrás da barra)
        const el = ref.current;
        const dy = el ? giftScroll(el.getBoundingClientRect(), window.innerHeight, navHeight(el)) : 0;
        if (dy) window.scrollBy({ top: dy, behavior: reduce ? 'auto' : 'smooth' });
        const wait = dy && !reduce ? SCROLL_MS : 0;
        if (reduce) {
            setBeat('pack');
            cry();
            at(900, () => give());
            return;
        }
        at(wait, () => setBeat('squash'));
        for (const [b, ms] of BEATS) at(wait + ms, () => setBeat(b));
        at(wait + BEATS[1][1], cry);
        at(wait + GIVE_MS, () => give());
    };
    const g = !day && !beat ? (gag.g ?? 'none') : null;
    const face = day ? 'smile' : g === 'risada' ? 'happy' : g === 'bravo' ? 'angry' : null;
    const shown = beat === 'pop' || beat === 'pack';
    const clock = useSceneClock(seen && (shown || (!!gag.g && VISITS.has(gag.g))));
    return (
        <button
            ref={ref}
            type="button"
            className={`dg-slide${small ? ' dg-small' : ' panel bc-surface bc-stripe ut-block ut-hl-slide is-event'} is-${beat ? 'open' : day ? 'day' : 'soon'}${beat ? ` beat-${beat}` : ''}${g ? ` gag-${g}` : ''}`}
            style={{ '--dur': `${g && g !== 'none' ? DUR[g] : 2400}ms`, '--hype': hypeOf(days) } as CSSProperties}
            disabled={!!beat}
            onClick={tap}
            aria-label={day ? t('ultimate.gift.open') : undefined}
        >
            <ClockCtx.Provider value={clock}>
                <span className="dg-stage">
                    <span className="dg-glow" aria-hidden />
                    {!shown && <DittoBox key={`box${gag.n}`} face={face} />}
                    {g === 'espirro' && <Puff key={`sneeze${gag.n}`} at={0.46} />}
                    {g === 'neve' && <Puff key={`snow${gag.n}`} at={0.66} />}
                    {(g === 'soninho' || g === 'jiggly') && <Zz key={`zz${gag.n}`} className="dg-zz-box" />}
                    {gag.g && g === gag.g && VISITS.has(g) && <Visitor key={`visit${gag.n}`} gag={gag.g} />}
                    {shown && <Pop />}
                    {day && (
                        // o Ditto já baixa no dia 25 (sai da explosão sem piscar vazio); aparece no estouro
                        <span className={`dg-ditto${shown ? ' on' : ''}`} aria-hidden>
                            <FieldSprite
                                id={132}
                                anim="Idle"
                                dir={0}
                                scale={3}
                                hat="lab"
                                style={{ position: 'absolute' }}
                            />
                        </span>
                    )}
                    {beat === 'pack' && (
                        <span className="dg-pack" aria-hidden>
                            <PackImg art="evento-natal-2026" />
                            <i className="dg-shine" />
                        </span>
                    )}
                </span>
            </ClockCtx.Provider>
            <span className="dg-text">
                <span className="bc-lbl">{t('ultimate.gift.label')}</span>
                {shown ? (
                    <>
                        <b className="dg-big dg-gold dg-popin">{t('ultimate.gift.ditto')}</b>
                        {beat === 'pack' && <small className="dg-popin">{t('ultimate.gift.pick')}</small>}
                    </>
                ) : day ? (
                    <>
                        <b className="dg-big dg-gold">{t('ultimate.gift.day')}</b>
                        {!beat && <small>{t('ultimate.gift.dayLine')}</small>}
                    </>
                ) : (
                    <>
                        <b className="dg-big">{bigNumber(tn('ultimate.gift.soon', days))}</b>
                        <small>{t('ultimate.gift.soonLine')}</small>
                    </>
                )}
            </span>
        </button>
    );
}

/**
 * O presente em pixel art (16x16). Atrás da tampa, a fresta roxa com os olhinhos (aparece quando a tampa levanta);
 * `face` = a cara do Ditto na frente da caixa (dia 25: sorriso; no toque: rindo ou bravo). Orelhas, rabo, antenas,
 * braço, doce, neve, suor e a árvore ficam escondidos até a gracinha deles.
 */
type Face = 'smile' | 'happy' | 'angry' | null;
const INK = '#2a0e14';
const GOO = '#b98ad6';
const GOO2 = '#9a6cc0';
const SNOW = '#f4f8ff';
type Px = [number, number, number, number, string];
const rects = (xs: Px[]) =>
    xs.map(([x, y, w, h, fill]) => (
        <rect key={`${x},${y},${w},${fill}`} x={x} y={y} width={w} height={h} fill={fill} />
    ));
/** O bastão de doce deitado no chão, à esquerda (a gancho virado pra caixa). */
const CANDY: Px[] = [
    [-6, 15, 1, 1, '#ffffff'],
    [-5, 15, 1, 1, '#e04650'],
    [-4, 15, 1, 1, '#ffffff'],
    [-3, 15, 1, 1, '#e04650'],
    [-2, 14, 1, 1, '#ffffff'],
    [-2, 13, 1, 1, '#e04650'],
    [-3, 12, 1, 1, '#ffffff'],
    [-4, 12, 1, 1, '#e04650'],
    [-5, 13, 1, 1, '#ffffff'],
];
/** A neve que junta na tampa (em cima das abas do laço e nos cantos). */
const SNOW_A: Px[] = [
    [0, 3, 3, 1, SNOW],
    [13, 3, 3, 1, SNOW],
    [3, 0, 4, 1, SNOW],
    [9, 0, 4, 1, SNOW],
    [7, 1, 2, 1, SNOW],
];
const SNOW_B: Px[] = [
    [0, 2, 2, 1, '#dfe9fb'],
    [14, 2, 2, 1, '#dfe9fb'],
    [4, -1, 2, 1, '#dfe9fb'],
    [10, -1, 2, 1, '#dfe9fb'],
    [7, 0, 2, 1, '#dfe9fb'],
];
function DittoBox({ face }: { face: Face }) {
    return (
        <span className="dg-boxwrap">
            <svg className="dg-box" viewBox="0 -4 16 22" shapeRendering="crispEdges" aria-hidden>
                <g className="dg-candy">{rects(CANDY)}</g>
                <g className="dg-arm">
                    {rects([
                        [-3, 12, 4, 2, GOO],
                        [-3, 13, 4, 1, GOO2],
                        [-6, 12, 3, 3, GOO],
                        [-6, 14, 3, 1, GOO2],
                        [-6, 12, 1, 1, '#d9b8ee'],
                    ])}
                </g>
                <g className="dg-goo">
                    <rect x="11" y="16" width="3" height="1" fill={GOO} />
                    <rect x="12" y="17" width="1" height="1" fill={GOO2} />
                </g>
                <g className="dg-tail">
                    <rect x="15" y="11" width="2" height="2" fill="#8a5a20" />
                    <rect x="16" y="9" width="2" height="2" fill="#f7d02c" />
                    <rect x="17" y="7" width="2" height="2" fill="#f7d02c" />
                    <rect x="18" y="4" width="3" height="3" fill="#f7d02c" />
                </g>
                <g className="dg-ears">
                    <rect x="2" y="-3" width="2" height="5" fill="#f7d02c" />
                    <rect x="2" y="-3" width="2" height="2" fill="#1a1020" />
                    <rect x="12" y="-3" width="2" height="5" fill="#f7d02c" />
                    <rect x="12" y="-3" width="2" height="2" fill="#1a1020" />
                </g>
                <g className="dg-body">
                    <rect x="1" y="4" width="14" height="3" fill={GOO} />
                    <g className="dg-peek">
                        <rect x="5" y="5" width="1" height="1" fill="#1a1020" />
                        <rect x="10" y="5" width="1" height="1" fill="#1a1020" />
                    </g>
                    <rect x="1" y="7" width="14" height="9" fill="#c8323a" />
                    <rect x="12" y="7" width="3" height="9" fill="#9c2230" />
                    <rect x="1" y="7" width="14" height="1" fill="#7a1a26" />
                    <rect x="7" y="7" width="2" height="9" fill="#f2c230" />
                    {face === 'smile' && (
                        <g>
                            <rect x="4" y="10" width="1" height="2" fill={INK} />
                            <rect x="11" y="10" width="1" height="2" fill={INK} />
                            <rect x="5" y="13" width="1" height="1" fill={INK} />
                            <rect x="6" y="14" width="4" height="1" fill={INK} />
                            <rect x="10" y="13" width="1" height="1" fill={INK} />
                        </g>
                    )}
                    {face === 'happy' && (
                        <g>
                            <rect x="3" y="11" width="1" height="1" fill={INK} />
                            <rect x="4" y="10" width="1" height="1" fill={INK} />
                            <rect x="5" y="11" width="1" height="1" fill={INK} />
                            <rect x="10" y="11" width="1" height="1" fill={INK} />
                            <rect x="11" y="10" width="1" height="1" fill={INK} />
                            <rect x="12" y="11" width="1" height="1" fill={INK} />
                            <rect x="5" y="13" width="6" height="1" fill={INK} />
                            <rect x="6" y="14" width="4" height="1" fill="#7a1a26" />
                        </g>
                    )}
                    {face === 'angry' && (
                        <g>
                            <rect x="3" y="9" width="1" height="1" fill={INK} />
                            <rect x="4" y="10" width="2" height="1" fill={INK} />
                            <rect x="12" y="9" width="1" height="1" fill={INK} />
                            <rect x="10" y="10" width="2" height="1" fill={INK} />
                            <rect x="4" y="11" width="1" height="1" fill={INK} />
                            <rect x="11" y="11" width="1" height="1" fill={INK} />
                            <rect x="6" y="14" width="4" height="1" fill={INK} />
                        </g>
                    )}
                    {/* a mastigada do doce: a boca de gelatina na frente do embrulho */}
                    <g className="dg-chew">
                        {rects([
                            [4, 11, 8, 2, GOO],
                            [5, 13, 6, 1, GOO],
                            [5, 11, 1, 1, '#ffffff'],
                            [10, 12, 1, 1, '#e04650'],
                        ])}
                    </g>
                </g>
                <g className="dg-lid">
                    <rect x="0" y="4" width="16" height="3" fill="#e04650" />
                    <rect x="13" y="4" width="3" height="3" fill="#b4303c" />
                    <rect x="7" y="4" width="2" height="3" fill="#ffd84a" />
                    <g className="dg-bow">
                        <rect x="3" y="1" width="4" height="3" fill="#ffd84a" />
                        <rect x="4" y="2" width="2" height="1" fill="#c8961e" />
                        <rect x="9" y="1" width="4" height="3" fill="#ffd84a" />
                        <rect x="10" y="2" width="2" height="1" fill="#c8961e" />
                    </g>
                    <g className="dg-ant">
                        <g className="dg-antL">
                            {rects([
                                [5, -2, 1, 6, '#ffd84a'],
                                [4, -5, 3, 3, '#ffd84a'],
                                [4, -5, 1, 1, '#fff3b0'],
                                [6, -3, 1, 1, '#c8961e'],
                            ])}
                        </g>
                        <g className="dg-antR">
                            {rects([
                                [10, -2, 1, 6, '#ffd84a'],
                                [9, -5, 3, 3, '#ffd84a'],
                                [9, -5, 1, 1, '#fff3b0'],
                                [11, -3, 1, 1, '#c8961e'],
                            ])}
                        </g>
                    </g>
                    <rect x="7" y="2" width="2" height="2" fill="#f2c230" />
                    <g className="dg-snow">
                        <g className="dg-snowA">{rects(SNOW_A)}</g>
                        <g className="dg-snowB">{rects(SNOW_B)}</g>
                    </g>
                </g>
                <g className="dg-sweat">
                    {rects([
                        [17, 2, 1, 1, '#d8efff'],
                        [16, 3, 3, 2, '#7ab8ff'],
                        [17, 5, 1, 1, '#4a88d8'],
                    ])}
                </g>
                <g className="dg-flakes">
                    {[2, 6, 9, 13, 4, 11].map((x, k) => (
                        <rect
                            key={x}
                            x={x}
                            y={-12}
                            width="1"
                            height="1"
                            fill={SNOW}
                            style={{ '--k': k } as CSSProperties}
                        />
                    ))}
                </g>
            </svg>
            <Tree />
        </span>
    );
}

/** A arvorezinha que o Ditto vira (callback do News #3): estrela, enfeites e os olhinhos dele. */
const TREE: Px[] = [
    [7, -4, 2, 1, '#ffd84a'],
    [6, -3, 4, 1, '#ffd84a'],
    [7, -2, 2, 1, '#ffd84a'],
    [7, -1, 2, 2, '#3fa34d'],
    [6, 1, 4, 2, '#3fa34d'],
    [5, 3, 6, 2, '#3fa34d'],
    [4, 5, 8, 3, '#3fa34d'],
    [3, 8, 10, 2, '#3fa34d'],
    [2, 10, 12, 3, '#3fa34d'],
    [8, -1, 1, 2, '#2c7a38'],
    [8, 1, 2, 2, '#2c7a38'],
    [9, 3, 2, 2, '#2c7a38'],
    [10, 5, 2, 3, '#2c7a38'],
    [11, 8, 2, 2, '#2c7a38'],
    [11, 10, 3, 3, '#2c7a38'],
    [7, 13, 2, 3, '#7a4a2a'],
    [6, 2, 1, 1, '#e04650'],
    [9, 4, 1, 1, '#ffd84a'],
    [4, 9, 1, 1, '#7ab8ff'],
    [11, 7, 1, 1, '#e04650'],
    [3, 12, 1, 1, '#ffd84a'],
    [12, 11, 1, 1, '#7ab8ff'],
    [8, 10, 1, 1, '#e04650'],
    [6, 6, 1, 1, INK],
    [9, 6, 1, 1, INK],
];
function Tree() {
    return (
        <svg className="dg-tree" viewBox="0 -4 16 22" shapeRendering="crispEdges" aria-hidden>
            {rects(TREE)}
        </svg>
    );
}

/** A nuvem de neve do espirro (e da neve sacudida da tampa), em `at` da gracinha. */
function Puff({ at }: { at: number }) {
    return (
        <span className="dg-puff" aria-hidden style={{ '--at': at } as CSSProperties}>
            {Array.from({ length: 12 }, (_, i) => (
                <i
                    // biome-ignore lint/suspicious/noArrayIndexKey: lista fixa
                    key={i}
                    style={
                        {
                            '--a': `${-70 + (i / 11) * 140}deg`,
                            '--d': `${26 + (i % 4) * 9}px`,
                            '--s': `${i % 3 === 0 ? 6 : 4}px`,
                        } as CSSProperties
                    }
                />
            ))}
        </span>
    );
}

/** Os "z" do sono subindo (pixel art), um atrás do outro. */
function Zz({ className }: { className: string }) {
    return (
        <span className={`dg-zz ${className}`} aria-hidden>
            {[0, 1, 2].map((k) => (
                <svg
                    key={k}
                    viewBox="0 0 4 4"
                    shapeRendering="crispEdges"
                    style={{ '--k': k } as CSSProperties}
                    aria-hidden
                >
                    <rect x="0" y="0" width="4" height="1" fill="#e8f0ff" />
                    <rect x="2" y="1" width="1" height="1" fill="#e8f0ff" />
                    <rect x="1" y="2" width="1" height="1" fill="#e8f0ff" />
                    <rect x="0" y="3" width="4" height="1" fill="#e8f0ff" />
                </svg>
            ))}
        </span>
    );
}

/** As notinhas da Jigglypuff. */
function Notes() {
    return (
        <span className="dg-notes" aria-hidden>
            {[0, 1, 2].map((k) => (
                <svg
                    key={k}
                    viewBox="0 0 4 6"
                    shapeRendering="crispEdges"
                    style={{ '--k': k } as CSSProperties}
                    aria-hidden
                >
                    <rect x="2" y="0" width="1" height="5" fill="#ffe3f1" />
                    <rect x="3" y="0" width="1" height="2" fill="#ffe3f1" />
                    <rect x="0" y="4" width="3" height="2" fill="#ffe3f1" />
                </svg>
            ))}
        </span>
    );
}

/** O "!" do susto. */
const Bang = () => (
    <svg className="dg-bang" viewBox="0 0 3 5" shapeRendering="crispEdges" aria-hidden>
        <rect x="1" y="0" width="1" height="3" fill="#ffd84a" />
        <rect x="1" y="4" width="1" height="1" fill="#ffd84a" />
    </svg>
);

/**
 * Os visitantes (sprites do jogo): cada passo é [ms, nome do passo (classe is-<nome>), animação, direção]. Entram pela
 * esquerda e saem por ela.
 * - Meowth ladrão: fareja e leva o bote do presente.
 * - Pikachu de gorro: cutuca a caixa, ela pula e ele leva o susto.
 * - Snorlax: senta do lado e dorme; a caixa tenta empurrar.
 * - Jigglypuff: canta, a caixa dorme e ela fica brava.
 */
type Step = [number, string, FieldAnim, number];
const VISIT: Partial<Record<Gag, { id: number; scale: number; hat?: 'lab'; steps: Step[] }>> = {
    meowth: {
        id: 52,
        scale: 3,
        steps: [
            [0, 'in', 'Walk', 2],
            [1200, 'sniff', 'Idle', 2],
            [2250, 'flee', 'Walk', 6],
        ],
    },
    cutucada: {
        id: 25,
        scale: 2,
        hat: 'lab',
        steps: [
            [0, 'in', 'Walk', 2],
            [1150, 'poke', 'Idle', 2],
            [2050, 'scare', 'Idle', 6],
            [2500, 'flee', 'Walk', 6],
        ],
    },
    snorlax: {
        id: 143,
        scale: 2,
        steps: [
            [0, 'in', 'Walk', 2],
            [1500, 'sit', 'Idle', 0],
            [4700, 'flee', 'Walk', 6],
        ],
    },
    jiggly: {
        id: 39,
        scale: 3,
        steps: [
            [0, 'in', 'Walk', 2],
            [1000, 'sing', 'Pose', 0],
            [3600, 'mad', 'Idle', 0],
            [4500, 'flee', 'Walk', 6],
        ],
    },
};
function Visitor({ gag }: { gag: Gag }) {
    const v = VISIT[gag];
    const [i, setI] = useState(0);
    useEffect(() => {
        const ids = (v?.steps ?? []).slice(1).map(([ms], k) => window.setTimeout(() => setI(k + 1), ms));
        return () => ids.forEach(clearTimeout);
    }, [v]);
    if (!v) return null;
    const [, step, anim, dir] = v.steps[i];
    const extra: Record<string, ReactNode> = {
        'meowth:flee': <Bang />,
        'cutucada:scare': <Bang />,
        'cutucada:flee': <Bang />,
        'snorlax:sit': <Zz className="dg-zz-mon" />,
        'jiggly:sing': <Notes />,
        'jiggly:mad': <Bang />,
    };
    return (
        <span className={`dg-visitor dg-v-${gag} is-${step}`}>
            <FieldSprite id={v.id} anim={anim} dir={dir} scale={v.scale} hat={v.hat} style={{ position: 'absolute' }} />
            {extra[`${gag}:${step}`]}
        </span>
    );
}

/** A explosão do Transformar: clarão, anel roxo duplo, faíscas roxas e os pedaços do embrulho voando. */
const SHARDS = ['#c8323a', '#ffd84a', '#e04650', '#c39bd3', '#ffffff', '#9a6cc0'];
function Pop() {
    return (
        <span className="dg-pop" aria-hidden>
            <i className="dg-flash" />
            <i className="dg-ring" />
            <i className="dg-ring dg-ring2" />
            {Array.from({ length: 18 }, (_, i) => (
                <i
                    // biome-ignore lint/suspicious/noArrayIndexKey: lista fixa
                    key={i}
                    className="dg-shard"
                    style={
                        {
                            '--a': `${(i / 18) * 360 + (i % 4) * 9}deg`,
                            '--d': `${44 + (i % 5) * 9}px`,
                            '--s': `${i % 3 === 0 ? 6 : 4}px`,
                            background: SHARDS[i % SHARDS.length],
                        } as CSSProperties
                    }
                />
            ))}
        </span>
    );
}
