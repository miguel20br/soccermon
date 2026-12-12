import { useCallback, useEffect, useRef, useState } from 'react';
import {
    type AttrKey,
    computeAttributes,
    eligiblePositions,
    type Position,
    positionRating,
} from '../../engine/attributes';
import { species } from '../../engine/data';
import { DEFAULT_LEVEL, type PokemonInstance, slotRating, viewInstance } from '../../engine/instance';
import { playCry, playSfx } from '../../game/audio';
import { EventBus } from '../../game/EventBus';
import type { MatchEvolution } from '../../game/scenes/MatchScene';
import { rich, useT } from '../../i18n/react';
import { useGame } from '../../store/game-store';
import { cardSprite } from './PokeCard';

/**
 * Evolução em tela cheia, como nos jogos: "O quê? X está evoluindo!", silhueta branca alternando entre a forma
 * antiga e a nova (devagar no começo, acelerando), clarão e a forma nova com os atributos que subiram.
 * A partida fica parada até aqui terminar ('match:evolution-done'). Um toque pula para o fim / fecha.
 */
type Phase = 'intro' | 'morph' | 'flash' | 'done';

const INTRO_MS = 1400;
/** Intervalos da alternância antiga/nova (ms): ~5 s, acelerando. */
const MORPH = [520, 470, 420, 380, 340, 300, 260, 230, 200, 175, 150, 130, 115, 100, 90, 80, 70, 65, 60, 60, 60, 60];
const FLASH_MS = 450;
const DONE_MS = 3600;

/** Atributos mostrados depois da evolução (a sigla vem do dicionário: common.attrShort). */
const STATS: AttrKey[] = ['pace', 'shooting', 'passing', 'dribble', 'tackling', 'strength'];

// uma tela de evolução por vez: os timers da animação ficam aqui
let timers: number[] = [];
const clear = () => {
    for (const t of timers) clearTimeout(t);
    timers = [];
};
const later = (ms: number, fn: () => void) => {
    timers.push(window.setTimeout(fn, ms));
};

/** `from`: a forma de antes, de quem a carta evoluída herda o máximo de cada atributo (regra B, 09/11/2026). */
function cardOf(id: number, from?: number) {
    const a = computeAttributes(species(id), DEFAULT_LEVEL);
    if (from) {
        const pre = computeAttributes(species(from), DEFAULT_LEVEL);
        for (const k of Object.keys(a) as AttrKey[]) a[k] = Math.max(a[k], pre[k]);
    }
    return { attrs: a, overall: positionRating(a, eligiblePositions(a, id)[0]) };
}

/** A carta de verdade na vaga em que evoluiu (nível, edição, bônus): o mesmo número da carta do pós-jogo. */
const real = (inst: PokemonInstance, role: Position) => ({
    attrs: viewInstance(inst).attributes,
    overall: slotRating(inst, role),
});

/** Antes e depois da tela; sem a carta (partida sem os times), a espécie no nível padrão. */
export function evoNumbers(e: MatchEvolution) {
    if (e.before && e.after && e.role) return { before: real(e.before, e.role), after: real(e.after, e.role) };
    return { before: cardOf(e.from), after: cardOf(e.into, e.from) };
}

export function EvolutionOverlay() {
    const [evo, setEvo] = useState<MatchEvolution | null>(null);
    const { t, d } = useT();
    const boxRef = useRef<HTMLDivElement>(null);
    const [phase, setPhase] = useState<Phase>('intro');
    const [showNew, setShowNew] = useState(false);
    const finish = useCallback(() => {
        clear();
        setEvo(null);
        EventBus.emit('match:evolution-done');
    }, []);

    const reveal = useCallback(
        (e: MatchEvolution) => {
            clear();
            setPhase('flash');
            setShowNew(true);
            playSfx('goal');
            later(FLASH_MS, () => {
                setPhase('done');
                playCry(e.into, useGame.getState().settings.cries, 1.1);
                later(DONE_MS, finish);
            });
        },
        [finish],
    );

    useEffect(() => {
        const onEvolution = (e: MatchEvolution) => {
            clear();
            setEvo(e);
            setPhase('intro');
            setShowNew(false);
            playSfx('status');
            playCry(e.from, useGame.getState().settings.cries, 0.9);
            later(INTRO_MS, () => setPhase('morph'));
            let at = INTRO_MS;
            MORPH.forEach((dt, i) => {
                at += dt;
                later(at, () => setShowNew(i % 2 === 0));
            });
            later(at + 120, () => reveal(e));
        };
        EventBus.on('match:evolution', onEvolution);
        return () => {
            EventBus.off('match:evolution', onEvolution);
            clear();
        };
    }, [reveal]);

    // biome-ignore lint/correctness/useExhaustiveDependencies: foca quando uma evolução nova aparece
    useEffect(() => {
        if (evo) boxRef.current?.focus();
    }, [evo?.from, evo?.into]);

    if (!evo) return null;
    const { before, after } = evoNumbers(evo);
    const tap = () => (phase === 'done' ? finish() : phase !== 'flash' ? reveal(evo) : undefined);
    const silhouette = phase === 'morph' || phase === 'flash';

    return (
        <div
            ref={boxRef}
            className={`evo-overlay evo-phase-${phase}`}
            // sai com fade de 300 ms enquanto a quadra volta (exit-motion.ts, evo.css)
            data-exit
            onClick={tap}
            onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') {
                    e.preventDefault();
                    tap();
                }
            }}
            role="dialog"
            aria-label={t('team.evolution.aria')}
            tabIndex={-1}
        >
            <div className="evo-rays" aria-hidden />
            <div className="evo-stage">
                <img
                    className={`pixel evo-mon${silhouette ? ' white' : ''}${showNew ? ' hidden' : ''}`}
                    src={cardSprite({ speciesId: evo.from, shiny: evo.shiny })}
                    alt=""
                />
                <img
                    className={`pixel evo-mon new${silhouette ? ' white' : ''}${showNew ? '' : ' hidden'}`}
                    src={cardSprite({ speciesId: evo.into, shiny: evo.shiny })}
                    alt=""
                />
            </div>
            {phase === 'done' && (
                <div className="evo-stats">
                    <div className="evo-ovr">
                        <span>{before.overall}</span>
                        <b>→ {after.overall}</b>
                    </div>
                    {STATS.map((k) => {
                        const delta = Math.round(after.attrs[k] - before.attrs[k]);
                        return (
                            <div key={k} className="evo-stat">
                                <span>{d.common.attrShort[k]}</span>
                                <b>{Math.round(after.attrs[k])}</b>
                                {delta !== 0 && (
                                    <em className={delta > 0 ? 'up' : 'down'}>
                                        {delta > 0 ? `▲ +${delta}` : `▼ ${delta}`}
                                    </em>
                                )}
                            </div>
                        );
                    })}
                </div>
            )}
            {/* as falas trocam com passagem (k-swap): "O quê?" sai e "Parabéns!" entra com fade */}
            <div className="evo-text">
                <span key={phase === 'done' ? 'said' : 'saying'} className="k-swap">
                    {phase === 'done'
                        ? rich(t('team.evolution.evolved'), {
                              name: <b>{evo.name}</b>,
                              into: <b>{species(evo.into).name}</b>,
                          })
                        : rich(t('team.evolution.evolving'), { name: <b>{evo.name}</b> })}
                </span>
                <small key={phase === 'done' ? 'done' : 'run'} className="k-swap">
                    {phase === 'done' ? t('team.evolution.tapContinue') : t('team.evolution.tapSkip')}
                </small>
            </div>
            <div className="evo-flash" aria-hidden />
        </div>
    );
}
