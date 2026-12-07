import type { MatchEvent, MatchSnapshot, Phase } from '../engine/state';
import type { PlaybackSpeed } from '../store/game-store';

/**
 * Contagem final: nos últimos 5 segundos de jogo do 2º tempo, só em jogo apertado (0 ou 1 gol de diferença), as bordas
 * da tela piscam em vermelho a cada segundo (sem número na tela desde 07/12). Só tela e som: o motor não muda. Cada
 * segundo é 1 s do relógio do motor (`time` só anda na fase `play`),
 * então a bola fora congela a contagem, como no basquete. Não há prorrogação (empate vai direto pros pênaltis), então só
 * o fim do 2º tempo conta. Em 2x, 4x, 8x ou Lances a partida desce pra 1x um segundo antes do 5 e volta no apito; se o
 * jogador tocar numa velocidade nesse meio tempo, vale a dele até o fim (`finalSpeed`).
 */
export const COUNT_S = 5;

/** Segundos de jogo que faltam pro apito do 2º tempo em cada snapshot (só a fase `play` anda, como no motor). */
export interface FinalClock {
    snaps: readonly MatchSnapshot[];
    left: Float64Array;
    /** Tick do apito do 2º tempo. */
    end: number;
    tickRate: number;
}

export function finalClock(
    snaps: readonly MatchSnapshot[],
    events: readonly MatchEvent[],
    tickRate: number,
): FinalClock | null {
    const end = events.find((e) => e.type === 'fulltime')?.tick;
    if (end === undefined || snaps.length === 0) return null;
    const left = new Float64Array(snaps.length);
    // de trás pra frente: o trecho (snap i, snap i+1] é de jogo se o snap i está em `play`
    let acc = 0;
    for (let i = snaps.length - 1; i >= 0; i--) {
        const next = snaps[i + 1];
        if (next && next.tick <= end && snaps[i].phase === 'play') acc += next.tick - snaps[i].tick;
        left[i] = snaps[i].tick > end ? 0 : acc / tickRate;
    }
    return { snaps, left, end, tickRate };
}

/** Segundos de jogo que faltam no `tick` (fracionário, o da tela); 0 depois do apito. */
export function leftAt(fc: FinalClock, tick: number): number {
    const s = fc.snaps;
    if (tick >= fc.end) return 0;
    let lo = 0;
    let hi = s.length - 1;
    if (tick <= s[0].tick) return fc.left[0];
    while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (s[mid].tick <= tick) lo = mid;
        else hi = mid;
    }
    const run = s[lo].phase === 'play' ? (tick - s[lo].tick) / fc.tickRate : 0;
    return Math.max(0, fc.left[lo] - run);
}

/** Jogo apertado: 0 ou 1 gol de diferença. */
export const tight = (score: readonly [number, number]) => Math.abs(score[0] - score[1]) <= 1;

/**
 * O número da contagem no instante (5..1), ou null. Some no gol (a comemoração é do gol) e no duelo da bicuda; com a
 * bola fora, fica parado no número.
 */
export function countdownAt(
    left: number,
    v: { half: number; phase: Phase; score: readonly [number, number] },
): number | null {
    if (v.half !== 2 || left <= 0 || left > COUNT_S || !tight(v.score)) return null;
    if (v.phase === 'goal' || v.phase === 'showdown' || v.phase === 'fulltime' || v.phase === 'halftime') return null;
    return Math.ceil(left);
}

/**
 * A partida fica em 1x do 6º segundo final até o apito, com o jogo apertado. O segundo a mais é a folga pra desacelerar
 * antes do 5: em 8x, um quadro da tela anda ~0,13 s de jogo e o 5 passava quase sem aparecer. `held`: a janela já estava
 * em 1x; um gol que abre 2 de vantagem nela não acelera de novo antes do apito.
 */
export function slowNow(left: number, half: number, score: readonly [number, number], held = false): boolean {
    return half === 2 && left > 0 && left <= COUNT_S + 1 && (held || tight(score));
}

/**
 * A velocidade da tela: 1x na janela da contagem (`slowNow`), a escolhida fora dela. Se o jogador tocou numa velocidade
 * durante a janela (`touched`), vale a dele: nada automático contra a escolha do jogador.
 */
export const finalSpeed = (slow: boolean, chosen: PlaybackSpeed, touched: boolean): PlaybackSpeed =>
    slow && !touched ? 1 : chosen;

/** Gols "no apagar das luzes": nos últimos 5 s do 2º tempo, com o jogo apertado antes do gol. */
export function buzzerGoals(fc: FinalClock, events: readonly MatchEvent[]): number[] {
    const out: number[] = [];
    for (const e of events) {
        if (e.type !== 'goal' || e.half !== 2) continue;
        const before: [number, number] = [e.score[0] - (e.team === 0 ? 1 : 0), e.score[1] - (e.team === 1 ? 1 : 0)];
        if (tight(before) && leftAt(fc, e.tick) <= COUNT_S) out.push(e.tick);
    }
    return out;
}
