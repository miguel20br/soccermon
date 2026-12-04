import { useEffect, useState } from 'react';
import { FieldSprite } from '../ambientes/FieldSprite';
import { MenuHead } from '../components/MenuHead';
import { DittoGift } from './DittoGift';
import { PackImg } from './pack-art';
import './ultimate.css';
import './presente-lab.css';

/**
 * Conceitos do aviso do presente de Natal do UT (`?lab=presente`, só dev e prévia; `&v=a|b|c` mostra um só):
 * A = o presente que treme, B = Ditto disfarçado de presente, C = Pikachu de gorro entregando. "Dia 25" simula a
 * chegada; tocar no presente abre.
 */
type Stage = 'soon' | 'day' | 'open';
const NAMES = {
    d: 'B. Ditto disfarçado (caprichado)',
    a: 'A. O presente que treme',
    b: 'B. Ditto disfarçado',
    c: 'C. Pikachu entrega',
} as const;
type V = keyof typeof NAMES;

export function PresenteLab({ onExit }: { onExit: () => void }) {
    const only = new URLSearchParams(location.search).get('v') as V | null;
    const vs = only ? [only] : (Object.keys(NAMES) as V[]);
    return (
        <div className="menu-screen pz-lab">
            <MenuHead title="Presente · conceitos" onBack={onExit} />
            {vs.map((v) => (v === 'd' ? <DittoGift key={v} /> : <Concept key={v} v={v as Exclude<V, 'd'>} />))}
        </div>
    );
}

function Concept({ v }: { v: Exclude<V, 'd'> }) {
    const [stage, setStage] = useState<Stage>('soon');
    const [run, setRun] = useState(0);
    return (
        <section className="pz-concept">
            <h3>{NAMES[v]}</h3>
            <div className={`panel bc-surface bc-stripe ut-block ut-hl-slide is-event pz-slide pz-${v} is-${stage}`}>
                <Stage key={run} v={v} stage={stage} onOpen={() => setStage('open')} />
                <span className="pz-text">
                    <span className="bc-lbl">Presente de Natal</span>
                    {stage === 'soon' && (
                        <>
                            <b className="pz-big">
                                Abre em <em>4</em> dias
                            </b>
                            <small>Pegue de 25/12 a 05/01</small>
                        </>
                    )}
                    {stage === 'day' && (
                        <>
                            <b className="pz-big">Chegou!</b>
                            <small>Toque no presente</small>
                        </>
                    )}
                    {stage === 'open' && (
                        <>
                            <b className="pz-big">{v === 'b' ? 'Era o Ditto!' : 'Pick de Natal'}</b>
                            <small>{v === 'b' ? 'Ele trouxe um Pick de Natal' : 'Escolha 1 de 3'}</small>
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
                        setRun((n) => n + 1);
                    }}
                >
                    Antes do dia 25
                </button>
                <button
                    type="button"
                    className="btn confirm pz-day"
                    onClick={() => {
                        setStage('day');
                        setRun((n) => n + 1);
                    }}
                >
                    Simular dia 25
                </button>
            </div>
        </section>
    );
}

function Stage({ v, stage, onOpen }: { v: V; stage: Stage; onOpen: () => void }) {
    // C: o Pikachu entra andando, o presente cai, ele pula e fica do lado
    const [pika, setPika] = useState<'walk' | 'drop' | 'hop' | 'stay'>(v === 'c' && stage === 'soon' ? 'walk' : 'stay');
    useEffect(() => {
        if (pika === 'stay') return;
        const next = { walk: 'drop', drop: 'hop', hop: 'stay' } as const;
        const id = setTimeout(() => setPika(next[pika]), { walk: 1500, drop: 600, hop: 700 }[pika]);
        return () => clearTimeout(id);
    }, [pika]);
    const open = stage === 'open';
    const boxIn = v !== 'c' || pika !== 'walk';
    return (
        <button
            type="button"
            className={`pz-stage pika-${pika}`}
            disabled={stage !== 'day'}
            onClick={onOpen}
            aria-label="Abrir o presente"
        >
            {stage === 'day' && <span className="pz-rays" aria-hidden />}
            {boxIn && !(open && v === 'b') && <GiftBox eyes={v === 'b'} />}
            {open && <Confetti />}
            {open && v === 'b' && (
                <span className="pz-sprite pz-ditto">
                    <FieldSprite id={132} anim="Hop" dir={0} scale={2} hat="lab" style={{ position: 'absolute' }} />
                </span>
            )}
            {open && (
                <span className="pz-pack">
                    <PackImg art="evento-natal-2026" />
                </span>
            )}
            {v === 'c' && (
                <span className="pz-sprite pz-pika">
                    <FieldSprite
                        id={25}
                        anim={pika === 'walk' ? 'Walk' : pika === 'hop' ? 'Hop' : 'Idle'}
                        dir={pika === 'walk' ? 2 : 0}
                        scale={2}
                        hat="lab"
                        style={{ position: 'absolute' }}
                    />
                </span>
            )}
        </button>
    );
}

/** O presente em pixel art (16x16): corpo, fita, tampa com laço; `eyes` = a cara do Ditto. */
function GiftBox({ eyes }: { eyes: boolean }) {
    return (
        <svg className="pz-box" viewBox="0 0 16 16" shapeRendering="crispEdges" aria-hidden>
            <g className="pz-body">
                <rect x="1" y="7" width="14" height="9" fill="#c8323a" />
                <rect x="12" y="7" width="3" height="9" fill="#9c2230" />
                <rect x="1" y="7" width="14" height="1" fill="#7a1a26" />
                <rect x="7" y="7" width="2" height="9" fill="#f2c230" />
                {eyes && (
                    <g className="pz-eyes">
                        <rect x="4" y="10" width="1" height="2" fill="#2a0e14" />
                        <rect x="11" y="10" width="1" height="2" fill="#2a0e14" />
                        <rect x="5" y="13" width="6" height="1" fill="#2a0e14" />
                    </g>
                )}
            </g>
            <g className="pz-lid">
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
    );
}

const COLORS = ['#ffd84a', '#e04650', '#6ccf7a', '#ffffff', '#7ab8ff'];
function Confetti() {
    return (
        <span className="pz-confetti" aria-hidden>
            {Array.from({ length: 16 }, (_, i) => (
                <i
                    // biome-ignore lint/suspicious/noArrayIndexKey: lista fixa
                    key={i}
                    style={
                        {
                            '--a': `${(i / 16) * 360 + (i % 3) * 7}deg`,
                            '--d': `${38 + (i % 4) * 10}px`,
                            background: COLORS[i % COLORS.length],
                        } as React.CSSProperties
                    }
                />
            ))}
        </span>
    );
}
