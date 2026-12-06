import type { MatchEvent, MatchSnapshot, Phase } from '../engine/state';
import type { PlaybackSpeed } from '../store/game-store';

/**
 * Contagem final (protótipo, ADR 0005; o Miguel aprova o GIF antes de ligar): 5, 4, 3, 2, 1 nos últimos 5 segundos de
 * jogo do 2º tempo, só em jogo apertado (0 ou 1 gol de diferença). Só tela e som: o motor não muda. Cada número é 1 s
 * do relógio do motor (`time` só anda na fase `play`), então a bola fora congela a contagem, como no basquete. Não há
 * prorrogação (empate vai direto pros pênaltis), então só o fim do 2º tempo conta.
 *
 * Bandeira: desligada em produção. No dev e nas prévias (`__SMOKE__`), `?contagem5=1` (ou `?demo=contagem5`) liga na
 * aba até fechar e `?contagem5=0` desliga. `?finalslow=1` liga a variante B: em 2x, 4x, 8x ou Lances a partida desce
 * pra 1x nos últimos 5 s e volta no apito.
 */
export const COUNT_S = 5;

function flag(smoke: boolean, search: string, stored: string | null, name: string): boolean {
    if (!smoke) return false;
    const q = new URLSearchParams(search);
    if (name === 'contagem5' && q.get('demo') === 'contagem5') return true;
    const v = q.get(name);
    if (v === '1') return true;
    if (v === '0') return false;
    return stored === '1';
}

export const contagemOn = (smoke: boolean, search: string, stored: string | null) =>
    flag(smoke, search, stored, 'contagem5');
export const finalSlowOn = (smoke: boolean, search: string, stored: string | null) =>
    flag(smoke, search, stored, 'finalslow');

/** Lê e guarda a bandeira na aba (sessionStorage; aba anônima sem storage: vale só a URL). */
function sessionFlag(name: string, read: typeof contagemOn): boolean {
    const key = `soccermon-lab-${name}`;
    let stored: string | null = null;
    try {
        stored = sessionStorage.getItem(key);
    } catch {
        // nada
    }
    const on = read(__SMOKE__, window.location.search, stored);
    try {
        sessionStorage.setItem(key, on ? '1' : '0');
    } catch {
        // nada
    }
    return on;
}
export const contagemLive = () => sessionFlag('contagem5', contagemOn);
export const finalSlowLive = () => sessionFlag('finalslow', finalSlowOn);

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
 * O número da contagem no instante (5..1), ou null. Variante A (padrão): só em 1x e 2x (em 4x/8x os 5 s passam em
 * ~1 s e viram ruído). Variante B (`slow`): a tela desce pra 1x, então vale em qualquer velocidade. Some no gol (a
 * comemoração é do gol) e no duelo da bicuda; com a bola fora, fica parado no número.
 */
export function countdownAt(
    left: number,
    v: { half: number; phase: Phase; score: readonly [number, number]; speed: PlaybackSpeed; slow?: boolean },
): number | null {
    if (v.half !== 2 || left <= 0 || left > COUNT_S || !tight(v.score)) return null;
    if (v.phase === 'goal' || v.phase === 'showdown' || v.phase === 'fulltime' || v.phase === 'halftime') return null;
    if (!v.slow && v.speed !== 1 && v.speed !== 2) return null;
    return Math.ceil(left);
}

/**
 * Variante B: a partida fica em 1x do 6º segundo final até o apito, com o jogo apertado. O segundo a mais é a folga pra
 * desacelerar antes do 5: em 8x, um quadro da tela anda ~0,13 s de jogo e o 5 passava quase sem aparecer.
 */
export function slowNow(left: number, half: number, score: readonly [number, number]): boolean {
    return half === 2 && left > 0 && left <= COUNT_S + 1 && tight(score);
}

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
