import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { mergeSaves } from '../cloud/reconcile-plan';
import { FUTSAL_5 } from '../engine/config';
import { createInstance } from '../engine/instance';
import { Rng } from '../engine/rng';
import { runMatch } from '../engine/runners/batch-runner';
import { type LeagueServer, type LigaOpen, league, setLeagueServer } from '../league/api';
import { useLiga } from '../league/liga-store';
import { migrateSave, playerTeam, type Records, useGame } from './game-store';
import { MISSIONS } from './missions';
import { EMPTY_CAREER } from './profile';
import { tallyCounts } from './tally';
import { homeTeam, newUltimate, ultimateRival } from './ultimate/ultimate';
import {
    awardXp,
    dayStep,
    daysView,
    levelCost,
    levelPrize,
    levelRank,
    matchXp,
    missionsXp,
    retroXp,
    setXpOn,
    storedXp,
    totalXp,
    XP_LIVE,
    XP_RULES,
    xpLevel,
    xpToLevel,
} from './xp';

const R0: Records = { cups: 0, titles: 0, perfect: 0 };
const T0 = 1_800_000_000_000;
const U = () => newUltimate('xp', T0);
const D = 20_000;
const award = (records: Records, gain: number, today = D, stored = records.xp ?? 0) =>
    awardXp({ records, ultimate: U(), stored, missions: [0, 0], gain, today, now: T0 });

afterEach(() => setXpOn(XP_LIVE));

describe('XP do treinador: a curva', () => {
    it('do nível n pro n+1 custa 100 + 40·(n−1)', () => {
        expect([1, 2, 3, 10].map(levelCost)).toEqual([100, 140, 180, 460]);
        expect(xpLevel(0)).toEqual({ level: 1, n: 0, goal: 100 });
        expect(xpLevel(99)).toEqual({ level: 1, n: 99, goal: 100 });
        expect(xpLevel(100)).toEqual({ level: 2, n: 0, goal: 140 });
        for (let n = 1; n <= 60; n++) {
            expect(xpLevel(xpToLevel(n)).level).toBe(n);
            expect(xpLevel(xpToLevel(n) - 1).level).toBe(Math.max(1, n - 1));
        }
        // a tabela 1: nível 5 com 640 XP, 10 com 2.340, 20 com 8.740, 50 com 51.940
        expect([5, 10, 20, 50].map(xpToLevel)).toEqual([640, 2340, 8740, 51940]);
    });

    it('prêmio: 100 Fichas por nível, Pacote Grande a cada 5, Pick Prata no 10 e no 30, Ouro no 20, 40 e 50', () => {
        expect(levelPrize(2)).toEqual({ fichas: 100, big: 0, picks: [] });
        expect(levelPrize(5)).toEqual({ fichas: 0, big: 1, picks: [] });
        expect(levelPrize(10)).toEqual({ fichas: 0, big: 1, picks: ['prata'] });
        expect(levelPrize(20).picks).toEqual(['ouro']);
    });
});

describe('XP por partida', () => {
    it('20 por jogar, 15 pela vitória, 3 por gol até 15; título +50, Rota até o fim +80, Copa do Dia +30', () => {
        expect(matchXp({ won: false, goals: 0 })).toBe(20);
        expect(matchXp({ won: true, goals: 3 })).toBe(44);
        expect(matchXp({ won: true, goals: 12 })).toBe(50);
        expect(matchXp({ won: true, goals: 2, title: true, daily: true })).toBe(20 + 15 + 6 + 50 + 30);
        expect(matchXp({ won: true, goals: 0, rota: true })).toBe(115);
    });

    it('a 1ª partida do dia vale 2x; a 2ª, 1x; no dia seguinte, 2x de novo', () => {
        const a = award(R0, 40);
        expect(a.records.xp).toBe(80);
        expect(a.count).toMatchObject({ from: 0, to: 80, double: true, lit: 1 });
        const b = award(a.records, 40);
        expect(b.records.xp).toBe(120);
        expect(b.count).toMatchObject({ double: false, lit: 0 });
        const c = award(b.records, 40, D + 1);
        expect(c.records.xp).toBe(200);
        expect(c.count.lit).toBe(2);
    });

    it('subir de nível paga no Time Ultimate (uma vez: `xpPaid`) e vira o item do nível na contagem', () => {
        const a = award({ ...R0, xp: 90, xpPaid: 1 }, 20, D);
        expect(a.records.xp).toBe(130);
        expect(a.count.up).toEqual({ from: 1, to: 2, prize: { fichas: 100, big: 0, picks: [] } });
        expect(a.ultimate.fichas).toBe(U().fichas + 100);
        expect(a.records.xpPaid).toBe(2);
        const again = award(a.records, 20, D);
        expect(again.count.up).toBeNull();
        expect(again.ultimate.fichas).toBe(U().fichas);
        const c = tallyCounts({ key: 'k', records: [], medals: [], near: null, xp: a.count });
        expect(c.lead.map((x) => x.kind)).toEqual(['xp']);
        expect(c.tail.map((x) => x.kind)).toEqual(['level']);
    });
});

describe('Título do treinador', () => {
    it('Novato até o 9, um título novo no 10, 20, 30, 40 e 50, e o 50 é o último', () => {
        expect([1, 9, 10, 19, 20, 30, 39, 40, 50, 80].map(levelRank)).toEqual([0, 0, 1, 1, 2, 3, 3, 4, 5, 5]);
    });
});

describe('Dias de jogo', () => {
    /** Joga um dia por vez a partir de `from`, nos dias `days` (relativos). */
    const play = (r: Records, days: number[]) => days.reduce((acc, d) => dayStep(acc, D + d).records, r);

    it('7 dias seguidos abrem o baú (Pacote Mini + XP) e ganham um Descanso; o ciclo recomeça', () => {
        const six = play(R0, [0, 1, 2, 3, 4, 5]);
        expect(daysView(six, D + 5)).toEqual({ lit: 6, today: true, rests: 0 });
        const a = awardXp({
            records: six,
            ultimate: U(),
            stored: 0,
            missions: [0, 0],
            gain: 20,
            today: D + 6,
            now: T0,
        });
        expect(a.count).toMatchObject({ chest: true, lit: 7, rests: 1 });
        expect(a.records.xp).toBe(40 + XP_RULES.chest);
        expect(a.ultimate.extraPacks).toBe(U().extraPacks + 1);
        expect(a.ultimate.bigPacks).toBe(U().bigPacks);
        expect(daysView(a.records, D + 6).lit).toBe(7);
        expect(daysView(a.records, D + 7)).toEqual({ lit: 0, today: false, rests: 1 });
        expect(tallyCounts({ key: 'k', records: [], medals: [], near: null, xp: a.count }).lead[0].kind).toBe('chest');
    });

    it('perder um dia gasta um Descanso em vez de zerar; sem Descanso, zera', () => {
        const cycle = play(R0, [0, 1, 2, 3, 4, 5, 6, 7, 8]); // fechou o 1º ciclo (1 Descanso) e acendeu 2 do 2º
        expect(daysView(cycle, D + 8)).toMatchObject({ lit: 2, rests: 1 });
        // pulou o dia 9: o Descanso segura
        const kept = dayStep(cycle, D + 10);
        expect(kept.restUsed).toBe(1);
        expect(kept.lit).toBe(3);
        expect(daysView(kept.records, D + 10)).toMatchObject({ lit: 3, rests: 0 });
        // pulou de novo, sem Descanso: zera e a de hoje é a 1ª
        const reset = dayStep(kept.records, D + 12);
        expect(reset.restUsed).toBe(0);
        expect(reset.lit).toBe(1);
        // a tela já mostra o que vai acontecer antes de jogar
        expect(daysView(kept.records, D + 12)).toMatchObject({ lit: 0, rests: 0 });
    });

    it('no máximo 2 Descansos guardados', () => {
        const days = Array.from({ length: 21 }, (_, i) => i);
        expect(daysView(play(R0, days), D + 21).rests).toBe(2);
    });

    it('relógio que volta não acende nada', () => {
        const a = dayStep(play(R0, [0]), D - 3);
        expect(a.first).toBe(false);
    });
});

describe('retroativo', () => {
    it('o XP de quem chega sai da carreira, dos títulos, das Rotas e das Copas do Dia; missão vale 100', () => {
        const career = { ...EMPTY_CAREER, matches: 10, wins: 6, goalsFor: 80 };
        const view = {
            records: { ...R0, titles: 2, longCups: 1 },
            career,
            ultimate: U(),
            daily: [{ done: true }, { done: false }],
        };
        // gols com o teto médio de 5 por partida (80 → 50)
        expect(retroXp(view)).toBe(200 + 90 + 150 + 100 + 80 + 30);
        expect(storedXp(view)).toBe(retroXp(view));
        expect(storedXp({ ...view, records: { ...view.records, xp: 7 } })).toBe(7);
        expect(missionsXp([MISSIONS[0].id, 'nao-existe'])).toBe(XP_RULES.mission);
    });

    it('os níveis do retroativo não pagam prêmio: só os que a partida subiu', () => {
        const a = award(R0, 20, D, xpToLevel(10) + 10);
        expect(a.records.xpPaid).toBe(10);
        expect(a.count.up).toBeNull();
        expect(a.ultimate.fichas).toBe(U().fichas);
    });

    it('save antigo (backup v6): nada muda no save; com a bandeira, o nível já nasce do retroativo', () => {
        for (const lang of ['pt', 'en']) {
            const backup = JSON.parse(readFileSync(`scripts/fixtures/backup-v6-${lang}.json`, 'utf8'));
            const save = migrateSave(backup.save, backup.version);
            expect(Object.keys(save.records).filter((k) => k.startsWith('xp'))).toEqual([]);
            expect(totalXp(save)).toBe(retroXp(save) + missionsXp(save.profile.missionsDone));
            expect(xpLevel(totalXp(save)).level).toBeGreaterThan(1);
        }
    });
});

describe('nuvem', () => {
    it('junta pelo maior; o lado sem o campo vale o retroativo dele (não apaga a carreira da conta)', () => {
        const base = migrateSave({}, 10);
        const fresh = { ...base, records: { ...base.records, xp: 65, xpLit: 1, xpDay: D } };
        const veteran = { ...base, career: { ...EMPTY_CAREER, matches: 100, wins: 50, goalsFor: 300 } };
        const merged = mergeSaves(fresh, veteran, 'device');
        expect(merged.records.xp).toBe(retroXp(veteran));
        expect(merged.records.xpLit).toBe(1);
        // sem XP nos dois lados, o campo não nasce
        expect(mergeSaves(base, base, 'device').records.xp).toBeUndefined();
        const two = mergeSaves(fresh, { ...base, records: { ...base.records, xp: 500, xpLit: 3 } }, 'device');
        expect([two.records.xp, two.records.xpLit]).toEqual([500, 3]);
    });
});

describe('no store: bandeira e apito', () => {
    const g = useGame.getState;
    const utMatch = () => {
        useGame.setState({ ...migrateSave({}, 10), tally: null, ultimate: { ...newUltimate('xp', T0), season: 1 } });
        g().ultimateOpenPack(T0);
        g().ultimateOpenPack(T0);
        const home = homeTeam(g().ultimate, 'Eu', 0);
        const rival = ultimateRival(g().ultimate.salt, 0, 'facil', 50);
        g().ultimateStart({ n: 0, level: 'facil', home, rival });
        return runMatch(FUTSAL_5, home, rival, 'ut-xp');
    };

    it('bandeira desligada: o apito não mexe em XP, nos Dias nem na contagem', () => {
        setXpOn(false);
        const m = utMatch();
        g().ultimateFinish(m);
        expect(Object.keys(g().records).filter((k) => k.startsWith('xp'))).toEqual([]);
        expect(g().tally?.xp).toBeUndefined();
    });

    it('bandeira ligada: o UT dá XP (2x na 1ª do dia) e o mesmo apito duas vezes não conta de novo', () => {
        setXpOn(true);
        const m = utMatch();
        g().ultimateFinish(m);
        const gain = matchXp({ won: g().ultimate.last?.outcome === 'win', goals: m.score[0] });
        expect(g().records.xp).toBe(2 * gain);
        expect(g().tally?.xp).toMatchObject({ from: 0, to: 2 * gain, double: true, lit: 1 });
        g().ultimateFinish(m);
        expect(g().records.xp).toBe(2 * gain);
    });

    it('bandeira ligada: a Copa dá XP uma vez por partida', () => {
        setXpOn(true);
        useGame.setState({ ...migrateSave({}, 10), tally: null });
        g().newRun('Eu', 'xpcopa');
        const run = g().run!;
        const rng = new Rng('xpcopa', 'demo');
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
        g().recordResult(m);
        const xp = g().records.xp ?? 0;
        expect(xp).toBe(2 * matchXp({ won: m.winner === 0, goals: m.score[0] }));
        expect(g().tally?.xp?.to).toBe(xp + missionsXp(g().profile.missionsDone));
        g().recordResult(m);
        expect(g().records.xp).toBe(xp);
    });

    it('Duelo: só as 3 primeiras do dia, cada uma uma vez, anulada não conta', () => {
        setXpOn(true);
        useGame.setState({ ...migrateSave({}, 10), duels: [] });
        const duel = (id: string, result: 'win' | 'loss' | 'void' = 'loss') =>
            g().recordDuel({
                id,
                date: Date.now(),
                mode: 'ready',
                rival: 'R',
                rivalClub: 'RC',
                score: [0, 1],
                shootout: null,
                result,
            });
        duel('a');
        expect(g().records.xp).toBe(40);
        duel('a');
        duel('v', 'void');
        expect(g().records.xp).toBe(40);
        duel('b');
        duel('c');
        duel('d');
        expect(g().records.xp).toBe(40 + 20 + 20);
    });

    it('Liga: XP só com o resultado do servidor, uma vez por partida (apito duplo, aba dupla, erro)', async () => {
        setXpOn(true);
        useGame.setState({ ...migrateSave({}, 10), tally: null });
        const real = league();
        // o servidor de verdade fecha a partida uma vez só (update onde status = 'open'): a 2ª vez é recusa
        const closed = new Set<string>();
        let fail = false;
        setLeagueServer({
            ...real,
            async liga<T>(action: string, body: Record<string, unknown>) {
                const id = String(body.id);
                if (action !== 'resultado' || fail || closed.has(id)) return { error: 'sem_partida' };
                closed.add(id);
                return { score: [3, 1], shootout: null, won: true, eloBefore: 1000, eloAfter: 1016, games: 1 } as T;
            },
        } as LeagueServer);
        const open = (id: string) => useLiga.getState().setOpen({ id } as LigaOpen);
        try {
            open('a');
            // apito final duas vezes (a tela e o "tentar de novo")
            await Promise.all([useLiga.getState().finish(), useLiga.getState().finish()]);
            const win = matchXp({ won: true, goals: 3 });
            expect(win).toBe(20 + 15 + 9);
            expect(g().records.xp).toBe(2 * win);
            // a outra aba manda o mesmo resultado: o servidor recusa, nada conta
            open('a');
            await useLiga.getState().finish();
            expect(useLiga.getState().error).toBe('sem_partida');
            expect(g().records.xp).toBe(2 * win);
            // erro de rede não dá XP; a 2ª partida do dia vale 1x
            fail = true;
            open('b');
            await useLiga.getState().finish();
            expect(g().records.xp).toBe(2 * win);
            fail = false;
            await useLiga.getState().finish();
            expect(g().records.xp).toBe(3 * win);
        } finally {
            setLeagueServer(real);
            useLiga.getState().setOpen(null);
        }
    });
});
