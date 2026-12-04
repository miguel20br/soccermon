import { FUTSAL_5 } from '../engine/config';
import type { MatchResult } from '../engine/runners/batch-runner';
import type { MatchEvent, Phase } from '../engine/state';
import { EventBus } from '../game/EventBus';
import { goalMoment, type Moment } from './moments';

/** Quanto o botão de replay do gol fica na tela (ms). */
export const REPLAY_OFFER_MS = 3000;
/** Gol mais velho que isso quando a comemoração acaba não ganha botão (Pular pro fim, tela parada no meio). */
const FRESH = 12 * FUTSAL_5.tickRate;
/**
 * A comemoração na tela (GOOOOL!, a faixa do gol de 2,6 s) anda no relógio de verdade, e a quadra acelera a bola parada:
 * o botão espera também esse tempo desde o gol (ms).
 */
const CELEB_MS = 2800;

/**
 * Replay do gol na partida (04/12; GoalReplay.tsx). Segue a partida da tela (`goal` em cada evento, `tick` em cada
 * tick) e, quando a comemoração de um gol acaba (a bola volta a rolar depois da saída), oferece o lance dele por 3 s.
 * O lance é o mesmo dos Melhores momentos (`goalMoment`): o replay toca os snapshots da partida, nada do motor muda.
 * Abrir para a quadra (`match:rate` 0) e fechar solta do mesmo tick; enquanto `watching`, a tela da partida ignora os
 * ticks e os eventos que a cena do replay manda no EventBus.
 */
export class GoalReplayOffer {
    watching = false;
    private pending: { tick: number; at: number } | null = null;
    private offer: { clip: Moment; at: number } | null = null;

    goal(e: MatchEvent, now: number) {
        if (!this.watching && e.type === 'goal') this.pending = { tick: e.tick, at: now };
    }

    /** Tick da partida na tela; `now` em ms (performance.now). */
    tick(result: MatchResult, clock: { tick: number; phase: Phase }, now: number) {
        const g = this.pending;
        // a comemoração (fase 'goal') e a volta pro meio (saída de bola) acabam antes: o botão vem com a bola rolando
        if (this.watching || !g || clock.phase === 'goal' || clock.phase === 'kickoff' || now - g.at < CELEB_MS) return;
        this.pending = null;
        if (clock.tick - g.tick > FRESH) return;
        const clip = goalMoment(result, result.events.filter((e) => e.type === 'goal' && e.tick < g.tick).length);
        if (clip) this.offer = { clip, at: now };
    }

    /** O lance do botão enquanto ele está na tela (some `REPLAY_OFFER_MS` depois de aparecer). */
    shown(now: number): Moment | null {
        return this.offer && now - this.offer.at < REPLAY_OFFER_MS ? this.offer.clip : null;
    }

    /** Tocou no botão: a quadra para e devolve o lance pra tocar. */
    open(now: number): Moment | null {
        const clip = this.shown(now);
        this.offer = null;
        if (!clip) return null;
        this.watching = true;
        EventBus.emit('match:rate', 0);
        return clip;
    }

    /** Fim do replay: a partida segue de onde parou. */
    close() {
        if (!this.watching) return;
        this.watching = false;
        EventBus.emit('match:rate', 1);
    }
}

/**
 * O replay na quadra, como na TV (GoalReplay.tsx): `in` = a faixa do clube que marcou entra e cobre a quadra enquanto a
 * cena do replay carrega embaixo; `play` = a faixa sai e o lance toca no lugar da quadra; `leave` = a faixa cobre de
 * novo; `back` = a partida volta (`close`) e a faixa sai de cima dela. Reduzir movimento: sem faixa, corte seco
 * (começa em `play` e o pulo acaba na hora).
 */
export type TvPhase = 'in' | 'play' | 'leave' | 'back';
export interface TvState {
    phase: TvPhase;
    /** A faixa terminou de cobrir a quadra. */
    covered: boolean;
    /** A cena do replay está pronta (current-scene-ready). */
    ready: boolean;
    reduce: boolean;
}
/** `covered`/`uncovered` = a faixa acabou de entrar/sair; `skip` = toque em qualquer lugar ou o fim do lance. */
export type TvAction = 'covered' | 'uncovered' | 'ready' | 'skip';

export const tvStart = (reduce: boolean): TvState =>
    reduce
        ? { phase: 'play', covered: true, ready: true, reduce }
        : { phase: 'in', covered: false, ready: false, reduce };

/** Próximo passo; null = acabou (a partida ao vivo, sem nada por cima). A partida solta ao chegar em `back` ou null. */
export function tvStep(s: TvState, a: TvAction): TvState | null {
    switch (s.phase) {
        case 'in':
            if (a === 'skip') return s.covered ? { ...s, phase: 'back' } : { ...s, phase: 'leave' };
            if (a === 'covered' || a === 'ready') {
                const next = { ...s, [a]: true };
                return next.covered && next.ready ? { ...next, phase: 'play' } : next;
            }
            return s;
        case 'play':
            if (a !== 'skip') return s;
            return s.reduce ? null : { ...s, phase: 'leave' };
        case 'leave':
            return a === 'covered' ? { ...s, phase: 'back' } : s;
        case 'back':
            return a === 'uncovered' ? null : s;
    }
}
