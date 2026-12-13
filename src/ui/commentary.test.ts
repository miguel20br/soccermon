import { describe, expect, it } from 'vitest';
import { FUTSAL_5 } from '../engine/config';
import { aiDraftTeam } from '../engine/draft';
import { Rng } from '../engine/rng';
import { runMatch } from '../engine/runners/batch-runner';
import type { MatchEvent, TeamSetup } from '../engine/state';
import { Commentator } from './commentary';

const team = (seed: string, name: string): TeamSetup => ({
    name,
    ...aiDraftTeam(new Rng(seed, 'team'), 1),
    tactic: 'balanced',
    color: 0,
    manualSubs: true,
});

describe('narração do rival que reage', () => {
    it('o aviso sai com o nome do líder', () => {
        let n = 0;
        for (let k = 1; k <= 10 && !n; k++) {
            const r = runMatch(FUTSAL_5, team('cm-a', 'A'), { ...team('cm-b', 'B'), coach: 'ltsurge' }, `cm-${k}`, {
                snapshots: false,
            });
            const c = new Commentator(r, ['Casa', 'Fora']);
            const calls = r.events.filter((e) => e.type === 'coach').map((e) => c.lineFor(e));
            n = calls.length;
            for (const line of calls) expect(line?.text).toContain('Lt. Surge');
        }
        expect(n).toBeGreaterThan(0);
    });
});

describe('narração do golpe máximo', () => {
    it('só fala quando o golpe sai: o toque fora fica mudo', () => {
        const r = runMatch(FUTSAL_5, team('cm-a', 'A'), team('cm-b', 'B'), 'cm-max', { snapshots: false });
        const c = new Commentator(r, ['Casa', 'Fora']);
        const max = (phase: 'start' | 'hit' | 'miss') =>
            c.lineFor({
                type: 'max',
                tick: 10,
                minute: 1,
                half: 1,
                team: 0,
                by: 0,
                phase,
                moveId: null,
                level: 1,
                q: 2,
            });
        expect(max('start')).toBeNull();
        expect(max('miss')).toBeNull();
        expect(max('hit')?.text).toBeTruthy();
    });
});

describe('narração da bicuda', () => {
    it('a defesa do mesmo tick fica muda: a fala é a da bicuda', () => {
        const r = runMatch(FUTSAL_5, team('cm-a', 'A'), team('cm-b', 'B'), 'cm-bic', { snapshots: false });
        const gk = r.roster.findIndex((p) => p.role === 'GK');
        const at = { tick: 99999, minute: 40, half: 2 as const };
        const save = { type: 'save' as const, ...at, by: gk, shooter: 7, caught: false };
        const hit = {
            type: 'max' as const,
            ...at,
            team: r.roster[gk].team,
            by: gk,
            phase: 'hit' as const,
            moveId: null,
            level: 2 as const,
            q: 2 as const,
        };
        const c = new Commentator({ ...r, events: [...r.events, save, hit] }, ['Casa', 'Fora']);
        expect(c.lineFor(save)).toBeNull();
        expect(c.lineFor(hit)?.text).toContain('BICUDA');
        // sem bicuda no tick, a defesa fala como sempre
        expect(new Commentator(r, ['Casa', 'Fora']).lineFor(save)?.text).toBeTruthy();
        // a bicuda pedida no meio do jogo: a partida é refeita (`match:replace`) e a narração segue a nova
        const live = new Commentator(r, ['Casa', 'Fora']);
        live.replace({ ...r, events: [...r.events, save, hit] });
        expect(live.lineFor(save)).toBeNull();
    });
});

describe('rosto da cabine (quem fez o lance)', () => {
    it('o chute leva a espécie de quem chutou, a troca passa a vaga pra quem entrou e o apito fica sem rosto', () => {
        const r = runMatch(FUTSAL_5, team('cm-a', 'A'), team('cm-b', 'B'), 'cm-face', { snapshots: false });
        const shot = r.events.find((e) => e.type === 'shot' && !e.moveId);
        if (shot?.type !== 'shot') throw new Error('partida sem chute');
        const c = new Commentator(r, ['Casa', 'Fora']);
        expect(c.lineFor(shot)?.face).toBe(r.roster[shot.by].speciesId);
        const sub = {
            type: 'sub',
            tick: shot.tick,
            minute: shot.minute,
            team: r.roster[shot.by].team,
            outIdx: shot.by,
        };
        c.lineFor({
            ...sub,
            out: 'x',
            in: 'Mew',
            outUid: 'a',
            inUid: 'b',
            outSpeciesId: 1,
            inSpeciesId: 151,
        } as MatchEvent);
        expect(c.lineFor(shot)?.face).toBe(151);
        const ko = r.events.find((e) => e.type === 'kickoff');
        if (ko) expect(c.lineFor(ko)?.face).toBeUndefined();
    });
});

describe('narração do gol na cabine', () => {
    it('a frase curta fica sem assistência nem placar; a completa (Lances) segue com os dois', () => {
        const r = runMatch(FUTSAL_5, team('cm-a', 'A'), team('cm-b', 'B'), 'cm-gol', { snapshots: false });
        const c = new Commentator(r, ['Casa', 'Fora']);
        const at = { tick: 99999, minute: 12, half: 1 as const };
        const goal = c.lineFor({ ...at, type: 'goal', by: 0, assist: 1, team: 0, score: [3, 2], ownGoal: false });
        expect(goal?.text).toMatch(/3.*2/);
        expect(goal?.text).toContain(r.roster[1].name);
        expect(goal?.short).toBeTruthy();
        expect(goal?.short).not.toMatch(/3.*2/);
        expect(goal?.text.startsWith(goal?.short ?? '-')).toBe(true);
        const own = c.lineFor({ ...at, type: 'goal', by: 0, assist: null, team: 1, score: [3, 3], ownGoal: true });
        expect(own?.short).not.toMatch(/3.*3/);
    });
});
