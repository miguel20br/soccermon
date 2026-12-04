import { FUTSAL_5 } from '../engine/config';
import type { MatchResult } from '../engine/runners/batch-runner';
import type { MatchEvent, Phase } from '../engine/state';
import { EventBus } from '../game/EventBus';
import { goalMoment, type Moment } from './moments';

/** Quanto o botão de replay do gol fica na tela (ms). */
export const REPLAY_OFFER_MS = 3000;
/** Gol mais velho que isso quando a comemoração acaba não ganha botão (Pular pro fim, tela parada no meio). */
const FRESH = 8 * FUTSAL_5.tickRate;

/**
 * Replay do gol na partida (04/12; GoalReplay.tsx). Segue a partida da tela (`goal` em cada evento, `tick` em cada
 * tick) e, quando a comemoração de um gol acaba (a fase sai de 'goal'), oferece o lance dele por 3 s. O lance é o
 * mesmo dos Melhores momentos (`goalMoment`): o replay toca os snapshots da partida, nada do motor muda. Abrir para a
 * quadra (`match:rate` 0) e fechar solta do mesmo tick; enquanto `watching`, a tela da partida ignora os ticks e os
 * eventos que a cena do replay manda no EventBus.
 */
export class GoalReplayOffer {
    watching = false;
    private pending: number | null = null;
    private offer: { clip: Moment; at: number } | null = null;

    goal(e: MatchEvent) {
        if (!this.watching && e.type === 'goal') this.pending = e.tick;
    }

    /** Tick da partida na tela; `now` em ms (performance.now). */
    tick(result: MatchResult, clock: { tick: number; phase: Phase }, now: number) {
        const at = this.pending;
        if (this.watching || at === null || clock.phase === 'goal') return;
        this.pending = null;
        if (clock.tick - at > FRESH) return;
        const clip = goalMoment(result, result.events.filter((e) => e.type === 'goal' && e.tick < at).length);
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
