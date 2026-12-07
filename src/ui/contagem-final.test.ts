import { describe, expect, it } from 'vitest';
import type { MatchEvent, MatchSnapshot, Phase } from '../engine/state';
import { buzzerGoals, countdownAt, finalClock, finalSpeed, leftAt, slowNow } from './contagem-final';

const TR = 20;
/** 2º tempo de mentira: um snapshot a cada 2 ticks até `end`, com a fase de cada trecho. */
function half2(end: number, phaseAt: (tick: number) => Phase = () => 'play') {
    const snaps = [] as MatchSnapshot[];
    for (let tick = 0; tick <= end + 4; tick += 2)
        snaps.push({ tick, half: 2, minute: 39, phase: tick >= end ? 'fulltime' : phaseAt(tick) } as MatchSnapshot);
    const events = [{ type: 'fulltime', tick: end, half: 2, minute: 40, score: [1, 1] }] as MatchEvent[];
    return { snaps, events };
}
const view = { half: 2, phase: 'play' as Phase, score: [1, 1] as [number, number] };

describe('contagem final', () => {
    it('conta 5..1 nos últimos 5 s de jogo, um número por segundo, e some no apito', () => {
        const { snaps, events } = half2(400);
        const fc = finalClock(snaps, events, TR)!;
        const at = (tick: number) => countdownAt(leftAt(fc, tick), view);
        expect(at(290)).toBeNull(); // 5,5 s
        expect(at(300)).toBe(5);
        expect(at(321)).toBe(4);
        expect(at(399)).toBe(1);
        expect(at(400)).toBeNull();
    });

    it('bola fora: o relógio para e a contagem congela no número', () => {
        // parado de 340 a 380 (lateral): os 2 s a mais não contam
        const { snaps, events } = half2(420, (t) => (t >= 340 && t < 380 ? 'restart' : 'play'));
        const fc = finalClock(snaps, events, TR)!;
        expect(leftAt(fc, 340)).toBeCloseTo(2, 5);
        expect(leftAt(fc, 370)).toBeCloseTo(2, 5);
        expect(countdownAt(leftAt(fc, 345), { ...view, phase: 'restart' })).toBe(2);
        expect(countdownAt(leftAt(fc, 375), { ...view, phase: 'restart' })).toBe(2);
        expect(countdownAt(leftAt(fc, 320), view)).toBe(3);
    });

    it('só em jogo apertado (0 ou 1 gol) e só no 2º tempo', () => {
        expect(countdownAt(3, { ...view, score: [2, 1] })).toBe(3);
        expect(countdownAt(3, { ...view, score: [3, 1] })).toBeNull();
        expect(countdownAt(3, { ...view, half: 1 })).toBeNull();
        expect(countdownAt(3, { ...view, phase: 'goal' })).toBeNull();
    });

    it('desce pra 1x um segundo antes do 5, só em jogo apertado, e volta no apito', () => {
        expect(slowNow(6.5, 2, [1, 1])).toBe(false);
        expect(slowNow(6, 2, [1, 1])).toBe(true);
        expect(slowNow(3, 2, [1, 1])).toBe(true);
        expect(slowNow(0, 2, [1, 1])).toBe(false);
        expect(slowNow(3, 2, [3, 1])).toBe(false);
        expect(slowNow(3, 1, [1, 1])).toBe(false);
        // gol que decide dentro da janela (3x2 vira 4x2): segue em 1x até o apito
        expect(slowNow(2, 2, [4, 2], true)).toBe(true);
        expect(slowNow(0, 2, [4, 2], true)).toBe(false);
        expect(finalSpeed(false, 8, false)).toBe(8);
        expect(finalSpeed(true, 8, false)).toBe(1);
        expect(finalSpeed(true, 'highlights', false)).toBe(1);
    });

    it('o jogador tocou numa velocidade na contagem: vale a dele até o fim', () => {
        // a tela da partida: `touched` liga no toque dentro da janela e zera quando ela fecha
        let chosen: 1 | 2 | 4 | 8 = 8;
        let touched = false;
        const frame = (slow: boolean) => {
            if (!slow) touched = false;
            return finalSpeed(slow, chosen, touched);
        };
        const tap = (slow: boolean, s: typeof chosen) => {
            if (slow) touched = true;
            chosen = s;
        };
        expect(frame(false)).toBe(8);
        expect(frame(true)).toBe(1); // 6 s pro fim: desce sozinho
        tap(true, 4);
        expect(frame(true)).toBe(4); // escolheu 4x no meio da contagem
        expect(frame(true)).toBe(4); // e continua até o apito
        tap(true, 8);
        expect(frame(true)).toBe(8);
        expect(frame(false)).toBe(8); // apito
        expect(frame(true)).toBe(1); // outra partida: desce de novo
    });

    it('gol no apagar das luzes: só nos últimos 5 s e com o jogo apertado antes', () => {
        const { snaps, events } = half2(400);
        const goal = (tick: number, team: 0 | 1, score: [number, number]) =>
            ({ type: 'goal', tick, half: 2, team, score }) as unknown as MatchEvent;
        const fc = finalClock(snaps, events, TR)!;
        const ev = [goal(200, 0, [1, 0]), goal(360, 1, [1, 1]), goal(390, 0, [4, 1]), ...events];
        // 200: faltavam 10 s; 390: 3 x 1 antes, não era apertado
        expect(buzzerGoals(fc, ev)).toEqual([360]);
    });
});
