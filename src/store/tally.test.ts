import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({ get: async () => undefined, set: async () => {}, del: async () => {} }));

import { mergeRecords } from '../cloud/reconcile-plan';
import { FUTSAL_5 } from '../engine/config';
import { createInstance } from '../engine/instance';
import { Rng } from '../engine/rng';
import { runMatch } from '../engine/runners/batch-runner';
import { migrateSave, playerTeam, type Records, useGame } from './game-store';
import { medalById } from './medals';
import { medalViewOf } from './news';
import { EMPTY_CAREER } from './profile';
import {
    bestsAfter,
    buildTally,
    cupTallyKey,
    matchFacts,
    medalNear,
    medalUps,
    nearKey,
    seedBests,
    utTallyKey,
} from './tally';
import { homeTeam, newUltimate, ultimateRival } from './ultimate/ultimate';

const T0 = 1_800_000_000_000;
const R0: Records = { cups: 0, titles: 0, perfect: 0 };
const facts = (score: [number, number], extra: Partial<ReturnType<typeof matchFacts>> = {}) => ({
    ...matchFacts({ score }, score[0] > score[1], [], null),
    ...extra,
});
const goal = (score: [number, number]) =>
    ({ type: 'goal', by: 0, assist: null, team: 0, score, ownGoal: false, tick: 0, minute: 0 }) as const;
const fixture = (lang: string) => {
    const backup = JSON.parse(readFileSync(`scripts/fixtures/backup-v6-${lang}.json`, 'utf8'));
    return migrateSave(backup.save, backup.version);
};

describe('recordes pessoais', () => {
    it('a 1ª marca entra calada; bater um recorde que existia estoura', () => {
        const a = bestsAfter(R0, facts([3, 1]));
        expect(a.hits).toEqual([]);
        expect(a.records).toMatchObject({ bestMargin: 2, bestGoals: 3, winRun: 1, bestWinRun: 1 });
        const b = bestsAfter(a.records, facts([5, 0]));
        expect(b.hits.map((h) => [h.id, h.from, h.to])).toEqual([
            ['bestMargin', 2, 5],
            ['bestGoals', 3, 5],
            ['bestWinRun', 1, 2],
        ]);
        // igualar não é recorde; derrota zera a sequência e não mexe na melhor
        const c = bestsAfter(b.records, facts([0, 5]));
        expect(c.hits).toEqual([]);
        expect(c.records).toMatchObject({ winRun: 0, bestWinRun: 2, bestMargin: 5 });
    });

    it('virada, zebra e artilheiro saem da partida (zebra e virada só na vitória)', () => {
        const events = [
            goal([0, 1]),
            goal([0, 2]),
            goal([0, 3]),
            goal([1, 3]),
            goal([2, 3]),
            goal([3, 3]),
            goal([4, 3]),
        ];
        const lines = [
            { team: 0 as const, speciesId: 25, shiny: false, stats: { goals: 3 } },
            { team: 1 as const, speciesId: 4, shiny: false, stats: { goals: 9 } },
        ];
        const f = matchFacts({ score: [4, 3], events: events as never }, true, lines, [70, 77.4]);
        expect(f).toMatchObject({ comeback: 3, upset: 7, topScorer: { speciesId: 25, goals: 3 } });
        expect(matchFacts({ score: [3, 4], events: events as never }, false, lines, [70, 77])).toMatchObject({
            comeback: 0,
            upset: 0,
        });
        // o recorde de gols de um Pokémon leva o artilheiro (o sprite da contagem)
        const hit = bestsAfter({ ...R0, bestMonGoals: 2 }, f).hits.find((h) => h.id === 'bestMonGoals');
        expect(hit).toEqual({ id: 'bestMonGoals', from: 2, to: 3, mon: { speciesId: 25, shiny: false } });
    });

    it('save v6 de verdade: a maior goleada e o mais gols nascem do Hall, uma vez só', () => {
        const save = fixture('pt');
        // Hall do fixture: 3x0 é a maior goleada, 5x3 o mais gols
        expect(save.records).toMatchObject({ bestMargin: 3, bestGoals: 5 });
        expect(save.records.bestWinRun).toBeUndefined();
        // de novo (save da versão de agora): não recalcula por cima do que já subiu
        const up = { ...save.records, bestGoals: 9 };
        expect(seedBests(up, save.hall)).toBe(up);
        expect(fixture('en').records.bestGoals).toBeGreaterThan(0);
    });

    it('a nuvem junta pelo maior; a sequência de agora e os "faltam N" vistos não se perdem', () => {
        const out = mergeRecords(
            { ...R0, bestGoals: 4, near: ['partidas:2'] },
            { ...R0, bestGoals: 6, near: ['artilheiro:1'] },
        );
        expect(out.bestGoals).toBe(6);
        expect(out.near?.sort()).toEqual(['artilheiro:1', 'partidas:2']);
    });
});

describe('medalha que vira momento', () => {
    const view = (matches: number) => ({ ...medalViewOf(migrateSave({}, 10)), career: { ...EMPTY_CAREER, matches } });

    it('o degrau que subiu na partida estoura; o que não mudou não', () => {
        expect(medalUps(view(9), view(10))).toEqual([{ id: 'partidas', tier: 1 }]);
        expect(medalUps(view(10), view(11))).toEqual([]);
    });

    it('"faltam N" com 10% ou menos, uma vez por degrau, nunca na que acabou de subir', () => {
        const steps = medalById('partidas')!.steps;
        expect(steps[1]).toBe(50);
        expect(medalNear(view(45), [])).toEqual({ id: 'partidas', tier: 2, left: 5 });
        expect(medalNear(view(44), [])).toBeNull();
        expect(medalNear(view(45), [nearKey({ id: 'partidas', tier: 2 })])).toBeNull();
        expect(medalNear(view(45), [], [{ id: 'partidas', tier: 1 }])).toBeNull();
    });

    it('sem nada pra contar, o "faltam N" não abre a contagem nem fica marcado', () => {
        const quiet = buildTally('k', R0, facts([0, 0]), view(45), view(45), false);
        expect(quiet.tally.near).toBeNull();
        expect(quiet.records.near).toBeUndefined();
        const busy = buildTally('k', R0, facts([0, 0]), view(45), view(45), true);
        expect(busy.tally.near?.left).toBe(5);
        expect(busy.records.near).toEqual(['partidas:2']);
    });
});

describe('o Time Ultimate conta no Perfil', () => {
    it('gols, partidas e selos do UT entram na carreira das medalhas; a mesma partida não conta duas vezes', () => {
        const g = useGame.getState;
        // temporada 1: a prévia (temporada 0) não conta, como as partidas
        useGame.setState({ ...migrateSave({}, 10), tally: null, ultimate: { ...newUltimate('tally', T0), season: 1 } });
        g().ultimateOpenPack(T0);
        g().ultimateOpenPack(T0);
        const home = homeTeam(g().ultimate, 'Eu', 0);
        const rival = ultimateRival(g().ultimate.salt, 0, 'facil', 50);
        g().ultimateStart({ n: 0, level: 'facil', home, rival });
        const m = runMatch(FUTSAL_5, home, rival, 'ut-tally');
        g().ultimateFinish(m);
        const r = g().records;
        expect(r.utGoalsFor).toBe(m.score[0]);
        expect(r.utTracked).toBe(1);
        // a carreira das medalhas: copas (nenhuma) + UT
        const career = medalViewOf(g()).career;
        expect(career).toMatchObject({ matches: 1, goalsFor: m.score[0], goalsAgainst: m.score[1] });
        // Pokédex como na Copa: quem jogou soma jogos e gols (selos Folha e Holo)
        const scorer = home.lineup[0].speciesId;
        expect(g().dex[scorer]?.matches).toBe(1);
        // a contagem desta partida: Fichas e passe (o que ela pagou), na chave do UT
        const t = g().tally!;
        expect(t.key).toBe(utTallyKey(g().ultimate));
        expect(t.fichas).toBe(g().ultimate.last!.fichas);
        expect(t.pass?.to).toBe(g().ultimate.pass.pts);
        // o apito de novo (sem partida aberta): nada muda
        g().ultimateFinish(m);
        expect(g().records.utTracked).toBe(1);
        expect(g().dex[scorer]?.matches).toBe(1);
    });
});

describe('a contagem da Copa', () => {
    it('o apito grava a contagem da partida (mesma chave do Resultado) com o recorde que caiu', () => {
        const g = useGame.getState;
        for (let k = 0; k < 20; k++) {
            useGame.setState({ ...migrateSave({}, 10), tally: null });
            // recordes de antes: 1 gol numa partida (a goleada do time forte bate)
            useGame.setState({ records: { ...g().records, bestGoals: 1, bestMargin: 1 } });
            g().newRun('Eu', `tally${k}`);
            const run = g().run!;
            const rng = new Rng(`tally${k}`, 'demo');
            const lineup = [143, 68, 151, 142, 150].map((id) => createInstance(id, rng));
            const ready = {
                ...run,
                formation: '1-2-1' as const,
                picks: lineup,
                lineup: lineup.map((p) => p.uid),
                bench: [],
                captainUid: lineup[4].uid,
                draftRound: 7,
                status: 'lineup' as const,
            };
            useGame.setState({ run: ready });
            g().lockMatch(playerTeam(ready));
            const m = runMatch(FUTSAL_5, playerTeam(ready), ready.opponents[0], `${ready.seed}-stage-0`);
            if (m.score[0] < 2 || m.winner !== 0) continue;
            g().recordResult(m);
            const t = g().tally!;
            expect(t.key).toBe(cupTallyKey(g().run!));
            expect(t.records.map((h) => h.id)).toContain('bestGoals');
            expect(g().records.bestGoals).toBe(m.score[0]);
            return;
        }
        throw new Error('nenhuma vitória com 2+ gols em 20 copas');
    });
});
