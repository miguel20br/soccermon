import { describe, expect, it } from 'vitest';
import type { MatchEvent, MatchSnapshot, Phase } from '../engine/state';
import { buzzerGoals, contagemOn, countdownAt, finalClock, finalSlowOn, leftAt, slowNow } from './contagem-final';

const TR = 20;
/** 2º tempo de mentira: um snapshot a cada 2 ticks até `end`, com a fase de cada trecho. */
function half2(end: number, phaseAt: (tick: number) => Phase = () => 'play') {
    const snaps = [] as MatchSnapshot[];
    for (let tick = 0; tick <= end + 4; tick += 2)
        snaps.push({ tick, half: 2, minute: 39, phase: tick >= end ? 'fulltime' : phaseAt(tick) } as MatchSnapshot);
    const events = [{ type: 'fulltime', tick: end, half: 2, minute: 40, score: [1, 1] }] as MatchEvent[];
    return { snaps, events };
}
const view = { half: 2, phase: 'play' as Phase, score: [1, 1] as [number, number], speed: 1 as const };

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

    it('variante A: só em 1x e 2x; a B (desce pra 1x) mostra em qualquer velocidade', () => {
        expect(countdownAt(3, { ...view, speed: 2 })).toBe(3);
        expect(countdownAt(3, { ...view, speed: 4 })).toBeNull();
        expect(countdownAt(3, { ...view, speed: 8 })).toBeNull();
        expect(countdownAt(3, { ...view, speed: 'highlights' })).toBeNull();
        expect(countdownAt(3, { ...view, speed: 8, slow: true })).toBe(3);
        expect(slowNow(3, 2, [1, 1])).toBe(true);
        expect(slowNow(6, 2, [1, 1])).toBe(true);
        expect(slowNow(6.5, 2, [1, 1])).toBe(false);
        expect(slowNow(3, 2, [3, 1])).toBe(false);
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

    it('bandeira: só no dev e nas prévias, pela URL ou pelo demo', () => {
        expect(contagemOn(false, '?contagem5=1', '1')).toBe(false);
        expect(contagemOn(true, '?contagem5=1', null)).toBe(true);
        expect(contagemOn(true, '?demo=contagem5', null)).toBe(true);
        expect(contagemOn(true, '', '1')).toBe(true);
        expect(contagemOn(true, '?contagem5=0', '1')).toBe(false);
        expect(finalSlowOn(true, '?finalslow=1', null)).toBe(true);
        expect(finalSlowOn(true, '?demo=contagem5', null)).toBe(false);
    });
});
