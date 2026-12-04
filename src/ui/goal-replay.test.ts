import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FUTSAL_5 } from '../engine/config';
import { aiDraftTeam } from '../engine/draft';
import { Rng } from '../engine/rng';
import { type MatchResult, runMatch } from '../engine/runners/batch-runner';
import type { TeamSetup } from '../engine/state';
import { EventBus } from '../game/EventBus';
import { GoalReplayOffer, REPLAY_OFFER_MS } from './goal-replay';
import { goalMoment, type Moment } from './moments';

function team(seed: string, name: string): TeamSetup {
    return { name, ...aiDraftTeam(new Rng(seed, 'team'), 0), tactic: 'balanced', color: 0 };
}

/** Partida com gols dos dois times (a primeira seed que der). */
function matchWithGoals(): MatchResult {
    for (let k = 0; k < 40; k++) {
        const m = runMatch(FUTSAL_5, team(`a${k}`, 'A'), team(`b${k}`, 'B'), `replay-${k}`);
        if (m.score[0] > 0 && m.score[1] > 0) return m;
    }
    throw new Error('nenhuma partida com gol dos dois lados');
}

/** Toca a partida como a tela: eventos até o tick e o tick (a cada 120 ms ≈ 2,4 ticks em 1x; aqui cada snapshot). */
function play(m: MatchResult, offers: GoalReplayOffer, onOffer: (tick: number, clip: Moment) => void) {
    let cursor = 0;
    let now = 0;
    for (const snap of m.snapshots) {
        while (cursor < m.events.length && m.events[cursor].tick <= snap.tick) offers.goal(m.events[cursor++]);
        now += 100;
        const was = offers.shown(now);
        offers.tick(m, snap, now);
        const clip = offers.shown(now);
        if (clip && clip !== was) onOffer(snap.tick, clip);
    }
}

describe('replay do gol na partida', () => {
    const m = matchWithGoals();
    const goals = m.events.filter((e) => e.type === 'goal');

    it('o botão só aparece depois de gol (dos dois times), quando a comemoração acaba', () => {
        const offers = new GoalReplayOffer();
        const at: number[] = [];
        play(m, offers, (tick) => at.push(tick));
        expect(at.length).toBe(goals.length);
        at.forEach((tick, i) => {
            expect(tick).toBeGreaterThan(goals[i].tick);
            // na hora em que a fase saiu de 'goal', não antes
            const snap = m.snapshots.find((s) => s.tick === tick);
            expect(snap?.phase).not.toBe('goal');
            const before = m.snapshots.filter((s) => s.tick > goals[i].tick && s.tick < tick);
            expect(before.every((s) => s.phase === 'goal')).toBe(true);
        });
        expect(new Set(goals.map((g) => g.team))).toEqual(new Set([0, 1]));
    });

    it('o lance é o do gol nos Melhores momentos (os snapshots da partida)', () => {
        const clips: Moment[] = [];
        play(m, new GoalReplayOffer(), (_, clip) => clips.push(clip));
        expect(clips).toEqual(goals.map((_, i) => goalMoment(m, i)));
        for (const c of clips) expect(c.from).toBeLessThan(c.tick);
    });

    it('some em 3 s', () => {
        const offers = new GoalReplayOffer();
        const g = goals[0];
        offers.goal(g);
        offers.tick(m, { tick: g.tick + 70, phase: 'kickoff' }, 1000);
        expect(offers.shown(1000)?.tick).toBe(g.tick);
        expect(offers.shown(1000 + REPLAY_OFFER_MS - 1)).not.toBeNull();
        expect(offers.shown(1000 + REPLAY_OFFER_MS)).toBeNull();
        expect(offers.open(1000 + REPLAY_OFFER_MS)).toBeNull();
    });

    it('gol velho (Pular pro fim, retomada longe) não ganha botão', () => {
        const offers = new GoalReplayOffer();
        offers.goal(goals[0]);
        offers.tick(m, { tick: goals[0].tick + 400, phase: 'play' }, 0);
        expect(offers.shown(0)).toBeNull();
    });

    it('a partida continua igual depois do replay: para, ignora a cena do replay e solta no mesmo tick', () => {
        const before = JSON.stringify(m);
        const rates: number[] = [];
        const onRate = (r: number) => rates.push(r);
        EventBus.on('match:rate', onRate);
        try {
            const offers = new GoalReplayOffer();
            const g = goals[0];
            offers.goal(g);
            offers.tick(m, { tick: g.tick + 70, phase: 'kickoff' }, 0);
            const clip = offers.open(500);
            expect(clip?.tick).toBe(g.tick);
            expect(offers.watching).toBe(true);
            // a cena do replay repassa o mesmo gol: não vira botão novo
            offers.goal(g);
            offers.tick(m, { tick: g.tick + 70, phase: 'kickoff' }, 600);
            expect(offers.shown(600)).toBeNull();
            offers.close();
            expect(offers.watching).toBe(false);
            expect(rates).toEqual([0, 1]);
        } finally {
            EventBus.off('match:rate', onRate);
        }
        // nada da partida muda (placar, eventos, snapshots)
        expect(JSON.stringify(m)).toBe(before);
    });

    it('o Duelo não monta o replay do gol; a Copa, a Rota e o Time Ultimate (Match.tsx) montam', () => {
        const duel = readFileSync(new URL('./duel/DuelMatch.tsx', import.meta.url), 'utf8');
        const match = readFileSync(new URL('./screens/Match.tsx', import.meta.url), 'utf8');
        expect(duel).not.toMatch(/GoalReplay/);
        expect(match).toMatch(/<GoalReplay/);
    });
});
