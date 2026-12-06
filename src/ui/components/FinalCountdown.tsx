import { type CSSProperties, useEffect, useMemo, useRef, useState } from 'react';
import type { MatchEvent, Phase } from '../../engine/state';
import { playSfx } from '../../game/audio';
import { useT } from '../../i18n/react';
import type { PlaybackSpeed } from '../../store/game-store';
import { buzzerGoals, countdownAt, type FinalClock, leftAt } from '../contagem-final';
import './final-countdown.css';

/** Quanto a faixa do gol no apagar das luzes vale (ticks de jogo; a animação dela fecha antes). */
const GOAL_TICKS = 80;

export interface FinalCountdownProps {
    fc: FinalClock;
    events: readonly MatchEvent[];
    tick: number;
    half: number;
    phase: Phase;
    score: [number, number];
    /** A velocidade da tela agora (1x na contagem, a não ser que o jogador tenha escolhido outra). */
    speed: PlaybackSpeed;
}

function useFinal(p: FinalCountdownProps) {
    const left = leftAt(p.fc, p.tick);
    const goals = useMemo(() => buzzerGoals(p.fc, p.events), [p.fc, p.events]);
    const goal = goals.find((g) => g <= p.tick && p.tick < g + GOAL_TICKS);
    // o gol no apagar das luzes é a hora da faixa: o número estoura já no lance (a fase `goal` chega um tique depois)
    const n = goal === undefined ? countdownAt(left, p) : null;
    // o pulso dura 1 s de jogo (em 2x, meio segundo)
    const beat = { '--fc5-beat': `${1000 / (typeof p.speed === 'number' ? p.speed : 1)}ms` } as CSSProperties;
    return { left, goal, n, beat };
}

/**
 * Contagem final (src/ui/contagem-final.ts), o número: pendurado embaixo do relógio
 * do placar (por cima das barras, fora da quadra), pulsando a cada segundo, com a batida de coração (mais grave e mais
 * alta a cada número) e a buzina no 0. Saiu (apito, gol): a placa estoura em vez de sumir.
 */
export function FinalCountdownNumber(p: FinalCountdownProps) {
    const { left, n, beat } = useFinal(p);
    const [prev, setPrev] = useState<number | null>(null);
    const [out, setOut] = useState<number | null>(null);
    if (n !== prev) {
        setPrev(n);
        setOut(n === null ? prev : null);
    }
    const heard = useRef<number | null>(null);
    useEffect(() => {
        const was = heard.current;
        heard.current = n;
        if (n !== null && n !== was) playSfx('beat', 1 + (n - 1) * 0.09, undefined, 0.6 + (5 - n) * 0.15);
        else if (n === null && was !== null && left <= 0) playSfx('buzzer');
    }, [n, left]);
    // a placa fica a contagem inteira (entra uma vez, estoura no fim); só o número de dentro troca, com o soco do pulso
    const shown = n ?? out;
    return (
        <span className="fc5-num" aria-hidden="true" style={beat}>
            {shown !== null && (
                <b
                    className={`fc5-n${n === null ? ' out' : ''}`}
                    data-n={shown}
                    onAnimationEnd={(e) => {
                        if (e.animationName === 'fc5-pop') setOut(null);
                    }}
                >
                    <i key={shown} className="fc5-d">
                        {shown}
                    </i>
                </b>
            )}
        </span>
    );
}

/** A parte da quadra: a vinheta vermelha nas bordas no pulso do número e a faixa do gol "No apagar das luzes!". */
export function FinalCountdownCourt(p: FinalCountdownProps) {
    const { t } = useT();
    const { goal, n, beat } = useFinal(p);
    const [goalDone, setGoalDone] = useState<number | null>(null);
    return (
        <div className="fc5" aria-hidden="true" style={beat}>
            <div className={`fc5-vig${n !== null ? ' on' : ''}`}>{n !== null && <i key={n} />}</div>
            {goal !== undefined && goal !== goalDone && (
                <p key={goal} className="fc5-goal" onAnimationEnd={() => setGoalDone(goal)}>
                    {t('match.buzzerGoal')}
                </p>
            )}
        </div>
    );
}
