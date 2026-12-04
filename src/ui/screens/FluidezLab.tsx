import { type CSSProperties, type ReactNode, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { evolveInstance } from '../../engine/evolution';
import { createInstance, type PokemonInstance, viewInstance } from '../../engine/instance';
import { Rng } from '../../engine/rng';
import { playCry, playSfx } from '../../game/audio';
import { useT } from '../../i18n/react';
import type { DesafioItem } from '../../store/desafio-natal';
import { useGame } from '../../store/game-store';
import { FieldSprite } from '../ambientes/FieldSprite';
import { PlayBar } from '../ambientes/PlayBar';
import { CountUp } from '../components/CountUp';
import { FutCard } from '../components/FutCard';
import { HudIcon, type HudIconKind } from '../components/MatchHud';
import { MenuHead } from '../components/MenuHead';
import { MvpStamp } from '../components/PokeCard2';
import { PrizeArt, prizeText } from '../components/RewardReveal';
import { MomentStage } from '../kit/MomentStage';
import { ratingAt } from '../rating';
import { reduceMotionOn } from '../reduce-motion';
import { UtCourt } from '../ultimate/Home';
import { UtPackMoment } from '../ultimate/PackMoment';
import { CardBack } from '../ultimate/PickMoment';
import { PackImg } from '../ultimate/pack-art';
import '../ambientes/ambientes.css';
import '../ultimate/ultimate.css';
import '../desafio.css';
import './fluidez-lab.css';

/**
 * Conceitos da revisão de fluidez (04/12, `?lab=fluidez&c=...`, só dev e prévias), pro Miguel escolher antes de ir
 * pro jogo. Tudo com os componentes de verdade (FutCard, PackImg, a quadra do UT, o pacote do UT, PrizeArt):
 * - `evolucao` (E-02): entre o apito e o Resultado, a carta que evoluiu pisca, vira e os ▲ contam; o craque é carimbado
 *   Destaque.
 * - `ut-inicio` (E-05): o 1º acesso do UT com o pacote tremendo no meio da quadra e as 5 vagas marcadas no piso; abriu,
 *   o time cai nas vagas.
 * - `premio` (E-08): o molde do "Prêmio novo" sem a caixa de 3 linhas: a caixa chega, treme e abre; nome, 1 linha e o
 *   botão com o destino, e o prêmio voa até lá.
 */
type Concept = 'evolucao' | 'ut-inicio' | 'premio';
const CONCEPTS: { id: Concept; code: string; name: string }[] = [
    { id: 'evolucao', code: 'E-02', name: 'Evolução e Destaque antes do Resultado' },
    { id: 'ut-inicio', code: 'E-05', name: '1º acesso do UT: o pacote na quadra' },
    { id: 'premio', code: 'E-08', name: 'Prêmio novo: a caixa chega e abre' },
];

export function FluidezLab({ onExit }: { onExit: () => void }) {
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
    if (c === 'evolucao') return <EvoReveal key={run} onDone={again} />;
    if (c === 'ut-inicio') return <UtFirst key={run} onBack={() => pick(null)} onAgain={again} />;
    if (c === 'premio') return <PrizeConcept key={run} onBack={() => pick(null)} onAgain={again} />;
    return (
        <div className="menu-screen fz-lab">
            <MenuHead title="Fluidez · conceitos" onBack={onExit} />
            {CONCEPTS.map((x) => (
                <button key={x.id} type="button" className="panel bc-surface fz-pick" onClick={() => pick(x.id)}>
                    <span className="bc-tag">{x.code}</span>
                    <b>{x.name}</b>
                </button>
            ))}
        </div>
    );
}

/* ------------------------------------------------------------------ a linha do tempo dos conceitos */

/**
 * As batidas de um momento (`[nome, ms desde o começo]`): avança sozinho, `to(nome)` pula (toque), e com Reduzir
 * movimento já nasce na última que não espera ninguém (`rest`).
 */
function useBeats<B extends string>(steps: readonly (readonly [B, number])[], rest?: B) {
    const [i, setI] = useState(() =>
        reduceMotionOn() ? steps.findIndex(([b]) => b === (rest ?? steps.at(-1)?.[0])) : 0,
    );
    useEffect(() => {
        if (i >= steps.length - 1) return;
        const id = window.setTimeout(() => setI(i + 1), steps[i + 1][1] - steps[i][1]);
        return () => clearTimeout(id);
    }, [i, steps]);
    const at = (b: B) => steps.findIndex(([x]) => x === b);
    return {
        beat: steps[i][0],
        /** Já passou (ou está em) `b`. */
        past: (b: B) => i >= at(b),
        to: (b: B) => setI((now) => Math.max(now, at(b))),
    };
}

const cry = (id: number, gain = 1) => playCry(id, useGame.getState().settings.cries, gain);
/** A escada de "moedinhas" (o som da cascata do pós-jogo): o tom sobe a cada uma. */
const ladder = (n: number, gap: number) => {
    const ids = Array.from({ length: n }, (_, i) =>
        window.setTimeout(() => playSfx('select', 2 ** ((i * 2) / 12)), i * gap),
    );
    return () => ids.forEach(clearTimeout);
};

/** Explosão de prêmio: clarão, anel duplo e faíscas (a do Transformar do Ditto, em dourado). */
const SHARD_COLORS = ['var(--yellow)', '#ffffff', 'var(--blue)', '#ffd84a', 'var(--green)', '#ffb02e'];
function Burst({ n = 18, d = 90, ring = 'var(--yellow)' }: { n?: number; d?: number; ring?: string }) {
    return (
        <span className="fz-burst" aria-hidden style={{ '--ring': ring } as CSSProperties}>
            <i className="fz-flash" />
            <i className="fz-ring" />
            <i className="fz-ring fz-ring2" />
            {Array.from({ length: n }, (_, i) => (
                <i
                    // biome-ignore lint/suspicious/noArrayIndexKey: lista fixa
                    key={i}
                    className="fz-shard"
                    style={
                        {
                            '--a': `${(i / n) * 360 + (i % 4) * 9}deg`,
                            '--d': `${d + (i % 5) * 14}px`,
                            '--s': `${i % 3 === 0 ? 8 : 5}px`,
                            background: SHARD_COLORS[i % SHARD_COLORS.length],
                        } as CSSProperties
                    }
                />
            ))}
        </span>
    );
}

const noop = () => undefined;
const sample = (id: number): PokemonInstance => ({ ...createInstance(id, new Rng(`fluidez-${id}`)), shiny: false });

/* ------------------------------------------------------------------ E-02: evolução e Destaque */

const POLIWHIRL = sample(61);
/** A vaga em que ele jogou (a evolução herda: o Poliwhirl da Ala continua Ala). */
const ROLE = viewInstance(POLIWHIRL).naturalPosition;
const POLIWRATH = evolveInstance(POLIWHIRL, 62, ROLE);
const DODRIO = sample(85);
const DODRIO_D: PokemonInstance = { ...DODRIO, special: { kind: 'destaque' } };
const ovr = (x: PokemonInstance) => ratingAt(x, ROLE).rating;

type EvoBeat =
    | 'in'
    | 'fold'
    | 'face'
    | 'blink'
    | 'fold2'
    | 'evolve'
    | 'count'
    | 'park'
    | 'in2'
    | 'fold3'
    | 'face2'
    | 'stamp'
    | 'stamped'
    | 'end';
const EVO_BEATS = [
    ['in', 0],
    ['fold', 520],
    ['face', 640],
    ['blink', 1500],
    ['fold2', 3150],
    ['evolve', 3270],
    ['count', 3650],
    ['park', 5600],
    ['in2', 5750],
    ['fold3', 6300],
    ['face2', 6420],
    ['stamp', 7150],
    ['stamped', 7420],
    ['end', 9300],
] as const satisfies readonly (readonly [EvoBeat, number])[];
/** A batida do impacto do carimbo (a carta vira Destaque nela). */
const SLAM_MS = 270;

/**
 * E-02: depois do apito, antes do Resultado. A carta que evoluiu chega de costas, vira, pisca em branco acelerando (o
 * ritmo da evolução do Game Boy), dobra e volta como a forma nova com clarão; os ▲ entram um por um com moedinha e a
 * nota conta. Ela vai pro canto, a do craque chega, vira, e o selo MVP cai do alto como carimbo: a carta vira
 * Destaque. No fim, as duas lado a lado e "Ver resultado". Toque pula pra próxima batida.
 */
function EvoReveal({ onDone }: { onDone: () => void }) {
    const { beat, past, to } = useBeats(EVO_BEATS);
    const evolved = past('evolve');
    const stamped = past('stamped');
    // sons de cada batida
    useEffect(() => {
        if (beat === 'in' || beat === 'in2') playSfx('whoosh');
        else if (beat === 'face') cry(61, 0.9);
        else if (beat === 'blink') playSfx('status');
        else if (beat === 'evolve') {
            playSfx('goal');
            cry(62, 1.1);
        } else if (beat === 'count') return ladder(6, 90);
        else if (beat === 'face2') cry(85, 0.9);
        else if (beat === 'stamp') {
            const id = window.setTimeout(() => {
                playSfx('thud');
                playSfx('kick');
            }, SLAM_MS);
            return () => clearTimeout(id);
        } else if (beat === 'stamped') playSfx('goal');
    }, [beat]);
    // toque: termina a batida da vez
    const tap = () => {
        if (!past('evolve')) to('evolve');
        else if (!past('park')) to('park');
        else if (!past('stamp')) to('stamp');
        else if (!past('end')) to('end');
    };
    const c1 = past('end') ? 'left' : past('park') ? 'park' : 'center';
    const c2 = past('end') ? 'right' : past('in2') ? 'center' : 'below';
    const old = ovr(POLIWHIRL);
    const now = ovr(POLIWRATH);
    return (
        <MomentStage label="Evolução e Destaque" className="fz-evo-stage">
            {/* biome-ignore lint/a11y/useKeyWithClickEvents: o botão do fim tem o teclado; o toque só adianta */}
            {/* biome-ignore lint/a11y/noStaticElementInteractions: idem */}
            <div className={`fz-evo b-${beat}`} onClick={tap}>
                <div className="fz-score" role="img" aria-label="Pallet FC 6 x 3 Pewter Rochedo">
                    <b>PAL</b>
                    <span className="cb-num">6</span>
                    <i>x</i>
                    <span className="cb-num">3</span>
                    <b>PEW</b>
                </div>
                <div className="fz-head">
                    {beat === 'face' || beat === 'blink' || beat === 'fold2' ? (
                        <h2 key="what" className="fz-title k-pop">
                            O quê?
                        </h2>
                    ) : past('evolve') && !past('park') ? (
                        <h2 key="evo" className="fz-title is-gold k-pop">
                            Poliwrath!
                        </h2>
                    ) : stamped && !past('end') ? (
                        <h2 key="mvp" className="fz-title is-gold k-pop">
                            Destaque!
                        </h2>
                    ) : null}
                </div>
                <div className={`fz-slot fz-c1 s-${c1}`}>
                    <div className="fz-flip">
                        {beat === 'in' ? (
                            <CardBack />
                        ) : (
                            <div className={`fz-card${evolved ? ' is-new' : ''}`}>
                                <FutCard
                                    key={evolved ? 'b' : 'a'}
                                    inst={evolved ? POLIWRATH : POLIWHIRL}
                                    position={ROLE}
                                    size="md"
                                    onTap={noop}
                                />
                            </div>
                        )}
                    </div>
                    {beat === 'evolve' && <Burst />}
                </div>
                <div className={`fz-slot fz-c2 s-${c2}`}>
                    <div className="fz-flip fz-flip2">
                        {past('face2') ? (
                            <div className={`fz-stack${stamped ? ' is-stamped' : ''}`}>
                                <div className="fz-card fz-under">
                                    <FutCard inst={DODRIO_D} size="md" onTap={noop} />
                                </div>
                                <div className="fz-card fz-over">
                                    <FutCard inst={DODRIO} size="md" onTap={noop} />
                                </div>
                            </div>
                        ) : (
                            <CardBack />
                        )}
                    </div>
                    {beat === 'stamped' && <Burst n={14} d={110} />}
                </div>
                {beat === 'stamp' && <Slam />}
                <div className="fz-foot">
                    {(beat === 'face' || beat === 'blink' || beat === 'fold2') && (
                        <p className="fz-line k-pop">Poliwhirl está evoluindo!</p>
                    )}
                    {past('evolve') && !past('park') && (
                        <p className="fz-count k-pop">
                            <b className="cb-num">
                                <CountUp from={old} to={now} ms={700} />
                            </b>
                            <span className="fz-up">
                                <HudIcon kind="up" />
                                {now - old}
                            </span>
                        </p>
                    )}
                    {stamped && !past('end') && <p className="fz-line k-pop">Dodrio · +2 em tudo</p>}
                    {past('end') && (
                        <button
                            type="button"
                            className="btn confirm big fz-go k-pop"
                            onClick={(e) => {
                                e.stopPropagation();
                                onDone();
                            }}
                        >
                            Ver resultado
                        </button>
                    )}
                </div>
            </div>
        </MomentStage>
    );
}

/**
 * O selo MVP gigante que cai como carimbo em cima do selo da carta Destaque (medido na carta de baixo, que já é a
 * Destaque): fora do zoom do palco, por isso no `body`.
 */
function Slam() {
    const [box, setBox] = useState<DOMRect | null>(null);
    useLayoutEffect(() => {
        const el = document.querySelector('.fz-under .pr-stamp');
        if (el) setBox(el.getBoundingClientRect());
    }, []);
    if (!box) return null;
    return createPortal(
        <span
            className="fz-slam"
            style={{ left: box.left, top: box.top, width: box.width, height: box.height } as CSSProperties}
            aria-hidden
        >
            <MvpStamp level={1} />
        </span>,
        document.body,
    );
}

/* ------------------------------------------------------------------ a casca do UT (E-05 e E-08) */

const TABS: [string, HudIconKind, string][] = [
    ['home', 'stadium', 'Início'],
    ['play', 'play', 'Jogar'],
    ['club', 'team', 'Clube'],
    ['shop', 'bag', 'Loja'],
    ['goals', 'medal', 'Objetivos'],
];

/** O Time Ultimate em volta do conceito: o placar de cima com as Fichas e as abas de baixo (as do jogo). */
function UtShell({
    fichas,
    badge,
    hit,
    onBack,
    children,
}: {
    fichas: number;
    badge?: Partial<Record<string, number>>;
    /** A aba (ou 'wallet') que acabou de receber um prêmio: pula. */
    hit?: string | null;
    onBack: () => void;
    children: ReactNode;
}) {
    return (
        <div className="menu-screen ut ut-hub fz-ut">
            <MenuHead
                title="Time Ultimate"
                onBack={onBack}
                side={
                    <span className={`ut-wallet${hit === 'wallet' ? ' fz-hit' : ''}`} id="fz-wallet">
                        <span className="k-res">
                            <HudIcon kind="coin" />
                            <b className="cb-num">
                                <CountUp to={fichas} ms={700} />
                            </b>
                        </span>
                    </span>
                }
            />
            <div className="ut-panel">{children}</div>
            <nav className="ut-nav" aria-label="Time Ultimate">
                <div className="ut-tabs" style={{ '--n': TABS.length, '--pos': 0 } as CSSProperties}>
                    <i className="ut-ind" aria-hidden />
                    {TABS.map(([id, icon, label]) => (
                        <button
                            type="button"
                            key={id}
                            id={`fz-tab-${id}`}
                            className={`ut-tab${id === 'home' ? ' on' : ''}${hit === id ? ' fz-hit' : ''}`}
                        >
                            <span className="ut-tab-ic">
                                <HudIcon kind={icon} />
                                {!!badge?.[id] && (
                                    <i key={badge[id]} className="ut-dot ut-count k-pop" aria-hidden>
                                        {badge[id]}
                                    </i>
                                )}
                            </span>
                            <span className="ut-tab-lbl">{label}</span>
                        </button>
                    ))}
                </div>
            </nav>
        </div>
    );
}

/** O time do UT dos conceitos: o que sai dos 2 Pacotes Mini do 1º acesso (o último fica no banco). */
const TEAM = [25, 74, 43, 66, 54, 19].map(sample);
/** As 5 vagas no piso da quadra (em % da quadra), em volta do círculo do meio. */
const SPOTS = [
    { x: 50, y: 90 },
    { x: 22, y: 74 },
    { x: 78, y: 74 },
    { x: 28, y: 50 },
    { x: 72, y: 50 },
];

function TeamOnSpots({ landing }: { landing: boolean }) {
    return (
        <>
            {SPOTS.map((s, i) => (
                <span
                    key={TEAM[i].uid}
                    className={`fz-mon${landing ? ' is-landing' : ''}`}
                    style={{ left: `${s.x}%`, top: `${s.y}%`, '--i': i } as CSSProperties}
                >
                    <FieldSprite id={TEAM[i].speciesId} anim={landing ? 'Hop' : 'Idle'} dir={0} scale={2} />
                    <i className="fz-dust" aria-hidden />
                </span>
            ))}
        </>
    );
}

/* ------------------------------------------------------------------ E-05: o 1º acesso do UT */

type FirstStage = 'idle' | 'lift' | 'packs' | 'fill' | 'ready';
const LIFT_MS = 520;
const FILL_MS = SPOTS.length * 160 + 700;

/**
 * E-05: o UT abre com o Pacote Mini em pé no meio da quadra, tremendo de tempos em tempos com luz embaixo, e as 5
 * vagas do time riscadas no piso (o "faltam 5" sem texto). O botão só diz "Abrir"; tocar no pacote também abre. O
 * pacote pula pra câmera (clarão) e entra a abertura de sempre (rasgar, leque); no Guardar, volta pra quadra e o time
 * cai nas vagas, um por um, e o botão vira o JOGAR.
 */
function UtFirst({ onBack, onAgain }: { onBack: () => void; onAgain: () => void }) {
    const [stage, setStage] = useState<FirstStage>('idle');
    const reduce = reduceMotionOn();
    useEffect(() => {
        if (stage === 'lift') {
            playSfx('whoosh');
            const id = window.setTimeout(() => setStage('packs'), reduce ? 0 : LIFT_MS);
            return () => clearTimeout(id);
        }
        if (stage === 'fill') {
            const stop = reduce ? undefined : ladder(SPOTS.length, 160);
            const id = window.setTimeout(() => setStage('ready'), reduce ? 0 : FILL_MS);
            return () => {
                stop?.();
                clearTimeout(id);
            };
        }
    }, [stage, reduce]);
    // o pacote sai de onde está no piso
    const [from, setFrom] = useState<CSSProperties>({});
    const open = () => {
        if (stage !== 'idle') return;
        const r = document.querySelector('.fz-packwrap')?.getBoundingClientRect();
        if (r)
            setFrom({
                '--x': `${r.left + r.width / 2}px`,
                '--y': `${r.top + r.height / 2}px`,
                '--w': `${r.width}px`,
            } as CSSProperties);
        setStage('lift');
    };
    const full = stage === 'fill' || stage === 'ready';
    return (
        <UtShell fichas={full ? 20 : 0} badge={full ? {} : { shop: 2 }} onBack={onBack}>
            <div className={`ut-home fz-uthome st-${stage}`}>
                <UtCourt led={full ? '5/5 NO TIME' : '0/5 NO TIME'} scale={1}>
                    {SPOTS.map((s, i) => (
                        <i
                            // biome-ignore lint/suspicious/noArrayIndexKey: vagas fixas
                            key={i}
                            className="fz-spot"
                            style={{ left: `${s.x}%`, top: `${s.y}%`, '--i': i } as CSSProperties}
                            aria-hidden
                        />
                    ))}
                    {full && <TeamOnSpots landing={stage === 'fill'} />}
                    {!full && (
                        <button type="button" className="fz-floorpack" onClick={open} aria-label="Abrir o pacote">
                            <i className="fz-beam" aria-hidden />
                            <span className="fz-packwrap">
                                <PackImg art="mini" />
                                <i className="fz-shine" aria-hidden />
                            </span>
                            <i className="fz-shadow" aria-hidden />
                            <span className="fz-sparks" aria-hidden>
                                <i />
                                <i />
                                <i />
                            </span>
                        </button>
                    )}
                </UtCourt>
                <div className="ut-home-go">
                    {stage === 'ready' ? (
                        <div className="k-pop">
                            <PlayBar
                                main={{ id: 'quick', title: '', icon: 'play', verb: 'Jogar', sub: '', go: onAgain }}
                                sheet={[]}
                                onPick={() => undefined}
                            />
                        </div>
                    ) : stage === 'fill' ? (
                        <div className="fz-go-wait" />
                    ) : (
                        <div className="es-go">
                            <button
                                type="button"
                                className="btn cb cb-green es-play fz-open"
                                onClick={open}
                                disabled={stage !== 'idle'}
                            >
                                <i className="cb-shine" aria-hidden />
                                <b className="es-play-verb">Abrir</b>
                            </button>
                        </div>
                    )}
                </div>
            </div>
            {stage === 'lift' &&
                createPortal(
                    <div className="fz-lift" style={from} aria-hidden>
                        <span className="fz-lift-pack">
                            <PackImg art="mini" />
                        </span>
                        <i className="fz-lift-flash" />
                    </div>,
                    document.body,
                )}
            {stage === 'packs' && (
                <UtPackMoment
                    open={{
                        kind: 'mini',
                        full: false,
                        packs: [
                            { cards: TEAM.slice(0, 3), repeat: [false, false, false] },
                            { cards: TEAM.slice(3), repeat: [false, false, false] },
                        ],
                    }}
                    onClose={() => setStage('fill')}
                    onPending={() => setStage('fill')}
                />
            )}
        </UtShell>
    );
}

/* ------------------------------------------------------------------ E-08: o molde do Prêmio novo */

type Prize = { item: DesafioItem; go: string; alt?: string; to: string };
/** Prêmios comuns (passe, desafio, copa), cada um com o botão do destino e o lugar pra onde voa. */
const PRIZES: Prize[] = [
    { item: { kind: 'pack', pack: 'big', n: 2 }, go: 'Guardar na Loja', alt: 'Abrir agora', to: 'shop' },
    { item: { kind: 'fichas', n: 300 }, go: 'Guardar nas Fichas', to: 'wallet' },
    { item: { kind: 'title', id: 'campeao' }, go: 'Usar no Perfil', alt: 'Depois', to: 'up' },
];
type PrizeBeat = 'drop' | 'land' | 'shake' | 'open' | 'show' | 'fly';
const PRIZE_BEATS = [
    ['drop', 0],
    ['land', 380],
    ['shake', 760],
    ['open', 2050],
    ['show', 2550],
] as const satisfies readonly (readonly [PrizeBeat, number])[];
const FLY_MS = 640;

/**
 * E-08: o prêmio comum sem a caixa de lista. Por cima do UT, a caixa de prêmio (o mesmo presente de pixel do Ditto,
 * em azul e dourado) cai, quica, treme três vezes subindo o tom e a tampa voa: clarão, anel e faíscas, e o prêmio de
 * verdade (PrizeArt) sobe de dentro girando. Embaixo só o nome, 1 linha e o botão que diz o destino; tocar nele faz o
 * prêmio voar pra lá (a aba Loja, as Fichas do canto, o Perfil) e o lugar pula. Depois vem o próximo.
 */
function PrizeConcept({ onBack, onAgain }: { onBack: () => void; onAgain: () => void }) {
    const [i, setI] = useState(0);
    const [fichas, setFichas] = useState(2340);
    const [badge, setBadge] = useState<Record<string, number>>({ shop: 1 });
    const [hit, setHit] = useState<string | null>(null);
    const p = PRIZES[i];
    const arrived = (to: string) => {
        setHit(to);
        playSfx('select', 1.5);
        if (to === 'shop') setBadge((b) => ({ ...b, shop: (b.shop ?? 0) + 2 }));
        if (to === 'wallet') setFichas((f) => f + 300);
        // o lugar pula e a pessoa vê o número mudar antes do próximo prêmio chegar
        window.setTimeout(() => setHit(null), 420);
        window.setTimeout(() => setI((n) => n + 1), reduceMotionOn() ? 0 : 520);
    };
    return (
        <UtShell fichas={fichas} badge={badge} hit={hit} onBack={onBack}>
            <div className="ut-home fz-uthome">
                <UtCourt led="PRÓXIMO: VERMILION VOLTAGEM" scale={1}>
                    <TeamOnSpots landing={false} />
                </UtCourt>
                <div className="ut-home-go">
                    {p ? (
                        <PlayBar
                            main={{ id: 'quick', title: '', icon: 'play', verb: 'Jogar', sub: '', go: () => {} }}
                            sheet={[]}
                            onPick={() => undefined}
                        />
                    ) : (
                        <button type="button" className="btn ghost fz-again k-pop" onClick={onAgain}>
                            Repetir
                        </button>
                    )}
                </div>
            </div>
            {p && <PrizeMoment key={i} prize={p} onArrive={arrived} />}
        </UtShell>
    );
}

function PrizeMoment({ prize, onArrive }: { prize: Prize; onArrive: (to: string) => void }) {
    const { t, lang } = useT();
    const { beat, past, to } = useBeats(PRIZE_BEATS);
    const [fly, setFly] = useState<CSSProperties | null>(null);
    const art = useRef<HTMLSpanElement>(null);
    const btn = useRef<HTMLButtonElement>(null);
    const txt = prizeText(prize.item, t, lang);
    useEffect(() => {
        if (beat === 'land') playSfx('thud');
        else if (beat === 'shake') return ladder(3, 420);
        else if (beat === 'open') playSfx('goal');
    }, [beat]);
    useEffect(() => {
        if (beat === 'show') btn.current?.focus({ preventScroll: true });
    }, [beat]);
    const send = () => {
        if (fly) return;
        const from = art.current?.getBoundingClientRect();
        const target =
            prize.to === 'up'
                ? null
                : document.getElementById(prize.to === 'wallet' ? 'fz-wallet' : `fz-tab-${prize.to}`);
        const goal = target?.getBoundingClientRect();
        const dx = from && goal ? goal.left + goal.width / 2 - (from.left + from.width / 2) : 0;
        const dy = from && goal ? goal.top + goal.height / 2 - (from.top + from.height / 2) : -window.innerHeight;
        playSfx('whoosh');
        setFly({ '--fx': `${dx}px`, '--fy': `${dy}px` } as CSSProperties);
        window.setTimeout(() => onArrive(prize.to), reduceMotionOn() ? 0 : FLY_MS);
    };
    return createPortal(
        <div
            className={`fz-prize b-${beat}${fly ? ' is-flying' : ''}`}
            role="dialog"
            aria-modal="true"
            aria-label={txt.name}
        >
            <i className="fz-prize-rays" aria-hidden />
            <button
                type="button"
                className="fz-prize-hit"
                onClick={() => (past('show') ? undefined : to('open'))}
                aria-label="Abrir"
                tabIndex={-1}
            />
            <div className="fz-prize-stage">
                {!past('show') && <GiftCrate open={past('open')} />}
                {beat === 'open' && <Burst n={20} d={120} />}
                {past('open') && (
                    <span ref={art} className="fz-prize-art" style={fly ?? undefined}>
                        <PrizeArt item={prize.item} />
                        <i className="fz-shine" aria-hidden />
                    </span>
                )}
            </div>
            <div className="fz-prize-text">
                {past('show') && (
                    <>
                        <h2 className="fz-prize-name">{txt.name}</h2>
                        <p className="fz-prize-hint">{txt.hint}</p>
                        <div className="fz-prize-acts">
                            <button type="button" ref={btn} className="btn confirm big" onClick={send}>
                                {prize.go}
                            </button>
                            {prize.alt && (
                                <button type="button" className="btn ghost" onClick={send}>
                                    {prize.alt}
                                </button>
                            )}
                        </div>
                    </>
                )}
            </div>
        </div>,
        document.body,
    );
}

/**
 * A caixa de prêmio em pixel art (16x16, a mesma geometria do presente do Ditto), em azul da transmissão com fita
 * dourada; `open` = a tampa voa.
 */
function GiftCrate({ open }: { open: boolean }) {
    return (
        <span className={`fz-crate${open ? ' is-open' : ''}`}>
            <svg viewBox="0 -2 16 18" shapeRendering="crispEdges" aria-hidden>
                <g className="fz-crate-body">
                    <rect x="1" y="7" width="14" height="9" fill="#2f63d6" />
                    <rect x="12" y="7" width="3" height="9" fill="#2049a8" />
                    <rect x="1" y="7" width="14" height="1" fill="#14307a" />
                    <rect x="1" y="15" width="14" height="1" fill="#14307a" />
                    <rect x="7" y="7" width="2" height="9" fill="#f2c230" />
                    <rect x="3" y="9" width="1" height="1" fill="#7fb0ff" />
                    <rect x="4" y="10" width="1" height="1" fill="#7fb0ff" />
                </g>
                <g className="fz-crate-lid">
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
            <i className="fz-crate-glow" aria-hidden />
        </span>
    );
}
