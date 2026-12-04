import { describe, expect, it } from 'vitest';
import type { MatchResult, PlayerSummary } from '../engine/runners/batch-runner';
import type { MatchEvent } from '../engine/state';
import {
    bullAt,
    CABO,
    cablePts,
    caboBlink,
    duoPlan,
    HI5,
    hi5Clap,
    hi5Pose,
    hi5Zoom,
    SKY,
    STAMPEDE,
    skylab,
    TAUROS,
    TAUROS_CHANCE,
    taurosRoll,
} from './duo-fx';
import { GOAL_CELEB_MS } from './walkout-plan';

const p = (idx: number, team: 0 | 1, speciesId: number) => ({ idx, team, speciesId }) as PlayerSummary;
const ev = (e: Record<string, unknown>) => ({ tick: 100, half: 1, minute: 1, ...e }) as MatchEvent;
const goal = (by: number, assist: number | null, extra: Record<string, unknown> = {}) =>
    ev({ type: 'goal', by, assist, team: 0, score: [1, 0], ownGoal: false, ...extra });
const plan = (roster: PlayerSummary[], events: MatchEvent[], seed: string | number = 's') =>
    duoPlan({ roster, events, seed } as Pick<MatchResult, 'roster' | 'events' | 'seed'>);

describe('animações de dupla: quando disparam', () => {
    it('Toca aqui: gol de dupla secreta (passe de um, gol do outro); sem assistência, contra ou sem secreta, não', () => {
        // Slowpoke + Shellder (secreta Slowbro), um Machop de enfeite
        const roster = [p(0, 0, 79), p(1, 0, 90), p(2, 0, 66), p(3, 1, 25)];
        expect(plan(roster, [goal(1, 0)]).hi5).toEqual([{ tick: 100, a: 0, b: 1 }]);
        expect(plan(roster, [goal(1, null)]).hi5).toEqual([]);
        expect(plan(roster, [goal(1, 0, { ownGoal: true })]).hi5).toEqual([]);
        expect(plan(roster, [goal(1, 2)]).hi5).toEqual([]);
        // a dupla de times diferentes não é dupla
        expect(plan([p(0, 0, 79), p(1, 1, 90)], [goal(1, 0)]).hi5).toEqual([]);
    });

    it('Cabo Link: gol do par de exclusivos de versão vira cabo (e não Toca aqui)', () => {
        const roster = [p(0, 0, 123), p(1, 0, 127)];
        const r = plan(roster, [goal(1, 0)]);
        expect(r.cabo).toEqual([{ tick: 100, a: 0, b: 1 }]);
        expect(r.hi5).toEqual([]);
        // Scyther x Pinsir em times diferentes é o Clássico de Versão (rivalidade), não o cabo
        expect(plan([p(0, 0, 123), p(1, 1, 127)], [goal(1, 0)]).cabo).toEqual([]);
    });

    it('Skylab: só no combo dos Hitmon e dos Nido', () => {
        const combo = (link: string) => ev({ type: 'combo', by: 1, partner: 0, link });
        const roster = [p(0, 0, 106), p(1, 0, 107)];
        expect(plan(roster, [combo('hitmon')]).sky).toEqual([{ tick: 100, by: 1, partner: 0 }]);
        expect(plan(roster, [combo('nido')]).sky).toHaveLength(1);
        expect(plan(roster, [combo('ash'), combo('genese')]).sky).toEqual([]);
    });

    it('Estouro dos Tauros: gol do Tauros, 1 em 5, sempre igual pra mesma partida', () => {
        const roster = [p(0, 0, TAUROS), p(1, 0, 25)];
        const at = (tick: number, by = 0, extra = {}) => plan(roster, [goal(by, null, { tick, ...extra })], 'seed-x');
        const hits = Array.from({ length: 400 }, (_, t) => at(t).tauros.length);
        const rate = hits.reduce((a, b) => a + b, 0) / hits.length;
        expect(rate).toBeGreaterThan(TAUROS_CHANCE * 0.6);
        expect(rate).toBeLessThan(TAUROS_CHANCE * 1.4);
        const yes = hits.indexOf(1);
        expect(at(yes).tauros).toEqual([{ tick: yes, by: 0 }]);
        expect(taurosRoll('seed-x', yes)).toBe(true);
        // não sai em gol de outro, gol contra nem quando o Tauros saiu (substituição)
        expect(at(yes, 1).tauros).toEqual([]);
        expect(at(yes, 0, { ownGoal: true }).tauros).toEqual([]);
        const sub = ev({ type: 'sub', outIdx: 0, inSpeciesId: 1, tick: 1 });
        expect(plan(roster, [sub, goal(0, null, { tick: yes })], 'seed-x').tauros).toEqual([]);
    });
});

describe('animações de dupla: cabem no tempo do motor', () => {
    it('Toca aqui: as mãos batem antes da metade da comemoração e a pose acaba dentro dela', () => {
        for (const d of [0.5, 4, 12, 40]) {
            const clap = hi5Clap(d);
            expect(clap).toBeLessThan(GOAL_CELEB_MS / 2 + 200);
            expect(hi5Pose(clap - 1, clap).u).toBeLessThan(1);
            expect(hi5Pose(clap, clap).u).toBe(1);
            expect(clap + HI5.hop + HI5.land).toBeLessThan(HI5.textEnd);
        }
        expect(hi5Pose(0, hi5Clap(4))).toMatchObject({ u: 0, lift: 0 });
    });

    it('Skylab: sobe antes do chute, está no alto no chute e a bola desce sem pular', () => {
        expect(skylab(SKY.from - 1, 20)).toBeNull();
        const top = skylab(0, 20)!;
        expect(top.lift).toBeGreaterThan(50);
        expect(top.ball).toBeCloseTo(top.lift);
        expect(Math.abs(skylab(-1, 20)!.ball - top.ball)).toBeLessThan(2);
        expect(skylab(SKY.fall, 20)!.lift).toBe(0);
        expect(skylab(SKY.fall + SKY.settle + 1, 20)).toBeNull();
        // o trampolim aparece antes de quem chuta subir e some no voo
        expect(skylab(SKY.from + SKY.pop, 20)!.ghost?.alpha).toBe(1);
        expect(skylab(SKY.fade + 1, 20)!.ghost).toBeNull();
    });

    it('Cabo Link: o cabo estica até o outro e cai no meio; "TROCA!" pisca dentro da comemoração', () => {
        const pts = cablePts({ x: 0, y: 0 }, { x: 100, y: 0 }, 1, 2);
        expect(pts[0]).toEqual({ x: 0, y: 0 });
        expect(pts.at(-1)).toEqual({ x: 100, y: 0 });
        expect(Math.max(...pts.map((q) => q.y))).toBeGreaterThan(10);
        expect(cablePts({ x: 0, y: 0 }, { x: 100, y: 0 }, 0.5, 2).length).toBeLessThan(pts.length);
        expect(caboBlink(CABO.blinkOn)).toBe(true);
        expect(caboBlink(CABO.blinkOn + CABO.blink)).toBe(false);
        expect(CABO.end).toBeLessThan(GOAL_CELEB_MS);
    });

    it('Estouro: os 5 atravessam a tela inteira e saem antes do fim da comemoração', () => {
        for (let n = 0; n < STAMPEDE.n; n++) {
            const seen = Array.from({ length: 260 }, (_, i) => bullAt(i * 10, n)).filter((b) => b);
            expect(seen[0]!.x).toBeLessThan(0);
            expect(seen.at(-1)!.x).toBeGreaterThan(1);
            expect(bullAt(GOAL_CELEB_MS, n)).toBeNull();
        }
    });
});

describe('Toca aqui: zoom na batida', () => {
    it('chega perto na batida, segura e volta antes do texto sumir, pra qualquer distância da dupla', () => {
        for (const d of [0, 3, 8, 20]) {
            const clap = hi5Clap(d);
            expect(hi5Zoom(0, clap)).toBe(0);
            expect(hi5Zoom(clap, clap)).toBe(1);
            expect(hi5Zoom(clap - 120, clap)).toBeGreaterThan(0);
            expect(hi5Zoom(clap - 120, clap)).toBeLessThan(1);
            expect(hi5Zoom(HI5.textEnd, clap)).toBe(0);
            // sobe e desce sem pulo (passo de 10 ms anda menos de 10%)
            for (let ms = 0; ms < HI5.textEnd; ms += 10)
                expect(Math.abs(hi5Zoom(ms + 10, clap) - hi5Zoom(ms, clap))).toBeLessThan(0.1);
        }
    });
});
