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
                className={`panel bc-surface bc-stripe ut-block ut-hl-slide is-event dg-slide is-${stage}${beat ? ` beat-${beat}` : ''}`}
            >
                <button
                    type="button"
                    className="dg-stage"
                    disabled={stage !== 'day'}
                    onClick={() => setStage('open')}
                    aria-label="Abrir o presente"
                >
                    <span className="dg-glow" aria-hidden />
                    {!shown && <DittoBox face={stage !== 'soon'} />}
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
        </section>
    );
}

/**
 * O presente em pixel art (16x16). Atrás da tampa, a fresta roxa com os olhinhos (aparece quando a tampa levanta);
 * `face` = a cara do Ditto na frente da caixa (dia 25).
 */
function DittoBox({ face }: { face: boolean }) {
    return (
        <span className="dg-boxwrap">
            <svg className="dg-box" viewBox="0 -4 16 22" shapeRendering="crispEdges" aria-hidden>
                <g className="dg-goo">
                    <rect x="11" y="16" width="3" height="1" fill="#b98ad6" />
                    <rect x="12" y="17" width="1" height="1" fill="#9a6cc0" />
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
                    {face && (
                        <g className="dg-face">
                            <rect x="4" y="10" width="1" height="2" fill="#2a0e14" />
                            <rect x="11" y="10" width="1" height="2" fill="#2a0e14" />
                            <rect x="5" y="13" width="1" height="1" fill="#2a0e14" />
                            <rect x="6" y="14" width="4" height="1" fill="#2a0e14" />
                            <rect x="10" y="13" width="1" height="1" fill="#2a0e14" />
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
