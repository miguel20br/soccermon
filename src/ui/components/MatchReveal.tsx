import { type CSSProperties, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Position } from '../../engine/attributes';
import { species } from '../../engine/data';
import { type PokemonInstance, viewInstance } from '../../engine/instance';
import type { MatchResult } from '../../engine/runners/batch-runner';
import { specialBonus } from '../../engine/specials';
import { playCry, playSfx } from '../../game/audio';
import { useT } from '../../i18n/react';
import { useGame } from '../../store/game-store';
import type { CountItem, MedalNear } from '../../store/tally';
import { MomentStage } from '../kit/MomentStage';
import { Burst, coinLadder, useBeats } from '../kit/moment-fx';
import { editionLabel } from '../rarity';
import { ratingAt } from '../rating';
import { reduceMotionOn } from '../reduce-motion';
import { CountUp } from './CountUp';
import { FutCard } from './FutCard';
import { CountPocket, CountStep, NearLine } from './MatchCount';
import { HudIcon } from './MatchHud';
import { MvpStamp } from './PokeCard2';
import './match-reveal.css';

/** Uma revelação do fim da partida: quem evoluiu (uma por evolução) e a carta Destaque. */
export type MatchRevealItem = {
    kind: 'evo' | 'destaque';
    uid: string;
    before: PokemonInstance;
    after: PokemonInstance;
    /** A vaga em que ele jogou (a nota da carta é a dela). */
    role: Position;
};

/** A forma de antes de uma evolução (o contrário do `evolveInstance`, só pro desenho da carta). */
function unevolve(inst: PokemonInstance, from: number, role: Position): PokemonInstance {
    const n = (inst.evolved ?? 1) - 1;
    const out: PokemonInstance = { ...inst, speciesId: from, evolvedFrom: inst.evolvedFrom?.slice(0, -1) };
    if (n > 0) out.evolved = n;
    else delete out.evolved;
    if (inst.inherited?.at(-1) === role) out.inherited = inst.inherited.slice(0, -1);
    return out;
}

/** A carta antes do selo desta partida (Destaque novo, nível a mais, MVP de Ícone e Evento). */
function unstamp(inst: PokemonInstance): PokemonInstance {
    const s = inst.special;
    if (!s) return inst;
    const level = (s.level ?? 1) - 1;
    if (s.kind === 'destaque' && level < 1) {
        const { special: _, ...rest } = inst;
        return rest;
    }
    const special = { ...s };
    if (level > (s.kind === 'destaque' ? 1 : 0)) special.level = level;
    else delete special.level;
    return { ...inst, special };
}

/**
 * O que a partida revela entre o apito e o Resultado (E-02): cada evolução do seu time, na ordem em que aconteceu, e
 * depois a carta Destaque. Sem nenhuma, nada (quem não teve não espera). Evolução do rival fica de fora. `picks` já
 * tem a forma nova e o selo (o run depois do apito).
 */
export function matchReveals(
    match: Pick<MatchResult, 'events'>,
    picks: readonly PokemonInstance[],
    destaqueUid: string | null | undefined,
    roleOf: (uid: string) => Position | undefined,
): MatchRevealItem[] {
    const evos = match.events.flatMap((e) => (e.type === 'evolve' && e.team === 0 ? [e] : []));
    const out: MatchRevealItem[] = [];
    evos.forEach((e, k) => {
        const final = picks.find((p) => p.uid === e.uid);
        if (!final) return;
        // a carta como estava no meio da partida: sem o selo do fim e sem as evoluções que vieram depois desta
        let after = e.uid === destaqueUid ? unstamp(final) : final;
        for (const later of evos.slice(k + 1).reverse())
            if (later.uid === e.uid) after = unevolve(after, later.from, later.role);
        out.push({ kind: 'evo', uid: e.uid, before: unevolve(after, e.from, e.role), after, role: e.role });
    });
    const star = destaqueUid ? picks.find((p) => p.uid === destaqueUid) : undefined;
    if (star)
        out.push({
            kind: 'destaque',
            uid: star.uid,
            before: unstamp(star),
            after: star,
            role: roleOf(star.uid) ?? viewInstance(star).naturalPosition,
        });
    return out;
}

type Beat = 'in' | 'fold' | 'face' | 'stamp' | 'stamped' | 'done';
const STAR = [
    ['in', 0],
    ['fold', 520],
    ['face', 640],
    ['stamp', 1300],
    ['stamped', 1570],
    ['done', 3300],
] as const satisfies readonly (readonly [Beat, number])[];
/** A batida do impacto do carimbo (a carta vira Destaque nela). */
const SLAM_MS = 270;
/** O recap das evoluções fica isso no palco antes de seguir sozinho. */
const RECAP_MS = 2200;

const cry = (id: number, gain = 1) => playCry(id, useGame.getState().settings.cries, gain);
const short = (name: string) =>
    name
        .replace(/[^\p{L}\p{N}]/gu, '')
        .slice(0, 3)
        .toUpperCase();

/**
 * Entre o apito e o Resultado (E-02, ADR 0010), na Copa, na Rota e no Time Ultimate: a contagem do que a partida deu
 * (MatchCount: ₽ ou Fichas, passe, Evolução do UT), o recap das evoluções e a carta Destaque, e por fim recorde e
 * medalha, uma por vez. A evolução já teve o momento dela na quadra (tela cheia): aqui é só o recap, as cartas novas
 * juntas com a nota contando (Miguel, 10/12). A carta do craque chega de costas, vira e leva o selo MVP caindo como
 * carimbo. Tocar adianta; a última tem o "Ver resultado". Reduzir movimento: cada uma já nasce no fim.
 */
/** A saída pro Resultado (ms): igual à `mr-leave` do CSS. */
const LEAVE_MS = 300;

export function MatchReveal({
    items,
    lead = [],
    tail = [],
    near,
    score,
    names,
    onDone,
}: {
    items: readonly MatchRevealItem[];
    /** A contagem (MatchCount): o que a partida pagou vem antes das cartas; recorde e medalha, depois. */
    lead?: readonly CountItem[];
    tail?: readonly CountItem[];
    /** O "faltam N" de uma medalha, discreto, embaixo do botão do fim. */
    near?: MedalNear | null;
    score: readonly [number, number];
    names: readonly [string, string];
    onDone: () => void;
}) {
    const { t } = useT();
    const [i, setI] = useState(0);
    const [leaving, setLeaving] = useState(false);
    const evos = items.filter((x) => x.kind === 'evo');
    const cards: ({ recap: MatchRevealItem[] } | { card: MatchRevealItem })[] = [
        ...(evos.length ? [{ recap: evos }] : []),
        ...items.filter((x) => x.kind !== 'evo').map((card) => ({ card })),
    ];
    const steps: ({ recap: MatchRevealItem[] } | { card: MatchRevealItem } | { count: CountItem; k: number })[] = [
        ...lead.map((count, k) => ({ count, k })),
        ...cards,
        ...tail.map((count, k) => ({ count, k: lead.length + k })),
    ];
    const pocket = [...lead, ...tail];
    // o chip k do bolso acende quando o número dele já voou (a contagem passou dele)
    const pocketOn = (k: number) => (k < lead.length ? k : cards.length + k) < i;
    const last = i >= steps.length - 1;
    const step = steps[i];
    // a última carta não corta seco pro Resultado: ela encolhe e desce pro chip onde fica, e o palco apaga (ADR 0004)
    const next = () => {
        if (!last) return setI(i + 1);
        if (reduceMotionOn()) return onDone();
        if (leaving) return;
        setLeaving(true);
        window.setTimeout(onDone, LEAVE_MS);
    };
    return (
        <MomentStage
            label={t(items.length ? 'result.reveal.label' : 'result.count.label')}
            className={`mr-stage${leaving ? ' is-leaving' : ''}`}
        >
            <div className="mr-score" role="img" aria-label={`${names[0]} ${score[0]} x ${score[1]} ${names[1]}`}>
                <b>{short(names[0])}</b>
                <span className="cb-num">{score[0]}</span>
                <i>x</i>
                <span className="cb-num">{score[1]}</span>
                <b>{short(names[1])}</b>
            </div>
            <CountPocket items={pocket} on={pocketOn} />
            {'recap' in step ? (
                <Recap key={i} items={step.recap} last={last} onNext={next} near={last ? near : null} />
            ) : 'card' in step ? (
                <Reveal key={i} item={step.card} last={last} onNext={next} near={last ? near : null} />
            ) : (
                <CountStep key={i} item={step.count} pocket={step.k} last={last} onNext={next} near={near} />
            )}
        </MomentStage>
    );
}

/** As evoluções da partida juntas: a carta nova de cada um (duas evoluções do mesmo, uma carta) e a nota contando. */
function Recap({
    items,
    last,
    onNext,
    near,
}: {
    items: readonly MatchRevealItem[];
    last: boolean;
    onNext: () => void;
    near?: MedalNear | null;
}) {
    const { t, tn } = useT();
    const reduce = reduceMotionOn();
    const btn = useRef<HTMLButtonElement>(null);
    // Charmander → Charmeleon → Charizard na mesma partida: uma carta, da primeira forma à última
    const byUid = new Map<string, MatchRevealItem>();
    for (const x of items) {
        const was = byUid.get(x.uid);
        byUid.set(x.uid, was ? { ...x, before: was.before } : x);
    }
    const mons = [...byUid.values()];
    // biome-ignore lint/correctness/useExhaustiveDependencies: uma vez por recap (o key troca a cada passo)
    useEffect(() => {
        playSfx('whoosh');
        const stop = coinLadder(6, 90);
        if (last || reduce) {
            btn.current?.focus({ preventScroll: true });
            return stop;
        }
        const id = window.setTimeout(onNext, RECAP_MS);
        return () => {
            stop();
            clearTimeout(id);
        };
    }, []);
    return (
        // biome-ignore lint/a11y/useKeyWithClickEvents: o botão do fim tem o teclado; o toque só adianta
        // biome-ignore lint/a11y/noStaticElementInteractions: idem
        <div className="mr-reveal mr-recap" onClick={onNext}>
            <div className="mr-head">
                <h2 className="mr-title is-gold k-pop">{tn('result.reveal.recap', mons.length)}</h2>
            </div>
            <div className="mr-recap-row">
                {mons.map((x, k) => {
                    const old = ratingAt(x.before, x.role).rating;
                    const now = ratingAt(x.after, x.role).rating;
                    return (
                        <div
                            key={x.uid}
                            className="mr-recap-card k-pop"
                            style={{ animationDelay: `${k * 120}ms` } as CSSProperties}
                        >
                            <div className="mr-card">
                                <FutCard inst={x.after} position={x.role} size="md" onTap={noop} />
                            </div>
                            <p className="mr-count">
                                <b className="cb-num">
                                    <CountUp from={old} to={now} ms={700} />
                                </b>
                                {now > old && (
                                    <span className="mr-up">
                                        <HudIcon kind="up" />
                                        {now - old}
                                    </span>
                                )}
                            </p>
                        </div>
                    );
                })}
            </div>
            <div className="mr-foot">
                {(last || reduce) && (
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
                {last && <NearLine near={near} />}
            </div>
        </div>
    );
}

/** A carta Destaque: chega de costas, vira e o selo MVP cai como carimbo. */
function Reveal({
    item,
    last,
    onNext,
    near,
}: {
    item: MatchRevealItem;
    last: boolean;
    onNext: () => void;
    near?: MedalNear | null;
}) {
    const { t } = useT();
    const { beat, past, to } = useBeats(STAR);
    const shown = past('stamped');
    const reduce = reduceMotionOn();
    const btn = useRef<HTMLButtonElement>(null);
    // sons de cada batida
    useEffect(() => {
        if (beat === 'in') playSfx('whoosh');
        else if (beat === 'face') cry(item.before.speciesId, 0.9);
        else if (beat === 'stamp') {
            const id = window.setTimeout(() => {
                playSfx('thud');
                playSfx('kick');
            }, SLAM_MS);
            return () => clearTimeout(id);
        } else if (beat === 'stamped') playSfx('goal');
    }, [beat, item]);
    // a próxima vem sozinha; a última espera o "Ver resultado" (com Reduzir movimento, todas esperam o toque)
    useEffect(() => {
        if (beat === 'done' && !last && !reduce) onNext();
    }, [beat, last, reduce, onNext]);
    useEffect(() => {
        if (shown) btn.current?.focus({ preventScroll: true });
    }, [shown]);
    const tap = () => (shown ? onNext() : to('stamp'));
    const name = (x: PokemonInstance) => x.nickname ?? species(x.speciesId).name;
    const s = item.after.special;
    const title =
        s?.kind === 'icone' || s?.kind === 'evento'
            ? t('result.mvpTitle', { ed: editionLabel(s.kind), n: s.level ?? 1 })
            : (s?.level ?? 1) > 1
              ? t('result.destaqueLevelTitle', { n: s?.level ?? 1 })
              : t('result.reveal.destaque');
    return (
        // biome-ignore lint/a11y/useKeyWithClickEvents: o botão do fim tem o teclado; o toque só adianta
        // biome-ignore lint/a11y/noStaticElementInteractions: idem
        <div className={`mr-reveal is-${item.kind} b-${beat}`} onClick={tap}>
            <div className="mr-head">
                {shown && (
                    <h2 key="done" className="mr-title is-gold k-pop">
                        {title}
                    </h2>
                )}
            </div>
            <div className="mr-slot">
                <div className="mr-flip">
                    {beat === 'in' || beat === 'fold' ? (
                        <CardBack />
                    ) : (
                        <div className={`mr-stack${shown ? ' is-stamped' : ''}`}>
                            <div className="mr-card mr-under">
                                <FutCard inst={item.after} position={item.role} size="md" onTap={noop} />
                            </div>
                            <div className="mr-card mr-over">
                                <FutCard inst={item.before} position={item.role} size="md" onTap={noop} />
                            </div>
                        </div>
                    )}
                </div>
                {beat === 'stamped' && <Burst n={14} d={110} />}
            </div>
            {beat === 'stamp' && <Slam level={Math.max(1, s?.level ?? 1)} />}
            <div className="mr-foot">
                {shown && (
                    <p className="mr-count k-pop">
                        <span className="mr-line">
                            {t('result.reveal.bonus', { name: name(item.after), n: specialBonus(item.after) })}
                        </span>
                    </p>
                )}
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

const noop = () => undefined;

/** O verso da carta (o mesmo do Pick do Time Ultimate, `.ut-cardback`), sem puxar o módulo do Pick pra cá. */
function CardBack() {
    return (
        <span className="ut-cardback">
            <img src="assets/ui/simbolo.svg" alt="" />
        </span>
    );
}

/**
 * O selo MVP gigante que cai como carimbo em cima do selo da carta Destaque (medido na carta de baixo, que já é a
 * Destaque): fora do zoom do palco, por isso no `body`.
 */
function Slam({ level }: { level: number }) {
    const [box, setBox] = useState<DOMRect | null>(null);
    useLayoutEffect(() => {
        const el = document.querySelector('.mr-under .pr-stamp');
        if (el) setBox(el.getBoundingClientRect());
    }, []);
    if (!box) return null;
    return createPortal(
        <span
            className="mr-slam"
            style={{ left: box.left, top: box.top, width: box.width, height: box.height } as CSSProperties}
            aria-hidden
        >
            <MvpStamp level={level} />
        </span>,
        document.body,
    );
}
