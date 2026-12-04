import { type CSSProperties, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { PokemonInstance } from '../../engine/instance';
import { playSfx } from '../../game/audio';
import { useT } from '../../i18n/react';
import { STARTERS } from '../../store/ultimate/rules';
import { FieldSprite } from '../ambientes/FieldSprite';
import { PlayBar } from '../ambientes/PlayBar';
import { Coach } from '../coach/Coach';
import { coinLadder } from '../kit/moment-fx';
import { reduceMotionOn } from '../reduce-motion';
import { UtCourt } from './Home';
import { PackImg } from './pack-art';

/** As 5 vagas no piso da quadra (em % da quadra), em volta do círculo do meio: a 1ª é a do gol, perto da câmera. */
const SPOTS = [
    { x: 50, y: 90 },
    { x: 22, y: 74 },
    { x: 78, y: 74 },
    { x: 28, y: 50 },
    { x: 72, y: 50 },
];
/** O pacote pula pra câmera antes da abertura (ms). */
const LIFT_MS = 520;
/** Um cai a cada STEP ms; o último ainda quica e levanta poeira. */
const STEP_MS = 160;
const FILL_MS = SPOTS.length * STEP_MS + 700;

/** Em que pé está o 1º acesso: o pacote na quadra, ele pulando pra câmera, os titulares caindo, o JOGAR. */
export type FirstStage = 'idle' | 'lift' | 'fill' | 'ready';

/**
 * Da quadra vazia pro time (E-05): enquanto falta titular e um pacote está aberto (`busy`), espera; o time completo
 * com tudo fechado faz os titulares caírem; com Reduzir movimento, já fica pronto.
 */
export function firstNext(stage: FirstStage, ready: boolean, busy: boolean, reduce: boolean): FirstStage {
    if (stage === 'ready' || stage === 'fill' || !ready || busy) return stage;
    return reduce ? 'ready' : 'fill';
}

/**
 * 1º acesso do Time Ultimate (E-05, ADR 0010): sem time, o Início é só a quadra com o pacote em pé no círculo do meio,
 * tremendo de tempos em tempos com luz embaixo, as 5 vagas riscadas piscando no piso e o letreiro "0/5 NO TIME"; o
 * botão só diz "Abrir" (tocar no pacote também abre). O pacote pula pra câmera e entra a abertura de sempre
 * (`onOpen`, o `openFirst` do Ultimate.tsx); na volta, com o time completo, os titulares caem nas vagas um por um com
 * poeira e moedinha, as vagas acendem e o botão vira o JOGAR. Os balões do modo (Objetivos e Loja) vêm só aí: o
 * pacote tremendo já é a instrução do começo.
 */
export function FirstCourt({
    lineup,
    ready,
    busy,
    pack,
    scale,
    onOpen,
    onPlay,
}: {
    /** Os titulares de agora (no 1º acesso, nenhum). */
    lineup: readonly PokemonInstance[];
    /** O time já tem os 5 titulares. */
    ready: boolean;
    /** A abertura (pacote ou Pick) está por cima. */
    busy: boolean;
    /** A arte do pacote no chão; null = nada guardado (o botão leva pra Loja). */
    pack: string | null;
    scale: number;
    onOpen: () => void;
    onPlay: () => void;
}) {
    const { t } = useT();
    const reduce = reduceMotionOn();
    const [stage, setStage] = useState<FirstStage>(() => (ready ? 'ready' : 'idle'));
    const [from, setFrom] = useState<CSSProperties>({});
    // o Início redesenha todo segundo (o relógio dos pacotes): o tempo do pulo não pode recomeçar a cada vez
    const openNow = useRef(onOpen);
    openNow.current = onOpen;
    // a volta da abertura: o time completo e nada por cima
    useEffect(() => {
        setStage((s) => firstNext(s, ready, busy, reduce));
    }, [ready, busy, reduce]);
    useEffect(() => {
        if (stage === 'lift') {
            playSfx('whoosh');
            const id = window.setTimeout(() => {
                openNow.current();
                setStage('idle');
            }, LIFT_MS);
            return () => clearTimeout(id);
        }
        if (stage === 'fill') {
            const stop = coinLadder(SPOTS.length, STEP_MS);
            const id = window.setTimeout(() => setStage('ready'), FILL_MS);
            return () => {
                stop();
                clearTimeout(id);
            };
        }
    }, [stage]);
    const open = () => {
        if (stage !== 'idle' || busy) return;
        if (!pack || reduce) {
            onOpen();
            return;
        }
        // o pacote sai de onde está no piso
        const r = document.querySelector('.ut-floorpack-art')?.getBoundingClientRect();
        if (r)
            setFrom({
                '--x': `${r.left + r.width / 2}px`,
                '--y': `${r.top + r.height / 2}px`,
                '--w': `${r.width}px`,
            } as CSSProperties);
        setStage('lift');
    };
    const full = stage === 'fill' || stage === 'ready';
    const on = full ? STARTERS : lineup.length;
    return (
        <div className={`ut-home ut-first st-${stage}`}>
            <UtCourt led={t('ultimate.home.onTeam', { n: on, max: STARTERS }).toUpperCase()} scale={scale}>
                {SPOTS.map((s, i) => (
                    <i
                        // biome-ignore lint/suspicious/noArrayIndexKey: vagas fixas
                        key={i}
                        className={`ut-spot${i < lineup.length || full ? ' is-on' : ''}`}
                        style={{ left: `${s.x}%`, top: `${s.y}%`, '--i': i } as CSSProperties}
                        aria-hidden
                    />
                ))}
                {lineup.slice(0, SPOTS.length).map((c, i) => (
                    <span
                        key={c.uid}
                        className={`ut-spot-mon${stage === 'fill' ? ' is-landing' : ''}`}
                        style={{ left: `${SPOTS[i].x}%`, top: `${SPOTS[i].y}%`, '--i': i } as CSSProperties}
                    >
                        <FieldSprite
                            id={c.speciesId}
                            shiny={!!c.shiny}
                            anim={stage === 'fill' ? 'Hop' : 'Idle'}
                            dir={0}
                            scale={scale}
                        />
                        <i className="ut-dust" aria-hidden />
                    </span>
                ))}
                {!full && pack && (
                    <button
                        type="button"
                        className="ut-floorpack"
                        onClick={open}
                        aria-label={t('ultimate.home.openAria')}
                        tabIndex={-1}
                    >
                        <i className="ut-floorpack-beam" aria-hidden />
                        <span className="ut-floorpack-art">
                            <PackImg art={pack} />
                            <i className="mfx-shine" aria-hidden />
                        </span>
                        <i className="ut-floorpack-shadow" aria-hidden />
                        <span className="ut-floorpack-sparks" aria-hidden>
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
                            main={{
                                id: 'quick',
                                title: '',
                                icon: 'play',
                                verb: t('ultimate.play.go'),
                                sub: t('ultimate.home.modes'),
                                go: onPlay,
                            }}
                            sheet={[]}
                            onPick={() => undefined}
                        />
                    </div>
                ) : stage === 'fill' ? (
                    <div className="ut-first-wait" />
                ) : (
                    <div className="es-go">
                        <button
                            type="button"
                            className="btn cb cb-green es-play ut-first-open"
                            onClick={open}
                            disabled={stage !== 'idle' || busy}
                        >
                            <i className="cb-shine" aria-hidden />
                            <b className="es-play-verb">
                                {pack ? t('ultimate.home.open') : t('ultimate.play.toPacks')}
                            </b>
                        </button>
                    </div>
                )}
            </div>
            {/* os balões do modo só com o time na quadra (o do pacote saiu: o pacote tremendo já diz) */}
            <Coach id="ut" when={stage === 'ready'} targets={['#ut-tab-goals', '#ut-tab-shop']} />
            {stage === 'lift' &&
                createPortal(
                    <div className="ut-lift" style={from} aria-hidden>
                        <span className="ut-lift-pack">{pack && <PackImg art={pack} />}</span>
                        <i className="ut-lift-flash" />
                    </div>,
                    document.body,
                )}
        </div>
    );
}
