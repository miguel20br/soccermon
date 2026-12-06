import Phaser from 'phaser';
import { type CSSProperties, type ReactNode, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { MAP_REGIONS } from '../../engine/cup-map';
import { BENCH_SIZE } from '../../engine/draft';
import { DEFAULT_FORMATION } from '../../engine/formations';
import { createInstance, type PokemonInstance } from '../../engine/instance';
import { Rng } from '../../engine/rng';
import { playCry, playSfx } from '../../game/audio';
import { courtGraphics, GAME_H, GAME_W, toPx } from '../../game/court';
import { COURTS, type CourtTheme } from '../../game/court-themes';
import { blinkSchedule } from '../../game/evolution-view';
import { type RunState, useGame } from '../../store/game-store';
import { newLongFields } from '../../store/long-cup';
import { ClockCtx, useSceneClock } from '../ambientes/clock';
import { type FieldAnim, FieldSprite } from '../ambientes/FieldSprite';
import { FutCard } from '../components/FutCard';
import { HudIcon } from '../components/MatchHud';
import { MenuHead } from '../components/MenuHead';
import { TypeIcon } from '../components/TypeIcon';
import { reduceMotionOn } from '../reduce-motion';
import { CupMap } from './CupMap';
import '../ambientes/ambientes.css';
import './estrategia-lab.css';

/**
 * Conceitos das camadas de estratégia (05/12, `?lab=estrategia&c=...`, só dev e prévias), pro Miguel escolher antes
 * de qualquer regra nova: nada aqui mexe no motor nem no save de verdade. A quadra é a do jogo (`courtGraphics`,
 * a madeira e a piscina da Misty), os Pokémon são os sprites da quadra (FieldSprite), o mapa é o da Rota (CupMap) e a
 * carta é a FutCard.
 * - `pedra`: a barra de evolução enche, a luz começa no Pokémon e a Pedra Eterna segura (a luz volta pra pedra, +1
 *   guardado, duas vezes); na final a pedra sai pra Mochila e a evolução explode com a carga.
 * - `misty`: a chuva só na casa do ginásio, 2 casas antes, com a regra em ícone; ao entrar a quadra molha, Água acende
 *   e Fogo apaga.
 * - `sitrus`: no pedido de tempo o Pokémon cansado come a Sitrus tirada da Mochila e o anel de fôlego enche; a
 *   Liechi fica guardada pra final.
 */
type Concept = 'pedra' | 'misty' | 'sitrus';
const CONCEPTS: { id: Concept; name: string; line: string }[] = [
    { id: 'pedra', name: 'Pedra Eterna', line: 'A pedra segura a evolução e guarda a carga' },
    { id: 'misty', name: 'Ginásio da Misty', line: 'A regra do ginásio à vista no mapa' },
    { id: 'sitrus', name: 'Sitrus no pedido de tempo', line: 'Gastar a berry agora ou guardar' },
];

export function EstrategiaLab({ onExit }: { onExit: () => void }) {
    const [c, setC] = useState(() => new URLSearchParams(location.search).get('c') as Concept | null);
    const [run, setRun] = useState(0);
    const pick = (id: Concept | null) => {
        const q = new URLSearchParams(location.search);
        if (id) q.set('c', id);
        else q.delete('c');
        history.replaceState(null, '', `?${q}`);
        setC(id);
        setRun((n) => n + 1);
    };
    const again = () => setRun((n) => n + 1);
    if (c === 'pedra') return <Pedra key={run} onAgain={again} />;
    if (c === 'misty') return <Misty key={run} onAgain={again} />;
    if (c === 'sitrus') return <Sitrus key={run} onAgain={again} />;
    return (
        <div className="menu-screen es-lab">
            <MenuHead title="Estratégia · conceitos" onBack={onExit} />
            {CONCEPTS.map((x) => (
                <button key={x.id} type="button" className="panel bc-surface es-pick" onClick={() => pick(x.id)}>
                    <b>{x.name}</b>
                    <small>{x.line}</small>
                </button>
            ))}
        </div>
    );
}

/* ------------------------------------------------------------------ peças comuns */

/**
 * As batidas de um momento (`[nome, ms desde o começo]`): avançam sozinhas depois de `go` (a quadra desenhada e os
 * sprites com um respiro pra baixar).
 */
function useBeats<B extends string>(steps: readonly (readonly [B, number])[], go = true) {
    const [i, setI] = useState(0);
    useEffect(() => {
        if (!go || i >= steps.length - 1) return;
        const wait = steps[i + 1][1] - steps[i][1] + (i === 0 ? 600 : 0);
        const id = window.setTimeout(() => setI(i + 1), wait);
        return () => clearTimeout(id);
    }, [i, steps, go]);
    const at = (b: B) => steps.findIndex(([x]) => x === b);
    return { beat: steps[i][0], past: (b: B) => i >= at(b) };
}

/** Som de cada batida (o lab toca como o jogo; sem som no headless, tanto faz). */
function useBeatSound<B extends string>(beat: B, sounds: Partial<Record<B, () => unknown>>) {
    // biome-ignore lint/correctness/useExhaustiveDependencies: toca só na troca da batida
    useEffect(() => {
        const stop = sounds[beat]?.();
        return typeof stop === 'function' ? (stop as () => void) : undefined;
    }, [beat]);
}
const cry = (id: number, gain = 1) => playCry(id, useGame.getState().settings.cries, gain);

/** A quadra do jogo desenhada uma vez (Phaser escondido, 2x pros zooms) e guardada como imagem. */
const courts = new Map<string, Promise<string>>();
function bakeCourt(key: string, theme?: CourtTheme): Promise<string> {
    let p = courts.get(key);
    if (p) return p;
    p = new Promise((resolve) => {
        const host = document.createElement('div');
        host.style.cssText = 'position:fixed;left:-10000px;top:0;width:1px;height:1px;overflow:hidden';
        document.body.appendChild(host);
        const RES = 2;
        class Shot extends Phaser.Scene {
            create() {
                const g = courtGraphics(this, theme).setScale(RES);
                const canvas = document.createElement('canvas');
                canvas.width = GAME_W * RES;
                canvas.height = GAME_H * RES;
                g.generateTexture(canvas, GAME_W * RES, GAME_H * RES);
                g.destroy();
                resolve(canvas.toDataURL('image/png'));
                window.setTimeout(() => {
                    game.destroy(true);
                    host.remove();
                });
            }
        }
        const game = new Phaser.Game({
            type: Phaser.CANVAS,
            width: GAME_W,
            height: GAME_H,
            parent: host,
            audio: { noAudio: true },
            banner: false,
            scene: [Shot],
        });
    });
    courts.set(key, p);
    return p;
}
function useCourt(key: 'wood' | 'misty') {
    const [src, setSrc] = useState<string | null>(null);
    useEffect(() => {
        let on = true;
        void bakeCourt(key, key === 'misty' ? COURTS.misty : undefined).then((s) => on && setSrc(s));
        return () => {
            on = false;
        };
    }, [key]);
    return src;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));
/** Metros da quadra em px do mundo (a mesma conta da partida). */
const m = (x: number, y: number) => toPx(x, y);

/**
 * A câmera da quadra: o mundo (quadra + Pokémon, em px da partida) cobre a janela e anda/aproxima até `focus` com
 * transform (a câmera que leva o olho). Com Reduzir movimento ela fica parada no plano aberto.
 */
function Camera({
    focus,
    zoom,
    court,
    children,
    over,
}: {
    focus: { x: number; y: number };
    zoom: number;
    court: string | null;
    children: ReactNode;
    /** Por cima da quadra, preso na janela (chuva, faixa do TEMPO). */
    over?: ReactNode;
}) {
    const ref = useRef<HTMLDivElement>(null);
    const [size, setSize] = useState<{ w: number; h: number } | null>(null);
    useLayoutEffect(() => {
        const el = ref.current;
        if (!el) return;
        const read = () => setSize({ w: el.clientWidth, h: el.clientHeight });
        read();
        const ro = new ResizeObserver(read);
        ro.observe(el);
        return () => ro.disconnect();
    }, []);
    const still = reduceMotionOn();
    const w = size?.w ?? 1;
    const h = size?.h ?? 1;
    // o Pokémon no tamanho da partida: aproxima mais que só cobrir a janela (no celular em pé, mais ainda); nunca
    // menos que cobrir
    const z = Math.max(w / GAME_W, h / GAME_H) * Math.max(1, (still ? 1 : zoom) * (w < h ? 1.8 : 1.6));
    const f = still ? { x: GAME_W / 2, y: GAME_H / 2 } : focus;
    const tx = clamp(w / 2 - f.x * z, w - GAME_W * z, 0);
    const ty = clamp(h / 2 - f.y * z, h - GAME_H * z, 0);
    return (
        <div className={`es-cam${court && size ? ' on' : ''}`} ref={ref}>
            {/* só depois de medir: a 1ª posição não anda a partir do nada */}
            {size && (
                <div
                    className="es-world"
                    style={{ width: GAME_W, height: GAME_H, transform: `translate(${tx}px, ${ty}px) scale(${z})` }}
                >
                    {court && <img className="es-court" src={court} alt="" draggable={false} />}
                    {children}
                </div>
            )}
            {over}
        </div>
    );
}

/** Um Pokémon na quadra: o pé no ponto (metros), sombra e o que mais vier por cima (anel, barra, selo). */
function Mon({
    id,
    at,
    dir,
    anim = 'Idle',
    play = true,
    start,
    className = '',
    style,
    children,
    sprite,
}: {
    id: number;
    at: [number, number];
    dir: number;
    anim?: FieldAnim;
    play?: boolean;
    start?: number;
    className?: string;
    style?: CSSProperties;
    children?: ReactNode;
    /** No lugar do sprite único (evolução: as duas formas e as silhuetas empilhadas). */
    sprite?: ReactNode;
}) {
    const p = m(at[0], at[1]);
    return (
        <span className={`es-mon ${className}`} style={{ left: p.x, top: p.y, zIndex: Math.round(p.y), ...style }}>
            <i className="es-shadow" />
            {sprite ?? <FieldSprite id={id} anim={anim} dir={dir} scale={1} play={play} start={start} />}
            {children}
        </span>
    );
}

function Ball({ at }: { at: [number, number] }) {
    const p = m(at[0], at[1]);
    return <i className="es-ball" style={{ left: p.x, top: p.y }} />;
}

/** O objeto que voa de um lugar da tela pro outro (`from`/`to` = seletores), em arco, com transform. */
function Flyer({
    from,
    to,
    ms = 650,
    arc = 70,
    end = 0.7,
    children,
}: {
    from: string;
    to: string;
    ms?: number;
    arc?: number;
    end?: number;
    children: ReactNode;
}) {
    const ref = useRef<HTMLSpanElement>(null);
    useLayoutEffect(() => {
        const el = ref.current;
        const a = document.querySelector(from)?.getBoundingClientRect();
        const b = document.querySelector(to)?.getBoundingClientRect();
        if (!el || !a || !b) return;
        const x0 = a.left + a.width / 2;
        const y0 = a.top + a.height / 2;
        const x1 = b.left + b.width / 2;
        const y1 = b.top + b.height / 2;
        const t = (x: number, y: number, s: number) => `translate(${x}px, ${y}px) translate(-50%, -50%) scale(${s})`;
        el.animate(
            [
                { transform: t(x0, y0, 1), opacity: 1 },
                { transform: t((x0 + x1) / 2, Math.min(y0, y1) - arc, 1.15), opacity: 1, offset: 0.5 },
                { transform: t(x1, y1, end), opacity: 1 },
            ],
            { duration: ms, easing: 'cubic-bezier(.45,0,.35,1)', fill: 'forwards' },
        );
    }, [from, to, ms, arc, end]);
    return createPortal(
        <span ref={ref} className="es-flyer es-fly" aria-hidden>
            {children}
        </span>,
        document.body,
    );
}

/** Clarão, anel duplo e faíscas (a explosão do prêmio). */
const SHARDS = ['var(--yellow)', '#ffffff', '#b58cff', '#ffd84a', '#7b5bd6', '#ffffff'];
function Burst({ n = 16, d = 70 }: { n?: number; d?: number }) {
    return (
        <span className="es-burst" aria-hidden>
            <i className="es-flash" />
            <i className="es-ring" />
            <i className="es-ring es-ring2" />
            {Array.from({ length: n }, (_, i) => (
                <i
                    // biome-ignore lint/suspicious/noArrayIndexKey: lista fixa
                    key={i}
                    className="es-shard"
                    style={
                        {
                            '--a': `${(i / n) * 360 + (i % 4) * 9}deg`,
                            '--d': `${d + (i % 5) * 12}px`,
                            background: SHARDS[i % SHARDS.length],
                        } as CSSProperties
                    }
                />
            ))}
        </span>
    );
}

/** Nome e no máximo 1 linha (troca com crossfade quando a linha muda). */
function Head({ name, line }: { name: string; line: string }) {
    return (
        <header className="es-head">
            <h2>{name}</h2>
            <p key={line} className="es-line">
                {line}
            </p>
        </header>
    );
}

const item = (id: string) => `assets/items/${id}.png`;
const sample = (id: number, tag: string): PokemonInstance => ({
    ...createInstance(id, new Rng('estrategia', `${tag}-${id}`)),
    shiny: false,
});

/** O toque do jogador (sem mão desenhada): o anel que aperta e solta. */
const Tap = () => <i className="es-tap" aria-hidden />;

function Again({ show, onAgain }: { show: boolean; onAgain: () => void }) {
    return (
        <button type="button" className={`btn ghost small es-again${show ? ' on' : ''}`} onClick={onAgain}>
            <HudIcon kind="replay" />
            De novo
        </button>
    );
}

/* ------------------------------------------------------------------ 1. Pedra Eterna */

type PedraBeat =
    | 'in'
    | 'fill'
    | 'glow'
    | 'hold'
    | 'stored'
    | 'p6'
    | 'over'
    | 'hold2'
    | 'stored2'
    | 'cut'
    | 'final'
    | 'pull'
    | 'gone'
    | 'evolve'
    | 'boom'
    | 'card'
    | 'plus'
    | 'end';
const PEDRA_BEATS = [
    ['in', 0],
    ['fill', 500],
    ['glow', 1600],
    ['hold', 3000],
    ['stored', 3700],
    ['p6', 5000],
    ['over', 5500],
    ['hold2', 6100],
    ['stored2', 6700],
    ['cut', 7900],
    ['final', 8300],
    ['pull', 9300],
    ['gone', 10000],
    ['evolve', 10200],
    ['boom', 11900],
    ['card', 13100],
    ['plus', 13900],
    ['end', 14700],
] as const satisfies readonly (readonly [PedraBeat, number])[];
/** Quanto dura a luz piscando na final (a mesma conta da evolução do rival na quadra). */
const EVO_MS = 1700;

const HAUNTER = 93;
const GENGAR = 94;
const GENGAR_CARD = sample(GENGAR, 'pedra');
/** Seu time na Rota (o Haunter é o herói) e o rival. */
const PEDRA_MINE: [number, [number, number]][] = [
    [67, [3, 10]],
    [64, [19, 7.5]],
    [25, [18, 14]],
    [33, [26.5, 4.5]],
];
const PEDRA_RIVAL: [number, [number, number]][] = [
    [95, [37, 10]],
    [74, [26.5, 9]],
    [111, [27, 14]],
    [104, [21, 15.5]],
    [27, [21.5, 6]],
];
const HERO_AT: [number, number] = [23, 11];

function Pedra({ onAgain }: { onAgain: () => void }) {
    const court = useCourt('wood');
    const { beat, past } = useBeats(PEDRA_BEATS, !!court);
    const clock = useSceneClock(true);
    const final = past('final');
    const evolved = past('boom');
    // pisca branco acelerando entre as duas formas (o ritmo da evolução do rival na quadra: blinkSchedule)
    const [alt, setAlt] = useState(false);
    useEffect(() => {
        if (beat !== 'evolve' || reduceMotionOn()) return;
        const ids: number[] = [];
        let at = 0;
        for (const [i, dt] of blinkSchedule(EVO_MS).entries()) {
            at += dt;
            ids.push(window.setTimeout(() => setAlt(i % 2 === 0), at));
        }
        return () => ids.forEach(clearTimeout);
    }, [beat]);
    useBeatSound(beat, {
        fill: () => playSfx('select', 1.2),
        glow: () => playSfx('status'),
        hold: () => playSfx('thud'),
        stored: () => playSfx('select', 1.5),
        hold2: () => playSfx('thud'),
        stored2: () => playSfx('select', 1.7),
        pull: () => playSfx('whoosh'),
        evolve: () => cry(HAUNTER),
        boom: () => {
            playSfx('goal');
            cry(GENGAR, 1.1);
        },
        plus: () => playSfx('select', 2),
    });
    const glowing = (past('glow') && !past('hold')) || beat === 'over';
    const stored = past('stored2') ? 2 : past('stored') ? 1 : 0;
    const zoom = past('card')
        ? 0.9
        : past('evolve')
          ? 1.7
          : past('final')
            ? 1.2
            : past('cut')
              ? 1
              : (past('glow') && !past('p6')) || past('over')
                ? 1.5
                : 1;
    const p = m(HERO_AT[0], HERO_AT[1]);
    // com a carta subindo embaixo, ele fica no terço de cima
    const focus = { x: p.x + (past('card') ? 0 : 10), y: p.y + (past('card') ? 50 : -20) };
    const chip = final ? 'Final' : past('p6') ? 'Partida 6' : 'Partida 5';
    const line = final ? 'Na final, tira a pedra' : 'A pedra segura a evolução';
    const showStone = !past('pull');
    const hero = (
        <>
            <FieldSprite id={HAUNTER} anim="Idle" dir={2} scale={1} className={`es-form${evolved ? ' out' : ''}`} />
            <FieldSprite id={GENGAR} anim="Idle" dir={2} scale={1} className={`es-form${evolved ? '' : ' wait'}`} />
            <FieldSprite
                id={HAUNTER}
                anim="Idle"
                dir={2}
                scale={1}
                className={`es-white${glowing ? ' blink' : ''}${beat === 'evolve' && !alt ? ' on' : ''}`}
            />
            <FieldSprite
                id={GENGAR}
                anim="Idle"
                dir={2}
                scale={1}
                className={`es-white${beat === 'evolve' && alt ? ' on' : ''}`}
            />
        </>
    );
    return (
        <ClockCtx.Provider value={clock}>
            <div className={`es-stage es-pedra b-${beat}${final ? ' is-final' : ''}`}>
                <Head name="Pedra Eterna" line={line} />
                <Camera
                    court={court}
                    focus={focus}
                    zoom={zoom}
                    over={
                        <>
                            <span key={chip} className={`es-chip${final ? ' gold' : ''}`}>
                                {final && <HudIcon kind="cup" />}
                                {chip}
                            </span>
                            <i className={`es-cut${beat === 'cut' ? ' on' : ''}`} />
                            <span className={`es-bagspot${past('pull') ? ' on' : ''}${past('gone') ? ' got' : ''}`}>
                                <HudIcon kind="bag" />
                                <img className="pixel es-bag-stone" src={item('everstone')} alt="" />
                            </span>
                            {/* a carta sobe por cima da quadra (a câmera já abriu) e recebe o +2 */}
                            <div className={`es-card${past('card') ? ' on' : ''}${past('end') ? ' landed' : ''}`}>
                                <FutCard inst={GENGAR_CARD} size="sm" />
                                <b className="es-card-plus">+2 em tudo</b>
                            </div>
                        </>
                    }
                >
                    {PEDRA_MINE.map(([id, at]) => (
                        <Mon key={id} id={id} at={at} dir={2} />
                    ))}
                    {PEDRA_RIVAL.map(([id, at]) => (
                        <Mon key={id} id={id} at={at} dir={6} />
                    ))}
                    {!final && <Ball at={[21.4, 11.3]} />}
                    <Mon id={HAUNTER} at={HERO_AT} dir={2} className="es-hero" sprite={hero}>
                        {/* a luz da evolução subindo de quem ia evoluir */}
                        <i className={`es-beam${glowing || beat === 'evolve' ? ' on' : ''}`} />
                        {/* a barra de evolução: enche, trava com o cadeado e o que passa brilha */}
                        {!evolved && (
                            <span
                                className={`es-evobar${past('fill') ? ' full' : ''}${past('hold') ? ' locked' : ''}${beat === 'over' ? ' over' : ''}`}
                            >
                                <i className="es-evobar-fill" />
                                <i className="es-evobar-shine" />
                            </span>
                        )}
                        {!evolved && (
                            <HudIcon kind="lock" className={`es-lock${past('hold') && !past('pull') ? ' on' : ''}`} />
                        )}
                        {/* a Pedra Eterna segurada: brilha quando segura e guarda a carga (os gomos) */}
                        {showStone && (
                            <span
                                className={`es-stone${(past('hold') && !past('p6')) || past('hold2') ? ' charged' : ''}${beat === 'hold' || beat === 'hold2' ? ' gulp' : ''}${final ? ' glow' : ''}`}
                            >
                                <img className="pixel" src={item('everstone')} alt="Pedra Eterna" />
                            </span>
                        )}
                        {(beat === 'hold' || beat === 'hold2') && (
                            <span className="es-motes es-fly" aria-hidden>
                                {Array.from({ length: 8 }, (_, i) => (
                                    <i
                                        // biome-ignore lint/suspicious/noArrayIndexKey: lista fixa
                                        key={i}
                                        style={{ '--i': i } as CSSProperties}
                                    />
                                ))}
                            </span>
                        )}
                        {(beat === 'stored' || beat === 'stored2') && (
                            <b key={beat} className="es-plus1">
                                +1 guardado
                            </b>
                        )}
                        {/* a carga guardada: na pedra; na final, solta em volta dele e entra na evolução */}
                        <span className={`es-pips${past('pull') ? ' loose' : ''}${past('evolve') ? ' in' : ''}`}>
                            {[0, 1, 2].map((i) => (
                                <i key={i} className={i < stored ? 'on' : ''} />
                            ))}
                        </span>
                        {beat === 'pull' && (
                            <span className="es-tapspot">
                                <Tap />
                            </span>
                        )}
                        {beat === 'boom' && <Burst />}
                        {past('boom') && !past('card') && (
                            <b key="name" className="es-evoname">
                                Gengar!
                            </b>
                        )}
                        {past('boom') && <span className="es-plus2 es-src">+2</span>}
                    </Mon>
                </Camera>
                <footer className="es-foot">
                    {beat === 'pull' && (
                        <Flyer from=".es-stone" to=".es-bagspot" ms={650} end={0.8}>
                            <img className="pixel es-fly-img" src={item('everstone')} alt="" />
                        </Flyer>
                    )}
                    {beat === 'plus' && (
                        <Flyer from=".es-src" to=".es-card .fut-card2" ms={700} arc={40} end={1}>
                            <b className="es-plus2">+2</b>
                        </Flyer>
                    )}
                    <Again show={past('end')} onAgain={onAgain} />
                </footer>
            </div>
        </ClockCtx.Provider>
    );
}

/* ------------------------------------------------------------------ 2. Ginásio da Misty */

type MistyBeat = 'map' | 'rule' | 'look' | 'go' | 'court' | 'wet' | 'water' | 'fire' | 'wide' | 'end';
const MISTY_BEATS = [
    ['map', 0],
    ['rule', 900],
    ['look', 2000],
    ['go', 4200],
    ['court', 4900],
    ['wet', 5600],
    ['water', 6900],
    ['fire', 8400],
    ['wide', 9900],
    ['end', 10900],
] as const satisfies readonly (readonly [MistyBeat, number])[];

const WATER = new Set([60, 120, 121, 54, 118, 86]);
const FIRE = new Set([5, 77]);
// todo mundo perto do meio: no celular em pé a janela mostra uns 16 m da quadra
const MISTY_MINE: [number, [number, number]][] = [
    [95, [4, 10]],
    [60, [16, 15]],
    [25, [17, 4]],
    [77, [19, 11]],
    [5, [22, 7]],
];
const MISTY_RIVAL: [number, [number, number]][] = [
    [86, [36, 10]],
    [54, [29, 8]],
    [118, [28, 15]],
    [120, [25, 12]],
    [121, [26, 4]],
];
/** As poças (metros, escala). */
const PUDDLES: [number, number, number][] = [
    [8, 6, 1],
    [14, 12, 1.3],
    [16, 8, 0.9],
    [18, 16, 1.1],
    [20, 3, 0.8],
    [21, 13, 1.2],
    [23, 10, 0.8],
    [24, 5, 1],
    [26, 14, 1.3],
    [27, 9, 0.9],
    [29, 3, 1],
    [30, 12, 0.8],
    [32, 16, 1.1],
    [34, 6, 1],
];

/** A regra do ginásio em ícone: Água ↑, Fogo ↓. */
function Rule({ className = '', size = 18 }: { className?: string; size?: number }) {
    return (
        <span className={`es-rule ${className}`} role="img" aria-label="Água mais forte, Fogo mais fraco">
            <span className="es-rule-up">
                <TypeIcon type="Water" size={size} />
                <HudIcon kind="up" />
            </span>
            <span className="es-rule-down">
                <TypeIcon type="Fire" size={size} />
                <HudIcon kind="down" />
            </span>
        </span>
    );
}

/** A chuva caindo (gotas presas num quadro: a casa do mapa ou a janela da quadra). */
function Rain({ n, className = '' }: { n: number; className?: string }) {
    return (
        <span className={`es-rain ${className}`} aria-hidden>
            {Array.from({ length: n }, (_, i) => (
                <i
                    // biome-ignore lint/suspicious/noArrayIndexKey: lista fixa
                    key={i}
                    style={
                        {
                            '--x': `${(i * 37) % 100}%`,
                            '--d': `${((i * 53) % 100) / 100}`,
                            '--s': `${0.75 + ((i * 29) % 40) / 100}`,
                        } as CSSProperties
                    }
                />
            ))}
        </span>
    );
}

/** Rota de mentira só pro mapa do lab: o ginásio de Cerulean 2 casas à frente (o save de verdade volta no fim). */
function mistyRun(): { run: RunState; gym: string } {
    const seed = 'mapa-demo';
    const long = newLongFields(seed);
    const map = long.map!;
    const rows = (r: number) => map.nodes.filter((n) => n.row === r);
    // o ginásio de Cerulean (linha 7) que dá pra alcançar em 2 passos de alguma casa da linha 5
    let gym = rows(7).find((n) => n.kind === 'ginasio') ?? rows(7)[0];
    const from = (g: typeof gym) =>
        rows(5).find((a) => a.next.some((id) => map.nodes.find((b) => b.id === id)?.next.includes(g.id)));
    let at = from(gym);
    if (!at) {
        gym = rows(7).find((g) => from(g))!;
        at = from(gym)!;
    }
    gym.kind = 'ginasio';
    const rng = new Rng('estrategia', 'misty');
    const picks = [5, 25, 60, 77, 95, 33, 74].map((id) => createInstance(id, rng));
    const results = [0, 1, 2, 3].map((stage) => ({
        stage,
        opponent: 'Montanhistas',
        score: [3, 1] as [number, number],
        shootout: null,
        won: true,
        final: false,
    }));
    const run: RunState = {
        schemaVersion: 3,
        seed,
        teamName: 'Pallet FC',
        status: 'map',
        formation: DEFAULT_FORMATION,
        draftRound: 7,
        draftSlot: null,
        options: [],
        rerolls: 0,
        rerollsUsed: 0,
        picks,
        lineup: picks.slice(0, 5).map((p) => p.uid),
        bench: picks.slice(5, 5 + BENCH_SIZE).map((p) => p.uid),
        captainUid: picks[0].uid,
        tactic: 'balanced',
        opponents: [],
        stage: 3,
        results,
        rewards: [],
        lockedTeam: null,
        live: null,
        ...long,
        at: at.id,
        path: [at.id],
        money: 14,
        told: MAP_REGIONS.map((r) => r.id),
    };
    return { run, gym: gym.id };
}

function Misty({ onAgain }: { onAgain: () => void }) {
    const { beat, past } = useBeats(MISTY_BEATS);
    const court = useCourt('misty');
    const clock = useSceneClock(true);
    const onCourt = past('court');
    const [wipeAt, setWipeAt] = useState<{ x: number; y: number } | null>(null);
    useBeatSound(beat, {
        rule: () => playSfx('select', 1.3),
        go: () => playSfx('whoosh'),
        wet: () => playSfx('status', 1.4),
        water: () => playSfx('select', 1.6),
        fire: () => playSfx('sad'),
    });
    const focusOf = (id: number) => {
        const all = [...MISTY_MINE, ...MISTY_RIVAL];
        const at = all.find(([x]) => x === id)![1];
        const p = m(at[0], at[1]);
        return { x: p.x, y: p.y - 18 };
    };
    // o plano aberto no meio do ataque (22 m): no celular cabem os dois lados da regra
    const open = { x: m(22, 10).x, y: GAME_H / 2 };
    const focus = past('wide') ? open : past('fire') ? focusOf(5) : past('water') ? focusOf(121) : open;
    const zoom = past('wide') ? 0.75 : past('water') ? 1.5 : 0.75;
    return (
        <>
            {!past('court') && <MistyMap go={past('go')} rule={past('rule')} look={past('look')} onWipe={setWipeAt} />}
            {/* a água da casa enche a tela e, já com a quadra embaixo, escorre (fade) */}
            {wipeAt &&
                !past('water') &&
                createPortal(
                    <i
                        className={`es-wipe${past('court') ? ' out' : ''}`}
                        style={{ left: wipeAt.x, top: wipeAt.y }}
                        aria-hidden
                    />,
                    document.body,
                )}
            {onCourt && (
                <ClockCtx.Provider value={clock}>
                    <div className={`es-stage es-misty b-${beat}${past('wet') ? ' wet' : ''}`}>
                        <Head name="Ginásio da Misty" line="Chuva na quadra" />
                        <Camera
                            court={court}
                            focus={focus}
                            zoom={zoom}
                            over={
                                <>
                                    <i className="es-gloom" />
                                    <Rain n={46} className="es-rain-court" />
                                    <Rule className="es-rule-top" />
                                </>
                            }
                        >
                            {PUDDLES.map(([x, y, s]) => {
                                const p = m(x, y);
                                return (
                                    <i
                                        key={`${x}-${y}`}
                                        className="es-puddle"
                                        style={
                                            {
                                                left: p.x,
                                                top: p.y,
                                                '--s': s,
                                                '--k': (x * 7 + y) % 10,
                                            } as CSSProperties
                                        }
                                    >
                                        <b />
                                    </i>
                                );
                            })}
                            {[...MISTY_MINE, ...MISTY_RIVAL].map(([id, at], i) => {
                                const water = WATER.has(id);
                                const fire = FIRE.has(id);
                                const on = (water && past('water')) || (fire && past('fire'));
                                return (
                                    <Mon
                                        key={id}
                                        id={id}
                                        at={at}
                                        dir={i < MISTY_MINE.length ? 2 : 6}
                                        className={`${water ? 'is-water' : ''}${fire ? 'is-fire' : ''}${on ? ' lit' : ''}`}
                                        sprite={
                                            fire ? (
                                                <>
                                                    <FieldSprite id={id} anim="Idle" dir={2} scale={1} />
                                                    <FieldSprite
                                                        id={id}
                                                        anim="Idle"
                                                        dir={2}
                                                        scale={1}
                                                        className="es-dark"
                                                    />
                                                </>
                                            ) : undefined
                                        }
                                    >
                                        {water && <i className="es-aura" />}
                                        {fire && (
                                            <span className="es-steam" aria-hidden>
                                                <i />
                                                <i />
                                                <i />
                                            </span>
                                        )}
                                        {(water || fire) && (
                                            <span className={`es-tag ${water ? 'up' : 'down'}`}>
                                                <HudIcon kind={water ? 'up' : 'down'} />
                                            </span>
                                        )}
                                    </Mon>
                                );
                            })}
                            <Ball at={[20, 10]} />
                        </Camera>
                        <footer className="es-foot">
                            <Again show={past('end')} onAgain={onAgain} />
                        </footer>
                    </div>
                </ClockCtx.Provider>
            )}
        </>
    );
}

/**
 * O mapa da Rota de verdade (CupMap) com uma Rota de mentira no store; a chuva e a regra entram na casa do ginásio
 * (portal pra dentro do botão dela). Ao sair, o save volta como estava.
 */
function MistyMap({
    go,
    rule,
    look,
    onWipe,
}: {
    go: boolean;
    rule: boolean;
    look: boolean;
    onWipe: (at: { x: number; y: number }) => void;
}) {
    const fake = useMemo(mistyRun, []);
    const [ready, setReady] = useState(false);
    const [gymEl, setGymEl] = useState<HTMLElement | null>(null);
    // a Rota de mentira entra no store e o que estava volta ao sair
    useLayoutEffect(() => {
        // só a Rota: trocar a tela (screen) mexia no voltar do Android (back-nav) e a aba saía da página
        const keep = { run: useGame.getState().run };
        useGame.setState({ run: fake.run });
        setReady(true);
        return () => {
            useGame.setState(keep);
        };
    }, [fake]);
    useEffect(() => {
        if (!ready) return;
        const idx = fake.run.map!.nodes.findIndex((n) => n.id === fake.gym);
        const id = requestAnimationFrame(() => {
            const el = document.querySelectorAll<HTMLElement>('.cm-node')[idx];
            if (!el) return;
            el.scrollIntoView({ block: 'center' });
            setGymEl(el);
        });
        return () => cancelAnimationFrame(id);
    }, [ready, fake]);
    useLayoutEffect(() => {
        if (!go || !gymEl) return;
        const r = gymEl.getBoundingClientRect();
        onWipe({ x: r.left + r.width / 2, y: r.top + 25 });
    }, [go, gymEl, onWipe]);
    // a regra do lado com espaço até a borda (em pé, uma em cima da outra, sem cobrir a casa vizinha)
    const edge = gymEl?.closest('.cm-map')?.getBoundingClientRect().right ?? window.innerWidth;
    const side = gymEl && edge - gymEl.getBoundingClientRect().right >= 44 ? 'right' : 'left';
    return (
        <>
            {ready && <CupMap />}
            {gymEl &&
                createPortal(
                    <span className={`es-gym${look ? ' look' : ''}`} aria-hidden>
                        <i className="es-gym-pulse" />
                        <svg className="es-cloud" viewBox="0 0 64 30" aria-hidden="true" focusable="false">
                            <path d="M14 28h38a10 10 0 0 0 1-20 14 14 0 0 0-26-3A10 10 0 0 0 12 12a8 8 0 0 0 2 16z" />
                        </svg>
                        <Rain n={12} className="es-rain-node" />
                        <i className="es-splash" />
                        <i className="es-splash s2" />
                        {rule && <Rule className={`es-rule-node to-${side}`} size={14} />}
                    </span>,
                    gymEl,
                )}
        </>
    );
}

/* ------------------------------------------------------------------ 3. Sitrus no pedido de tempo */

type SitrusBeat = 'play' | 'tempo' | 'zoom' | 'bag' | 'tap' | 'fly' | 'eat' | 'fill' | 'full' | 'back' | 'end';
const SITRUS_BEATS = [
    ['play', 0],
    ['tempo', 700],
    ['zoom', 1700],
    ['bag', 2400],
    ['tap', 4300],
    ['fly', 4700],
    ['eat', 5400],
    ['fill', 6200],
    ['full', 7400],
    ['back', 8300],
    ['end', 9800],
] as const satisfies readonly (readonly [SitrusBeat, number])[];
const TIRED = 93;
const TIRED_AT: [number, number] = [22, 12];
// todos perto de quem cansou: o pedido de tempo para a quadra com o lance em volta dele
const SITRUS_MINE: [number, [number, number]][] = [
    [67, [3, 10]],
    [61, [18.5, 7.5]],
    [25, [19.5, 16]],
    [33, [27, 5]],
];
const SITRUS_RIVAL: [number, [number, number]][] = [
    [95, [37, 10]],
    [76, [25.5, 14.5]],
    [112, [26.5, 9.5]],
    [105, [18.5, 11.5]],
    [57, [23.5, 7]],
];
/** Gomos do anel de fôlego: 3 de 10 aceso (cansado). */
const RING_N = 10;
const RING_LOW = 3;
const ringArcs = Array.from({ length: RING_N }, (_, i) => {
    const a0 = (i / RING_N) * Math.PI * 2 - Math.PI / 2 + 0.08;
    const a1 = ((i + 1) / RING_N) * Math.PI * 2 - Math.PI / 2 - 0.08;
    const rx = 17;
    const ry = 7;
    const pt = (a: number) => `${(rx * Math.cos(a)).toFixed(2)} ${(ry * Math.sin(a)).toFixed(2)}`;
    return `M${pt(a0)} A${rx} ${ry} 0 0 1 ${pt(a1)}`;
});

function Sitrus({ onAgain }: { onAgain: () => void }) {
    const court = useCourt('wood');
    const { beat, past } = useBeats(SITRUS_BEATS, !!court);
    const clock = useSceneClock(true);
    const frozen = past('tempo') && !past('back');
    // o pulo de quem comeu começa na hora da mordida (hora do relógio da cena)
    const [hopAt, setHopAt] = useState(0);
    useEffect(() => {
        if (beat === 'fill') setHopAt(clock.t);
    }, [beat, clock]);
    useBeatSound(beat, {
        tempo: () => playSfx('whistle'),
        bag: () => playSfx('whoosh'),
        tap: () => playSfx('select'),
        eat: () => {
            const ids = [0, 220, 440].map((t, i) => window.setTimeout(() => playSfx('select', 0.8 + i * 0.1), t));
            return () => ids.forEach(clearTimeout);
        },
        fill: () => {
            const ids = Array.from({ length: RING_N - RING_LOW }, (_, i) =>
                window.setTimeout(() => playSfx('select', 2 ** ((i * 2) / 12)), i * 90),
            );
            return () => ids.forEach(clearTimeout);
        },
        back: () => playSfx('whistle'),
    });
    const p = m(TIRED_AT[0], TIRED_AT[1]);
    const zoomIn = past('zoom') && !past('back');
    // volta correndo: a câmera abre e vai junto, à frente dele
    const focus = past('back')
        ? { x: p.x + 90, y: p.y - 14 }
        : zoomIn
          ? { x: p.x, y: p.y - 14 }
          : { x: p.x - 20, y: p.y - 30 };
    const zoom = past('back') ? 1 : zoomIn ? 2 : 1;
    const line = past('full') ? 'Sitrus: fôlego cheio' : 'Gastar agora ou guardar pra final?';
    const anim: FieldAnim = past('back') ? 'Walk' : past('fill') ? 'Hop' : 'Idle';
    return (
        <ClockCtx.Provider value={clock}>
            <div className={`es-stage es-sitrus b-${beat}`}>
                <Head name="Sitrus" line={past('bag') ? line : 'Pedido de tempo'} />
                <Camera
                    court={court}
                    focus={focus}
                    zoom={zoom}
                    over={
                        <span className={`es-tempo${frozen ? ' on' : ''}`}>
                            <HudIcon kind="timeout" />
                            TEMPO!
                        </span>
                    }
                >
                    {SITRUS_MINE.map(([id, at]) => (
                        <Mon key={id} id={id} at={at} dir={2} play={!frozen} />
                    ))}
                    {SITRUS_RIVAL.map(([id, at]) => (
                        <Mon key={id} id={id} at={at} dir={6} play={!frozen} />
                    ))}
                    <Ball at={[23.4, 12.3]} />
                    <Mon
                        id={TIRED}
                        at={TIRED_AT}
                        dir={2}
                        anim={anim}
                        start={hopAt}
                        className={`es-tired${past('back') ? ' run' : ''}${past('full') ? ' fresh' : ''}`}
                    >
                        <svg className="es-stamina" viewBox="-20 -9 40 18" aria-hidden>
                            {/* cada gomo em 3 camadas (apagado, vermelho, verde): só a opacidade muda */}
                            {ringArcs.map((d, i) => (
                                <g key={d} style={{ '--i': Math.max(0, i - RING_LOW) } as CSSProperties}>
                                    <path d={d} className="bg" />
                                    <path d={d} className={`low${i < RING_LOW && !past('fill') ? ' on' : ''}`} />
                                    <path d={d} className={`full${past('fill') ? ' on' : ''}`} />
                                </g>
                            ))}
                        </svg>
                        {!past('fill') && <i className="es-sweat" />}
                        <span className="es-mouth" />
                        {(beat === 'eat' || beat === 'fill') && (
                            <span className="es-bite">
                                <img className="pixel" src={item('sitrus-berry')} alt="" />
                                <i />
                                <i />
                                <i />
                            </span>
                        )}
                    </Mon>
                </Camera>
                <footer className="es-foot">
                    <div className={`es-bag${past('bag') ? ' on' : ''}`}>
                        <span className="es-bag-icon">
                            <HudIcon kind="bag" />
                        </span>
                        <span className={`es-slot es-slot-sitrus${past('fly') ? ' used' : ''}`}>
                            {!past('fly') && <img className="pixel" src={item('sitrus-berry')} alt="Sitrus" />}
                            {beat === 'tap' && <Tap />}
                        </span>
                        <span className={`es-slot es-slot-liechi${past('back') ? ' saved' : ''}`}>
                            <img className="pixel" src={item('liechi-berry')} alt="Liechi" />
                            <span className="es-slot-badge">
                                <HudIcon kind="cup" />
                            </span>
                        </span>
                    </div>
                    {beat === 'fly' && (
                        <Flyer from=".es-slot-sitrus" to=".es-tired .es-mouth" ms={650} end={0.55}>
                            <img className="pixel es-fly-img" src={item('sitrus-berry')} alt="" />
                        </Flyer>
                    )}
                    <Again show={past('end')} onAgain={onAgain} />
                </footer>
            </div>
        </ClockCtx.Provider>
    );
}
