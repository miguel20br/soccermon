import { type CSSProperties, useEffect, useState } from 'react';
import { FieldSprite } from '../ambientes/FieldSprite';
import { PackImg } from './pack-art';
import './ditto-gift.css';

/**
 * O presente de Natal que é o Ditto (conceito B caprichado, `?lab=presente&v=d`). Na mesma língua do Ditto no jogo: o
 * Transformar da partida (amassa como gelatina, pisca em branco acelerando, explode em anel roxo duplo) e o disfarce
 * que derrete em roxo no pacote.
 * - Antes do dia 25: a tampa levanta sozinha e dois olhinhos espiam na fresta roxa, olham pros lados e a tampa bate;
 *   às vezes escorre uma gota roxa por baixo e volta.
 * - Dia 25: o presente pula de ansiedade, com a cara do Ditto na frente e luz roxa saindo pelas frestas.
 * - Toque: amassa, estica, pisca em branco, explode (anel roxo, clarão, pedaços do embrulho) e sai o Ditto de gorro,
 *   que pula e levanta o Pick de Natal.
 */
type Stage = 'soon' | 'day' | 'open';
/** As gracinhas de antes do dia 25 (ms de cada uma) e as reações ao toque. */
export const GAGS = { espiada: 2600, gota: 1500, espirro: 2000, arvore: 2600, pikachu: 2300, meowth: 3900 } as const;
const TAPS = { risada: 1300, esconde: 1900, bravo: 1300 } as const;
type Gag = keyof typeof GAGS | keyof typeof TAPS;
const DUR: Record<Gag, number> = { ...GAGS, ...TAPS };
const pick = <T,>(xs: readonly T[], not?: T) => {
    const ok = xs.filter((x) => x !== not);
    return ok[Math.floor(Math.random() * ok.length)];
};
type Beat = 'squash' | 'blink' | 'pop' | 'pack';
const BEATS: [Beat, number][] = [
    ['squash', 0],
    ['blink', 420],
    ['pop', 1150],
    ['pack', 1750],
];

export function DittoGift() {
    const [stage, setStage] = useState<Stage>('soon');
    const [run, setRun] = useState(0);
    const [beat, setBeat] = useState<Beat | null>(null);
    // no lab, `&gag=meowth` repete uma só
    const forced = new URLSearchParams(location.search).get('gag') as Gag | null;
    const [gag, setGag] = useState<{ g: Gag | null; n: number; last?: Gag }>({ g: null, n: 0 });
    useEffect(() => {
        if (stage !== 'soon') return;
        if (gag.g) {
            const id = setTimeout(() => setGag((x) => ({ g: null, n: x.n, last: x.g ?? undefined })), DUR[gag.g]);
            return () => clearTimeout(id);
        }
        const wait = forced ? 900 : 2200 + Math.random() * 1600;
        const id = setTimeout(
            () => setGag((x) => ({ g: forced ?? pick(Object.keys(GAGS) as Gag[], x.last), n: x.n + 1 })),
            wait,
        );
        return () => clearTimeout(id);
    }, [stage, gag.g, forced]);
    const tap = () => {
        if (stage === 'day') setStage('open');
        else if (stage === 'soon')
            setGag((x) => ({ g: pick(Object.keys(TAPS) as Gag[], x.g ?? undefined), n: x.n + 1 }));
    };
    const g = stage === 'soon' ? (gag.g ?? 'none') : null;
    const face = stage !== 'soon' ? 'smile' : g === 'risada' ? 'happy' : g === 'bravo' ? 'angry' : null;
    useEffect(() => {
        if (stage !== 'open') return;
        const ids = BEATS.map(([b, at]) => setTimeout(() => setBeat(b), at));
        return () => ids.forEach(clearTimeout);
    }, [stage]);
    const shown = beat === 'pop' || beat === 'pack';
    return (
        <section className="pz-concept">
            <h3>B. Ditto disfarçado (caprichado)</h3>
            <div
                key={run}
                className={`panel bc-surface bc-stripe ut-block ut-hl-slide is-event dg-slide is-${stage}${beat ? ` beat-${beat}` : ''}${g ? ` gag-${g}` : ''}`}
                style={{ '--dur': `${g && g !== 'none' ? DUR[g] : 2400}ms` } as CSSProperties}
            >
                <button
                    type="button"
                    className="dg-stage"
                    disabled={stage === 'open'}
                    onClick={tap}
                    aria-label="Abrir o presente"
                >
                    <span className="dg-glow" aria-hidden />
                    {!shown && <DittoBox key={gag.n} face={face} />}
                    {g === 'espirro' && <Puff key={gag.n} />}
                    {g === 'meowth' && <Meowth key={gag.n} />}
                    {shown && <Pop />}
                    {shown && (
                        <span className="dg-ditto">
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
                        <span className="dg-pack">
                            <PackImg art="evento-natal-2026" />
                            <i className="dg-shine" aria-hidden />
                        </span>
                    )}
                </button>
                <span className="dg-text">
                    <span className="bc-lbl">Presente de Natal</span>
                    {stage === 'soon' && (
                        <>
                            <b className="dg-big">
                                Abre em <em>4</em> dias
                            </b>
                            <small>Tem alguma coisa se mexendo aí dentro</small>
                        </>
                    )}
                    {stage === 'day' && (
                        <>
                            <b className="dg-big dg-gold">Chegou!</b>
                            <small>Toque no presente</small>
                        </>
                    )}
                    {stage === 'open' && !shown && <b className="dg-big dg-gold">Chegou!</b>}
                    {shown && (
                        <>
                            <b className="dg-big dg-gold dg-popin">Era o Ditto!</b>
                            {beat === 'pack' && <small className="dg-popin">Ele trouxe um Pick de Natal</small>}
                        </>
                    )}
                </span>
            </div>
            <div className="pz-ctl">
                <button
                    type="button"
                    className="btn ghost"
                    onClick={() => {
                        setStage('soon');
                        setBeat(null);
                        setRun((n) => n + 1);
                    }}
                >
                    Antes do dia 25
                </button>
                <button
                    type="button"
                    className="btn confirm"
                    onClick={() => {
                        setStage('day');
                        setBeat(null);
                        setRun((n) => n + 1);
                    }}
                >
                    Simular dia 25
                </button>
            </div>
            <small className="muted">
                Gracinhas: {Object.keys(GAGS).join(', ')} (no lab: &amp;gag=nome). Toque antes do dia 25:{' '}
                {Object.keys(TAPS).join(', ')}.
            </small>
        </section>
    );
}

/**
 * O presente em pixel art (16x16). Atrás da tampa, a fresta roxa com os olhinhos (aparece quando a tampa levanta);
 * `face` = a cara do Ditto na frente da caixa (dia 25: sorriso; no toque: rindo ou bravo). Orelhas, rabo e a árvore
 * ficam escondidos até a gracinha deles.
 */
type Face = 'smile' | 'happy' | 'angry' | null;
const INK = '#2a0e14';
function DittoBox({ face }: { face: Face }) {
    return (
        <span className="dg-boxwrap">
            <svg className="dg-box" viewBox="0 -4 16 22" shapeRendering="crispEdges" aria-hidden>
                <g className="dg-goo">
                    <rect x="11" y="16" width="3" height="1" fill="#b98ad6" />
                    <rect x="12" y="17" width="1" height="1" fill="#9a6cc0" />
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
                    <rect x="1" y="4" width="14" height="3" fill="#b98ad6" />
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
                </g>
                <g className="dg-lid">
                    <rect x="0" y="4" width="16" height="3" fill="#e04650" />
                    <rect x="13" y="4" width="3" height="3" fill="#b4303c" />
                    <rect x="7" y="4" width="2" height="3" fill="#ffd84a" />
                    <rect x="3" y="1" width="4" height="3" fill="#ffd84a" />
                    <rect x="4" y="2" width="2" height="1" fill="#c8961e" />
                    <rect x="9" y="1" width="4" height="3" fill="#ffd84a" />
                    <rect x="10" y="2" width="2" height="1" fill="#c8961e" />
                    <rect x="7" y="2" width="2" height="2" fill="#f2c230" />
                </g>
            </svg>
            <Tree />
        </span>
    );
}

/** A arvorezinha que o Ditto vira (callback do News #3): estrela, enfeites e os olhinhos dele. */
const TREE: [number, number, number, number, string][] = [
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
            {TREE.map(([x, y, w, h, fill]) => (
                <rect key={`${x},${y},${fill}`} x={x} y={y} width={w} height={h} fill={fill} />
            ))}
        </svg>
    );
}

/** A nuvem de neve do espirro. */
function Puff() {
    return (
        <span className="dg-puff" aria-hidden>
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

/** O Meowth ladrão: entra de fininho pela esquerda, fareja, leva o bote do presente e foge. */
function Meowth() {
    const [at, setAt] = useState<'in' | 'sniff' | 'flee'>('in');
    useEffect(() => {
        const a = setTimeout(() => setAt('sniff'), 1200);
        const b = setTimeout(() => setAt('flee'), 2250);
        return () => {
            clearTimeout(a);
            clearTimeout(b);
        };
    }, []);
    return (
        <span className={`dg-visitor is-${at}`}>
            <FieldSprite
                id={52}
                anim={at === 'sniff' ? 'Idle' : 'Walk'}
                dir={at === 'flee' ? 6 : 2}
                scale={2}
                style={{ position: 'absolute' }}
            />
            {at === 'flee' && (
                <svg className="dg-bang" viewBox="0 0 3 5" shapeRendering="crispEdges" aria-hidden>
                    <rect x="1" y="0" width="1" height="3" fill="#ffd84a" />
                    <rect x="1" y="4" width="1" height="1" fill="#ffd84a" />
                </svg>
            )}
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
