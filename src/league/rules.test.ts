import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { FUTSAL_5 } from '../engine/config';
import { buildCupOpponents } from '../engine/cup';
import { teamRecipe } from '../engine/duel-validate';
import {
    LIGA_PEN_TICK,
    LIGA_SEGMENTS,
    type LigaTrecho,
    ligaLockTick,
    ligaMatchSeed,
    ligaOrders,
    ligaResultado,
    ligaTeams,
    ligaTrechoOk,
    simulateLiga,
} from '../engine/league';
import { type MatchResult, runMatch } from '../engine/runners/batch-runner';
import type { MatchOrder } from '../engine/state';
import {
    divisionOf,
    ELO_START,
    eloAfter,
    eloExpected,
    LIGA_OPENS_AT,
    ligaCountdown,
    ligaIsOpen,
    ligaShown,
    ligaTeaser,
    pickGhost,
    prevSeason,
    seasonDaysLeft,
    seasonOf,
    seasonStartElo,
} from './rules';

describe('Liga fechada até a data', () => {
    it('o servidor confere a abertura com o relógio dele (U-05: adiantar o relógio do aparelho abria a Liga)', () => {
        expect(ligaIsOpen(LIGA_OPENS_AT - 1)).toBe(false);
        expect(ligaIsOpen(LIGA_OPENS_AT)).toBe(true);
        const fn = readFileSync('supabase/functions/liga/index.ts', 'utf8');
        for (const action of ['proxima', 'jogar']) {
            const body = fn.slice(fn.indexOf(`async function ${action}(`));
            expect(body.slice(0, body.indexOf('\n}\n'))).toContain("if (!L.ligaIsOpen()) throw new Recusa('fechada')");
        }
    });

    it('some até uma semana antes de abrir (05/01/2027 00:00 de Brasília); aí aparece com a contagem', () => {
        const show = Date.parse('2027-01-05T00:00:00-03:00');
        expect(ligaShown(show - 1)).toBe(false);
        expect(ligaTeaser(show - 1)).toBeNull();
        expect(ligaShown(show)).toBe(true);
        expect(ligaTeaser(show)).toEqual({ d: 7, h: '00', m: '00' });
        expect(ligaTeaser(Date.parse('2026-11-10T12:00:00Z'))).toBeNull();
        // aberta: nada de contagem, mas continua à vista
        expect(ligaTeaser(LIGA_OPENS_AT)).toBeNull();
        expect(ligaShown(LIGA_OPENS_AT)).toBe(true);
    });
    it('abre à meia-noite de Brasília do dia marcado', () => {
        expect(new Date(LIGA_OPENS_AT).toISOString()).toBe('2027-01-12T03:00:00.000Z');
    });
    it('antes da data: contagem em dias, horas e minutos; na hora e depois: aberta', () => {
        const at = Date.parse('2026-12-01T03:00:00Z');
        const left = (12 * 1440 + 4 * 60 + 31) * 60000;
        expect(ligaCountdown(at - left, at)).toEqual({ d: 12, h: '04', m: '31' });
        // 30 s antes ainda está fechada (arredonda pra cima: nunca mostra "0d 00h 00m" fechada)
        expect(ligaCountdown(at - 30000, at)).toEqual({ d: 0, h: '00', m: '01' });
        expect(ligaCountdown(at, at)).toBeNull();
        expect(ligaCountdown(at + 1, at)).toBeNull();
        expect(ligaCountdown(Date.parse('2026-10-19T12:00:00Z'))).not.toBeNull();
    });
});

describe('Elo', () => {
    it('igual contra igual: ganha 24 nas primeiras partidas, 16 depois; perder tira o mesmo', () => {
        expect(eloExpected(1000, 1000)).toBe(0.5);
        expect(eloAfter(1000, 1000, true, 0)).toBe(1024);
        expect(eloAfter(1000, 1000, false, 0)).toBe(976);
        expect(eloAfter(1000, 1000, true, 10)).toBe(1016);
    });

    it('ganhar de quem tem mais Elo vale mais; perder pra quem tem menos tira mais', () => {
        expect(eloAfter(1000, 1200, true, 20) - 1000).toBeGreaterThan(eloAfter(1000, 800, true, 20) - 1000);
        expect(1000 - eloAfter(1000, 800, false, 20)).toBeGreaterThan(1000 - eloAfter(1000, 1200, false, 20));
        expect(eloAfter(5, 5, false, 20)).toBe(0);
    });

    it('divisões nas cores das cartas', () => {
        expect(divisionOf(ELO_START).id).toBe('bronze');
        expect(divisionOf(1100)).toMatchObject({ id: 'prata', next: 1250 });
        expect(divisionOf(1300).id).toBe('ouro');
        expect(divisionOf(1600)).toMatchObject({ id: 'lenda', next: null });
    });

    it('temporada mensal (Brasília) e volta metade do caminho na temporada nova', () => {
        expect(seasonOf('2026-10-19')).toBe('2026-10');
        expect(prevSeason('2027-01')).toBe('2026-12');
        expect(seasonDaysLeft('2026-10-31')).toBe(1);
        expect(seasonDaysLeft('2026-02-01')).toBe(28);
        expect(seasonStartElo(undefined)).toBe(1000);
        expect(seasonStartElo(1400)).toBe(1200);
        expect(seasonStartElo(800)).toBe(900);
    });
});

describe('escolha do fantasma', () => {
    const c = (id: string, elo: number) => ({ id, elo });
    const cands = [c('eu', 1000), c('a', 1010), c('b', 990), c('c', 1500), c('d', 1030), c('e', 960), c('f', 1100)];

    it('nunca você; entre os 5 mais perto de Elo', () => {
        const seen = new Set<string>();
        for (let i = 0; i < 50; i++) seen.add(pickGhost(cands, c('eu', 1000), [], i / 50)!.id);
        expect([...seen].sort()).toEqual(['a', 'b', 'd', 'e', 'f']);
    });

    it('evita os recentes, mas se só sobrou recente joga contra ele', () => {
        expect(pickGhost(cands, c('eu', 1000), ['a', 'b', 'd', 'e', 'f'], 0)?.id).toBe('c');
        expect(pickGhost([c('eu', 1000), c('a', 1)], c('eu', 1000), ['a'], 0.9)?.id).toBe('a');
        expect(pickGhost([c('eu', 1000)], c('eu', 1000), [], 0)).toBeNull();
    });
});

describe('partida da Liga (mesma no navegador e no servidor)', () => {
    const [x, y] = buildCupOpponents('liga-teste').slice(2);
    const mine = teamRecipe(x);
    const ghost = teamRecipe(y);

    const seeds = Array.from({ length: LIGA_SEGMENTS }, (_, k) => `trecho-${k}`);

    it('o servidor refaz e chega no mesmo placar que a tela (com snapshots, pelo worker)', () => {
        const orders = [{ tick: 600, team: 0 as const, tactic: 'offensive' as const }];
        const [home, away] = ligaTeams(mine, ghost);
        const screen = runMatch(FUTSAL_5, home, away, ligaMatchSeed('s1'), { orders, segmentSeeds: seeds });
        const server = simulateLiga(mine, ghost, 's1', seeds, orders);
        expect(server.score).toEqual(screen.score);
        expect(server.shootout).toEqual(screen.shootout);
        expect(server.winner).toBe(screen.winner);
        expect(home.manualSubs).toBe(true);
        expect(away.manualSubs).toBe(false);
    });

    it('seed por trecho (M-01): quem só tem as seeds até o trecho k não sabe o resto da partida', () => {
        // com a seed inteira, um pedido de tempo re-sorteava a partida toda e o cliente escolhia a que ganhava;
        // agora, com as seeds 0–4, o que vem depois do trecho 4 depende das seeds que o servidor ainda não abriu
        const [home, away] = ligaTeams(mine, ghost);
        const known = seeds.slice(0, 5);
        const a = runMatch(FUTSAL_5, home, away, ligaMatchSeed('s1'), { segmentSeeds: [...known, ...seeds.slice(5)] });
        const b = runMatch(FUTSAL_5, home, away, ligaMatchSeed('s1'), {
            segmentSeeds: [...known, ...seeds.slice(5).map((x) => `${x}-outra`)],
        });
        const until = (m: typeof a, minute: number) => m.events.filter((e) => e.minute < minute).map((e) => e.type);
        expect(until(a, 10)).toEqual(until(b, 10));
        expect(a.events.map((e) => `${e.type}${e.tick}`)).not.toEqual(b.events.map((e) => `${e.type}${e.tick}`));
    });

    /**
     * Cliente honesto, como a tela (Match.tsx): com os trechos 0..k−1 abertos, a ordem nova vai na trava (o começo do
     * trecho k, nos snapshots da partida da tela) e sai junto com o pedido do trecho k. `plan(k, lock)`: as ordens
     * novas desse pedido.
     */
    const honest = (name: string, plan: (k: number, lock: number, shown: MatchResult) => MatchOrder[]) => {
        const [home, away] = ligaTeams(mine, ghost);
        const sim = (orders: MatchOrder[], n: number) =>
            runMatch(FUTSAL_5, home, away, ligaMatchSeed(name), { orders, segmentSeeds: seeds.slice(0, n) });
        const trechos: LigaTrecho[] = [];
        let orders: MatchOrder[] = [];
        let shown = sim(orders, 1);
        for (let k = 1; k < LIGA_SEGMENTS; k++) {
            const lock = ligaLockTick(shown.snapshots, k);
            const next = [...orders, ...plan(k, lock, shown)];
            expect(ligaTrechoOk(trechos, orders, k, lock, next)).toBe(true);
            trechos.push({ k, tick: lock });
            orders = next;
            shown = sim(orders, k + 1);
        }
        return { shown, trechos, orders, server: ligaResultado(mine, ghost, name, seeds, trechos, orders, orders) };
    };

    it('cliente honesto com ordens no trecho seguinte: o servidor aceita e o placar é o da tela', () => {
        const [home] = ligaTeams(mine, ghost);
        const at = (o: Record<string, unknown>, tick: number) => ({ ...o, tick, team: 0 }) as MatchOrder;
        const { shown, server, orders } = honest('s2', (k, lock) =>
            k === 3
                ? [at({ tactic: 'offensive' }, lock)]
                : k === 6
                  ? [at({ kind: 'timeout' }, lock)]
                  : k === 8
                    ? [at({ kind: 'sub', outUid: home.lineup[1].uid, inUid: home.bench[0].uid }, lock)]
                    : k === 12
                      ? [at({ kind: 'flyGk', on: true }, lock), at({ kind: 'corner', corner: 'short' }, lock + 1)]
                      : k === 20
                        ? [at({ tactic: 'defensive' }, lock)]
                        : [],
        );
        expect(orders).toHaveLength(6);
        expect(shown.events.some((e) => e.type === 'sub' && e.team === 0)).toBe(true);
        expect(server).toEqual({ score: shown.score, shootout: shown.shootout, winner: shown.winner });
    });

    it('servidor recusa ordem que mexe num trecho já aberto (o ganancioso trecho a trecho)', () => {
        const { trechos, orders } = honest('s3', () => []);
        const lock5 = trechos.find((t) => t.k === 5)!.tick;
        const known = trechos.slice(0, 4); // abertos 0–4: a trava é o começo do trecho 5
        // ordem dada com o trecho 4 aberto, dentro dele (o ganancioso testava em casa e mandava a melhor): recusa
        const inside = [{ tick: lock5 - 30, team: 0 as const, tactic: 'offensive' as const }];
        expect(ligaTrechoOk(known, orders, 5, lock5, inside)).toBe(false);
        // mentir a trava (dizer que o trecho 5 começa antes) passa no pedido, mas o resultado confere com a partida
        expect(ligaTrechoOk(known, orders, 5, lock5 - 60, inside)).toBe(true);
        const lie = [...known, { k: 5, tick: lock5 - 60 }];
        expect(ligaResultado(mine, ghost, 's3', seeds, lie, inside, inside)).toBeNull();
        // a mesma ordem na trava certa vale
        const ok = [{ tick: lock5, team: 0 as const, tactic: 'offensive' as const }];
        expect(ligaTrechoOk(known, orders, 5, lock5, ok)).toBe(true);
        // e depois de tudo aberto, nada muda no fim
        expect(ligaResultado(mine, ghost, 's3', seeds, trechos, orders, ok)).toBeNull();
        // trecho fora de ordem e trava que volta
        expect(ligaTrechoOk(known, orders, 4, lock5, orders)).toBe(false);
        expect(ligaTrechoOk(known, orders, 5, known.at(-1)!.tick - 1, orders)).toBe(false);
    });

    it('pênaltis com seed própria (21): a ordem deles muda até a seed da disputa abrir, depois não', () => {
        // uma partida que empata (a disputa sai da seed 21; o Duelo, com 21 seeds, segue igual)
        const name = Array.from({ length: 40 }, (_, i) => `pen${i}`).find(
            (n) => simulateLiga(mine, ghost, n, seeds, []).shootout,
        )!;
        const base = simulateLiga(mine, ghost, name, seeds, []);
        const otherPens = Array.from({ length: 8 }, (_, i) =>
            simulateLiga(mine, ghost, name, [...seeds.slice(0, 21), `outra-${i}`], []),
        );
        expect(otherPens.every((r) => r.score.join() === base.score.join())).toBe(true);
        expect(new Set(otherPens.map((r) => r.shootout?.join())).size).toBeGreaterThan(1);

        const [home] = ligaTeams(mine, ghost);
        const ft = runMatch(FUTSAL_5, ...ligaTeams(mine, ghost), ligaMatchSeed(name), {
            segmentSeeds: seeds,
        }).events.find((e) => e.type === 'fulltime')!.tick;
        const pens = (order: string[]): MatchOrder => ({ tick: ft - 1, team: 0, kind: 'penalties', order });
        const { trechos, orders } = honest(name, () => []);
        const upTo20 = trechos.filter((t) => t.k <= 20);
        const order = [...home.lineup].reverse().map((p) => p.uid);
        // painel da ordem no apito final (20 aberto, 21 fechado): a trava é a disputa, a ordem entra
        expect(ligaLockTick([], 21)).toBe(LIGA_PEN_TICK);
        expect(ligaTrechoOk(upTo20, orders, 21, LIGA_PEN_TICK, [pens(order)])).toBe(true);
        const withPens = [...upTo20, { k: 21, tick: LIGA_PEN_TICK }];
        expect(ligaResultado(mine, ghost, name, seeds, withPens, [pens(order)], [pens(order)])).not.toBeNull();
        // depois de a seed da disputa sair, trocar a ordem é recusado
        expect(ligaResultado(mine, ghost, name, seeds, withPens, [pens(order)], [pens(order.slice(1))])).toBeNull();
        // ordem de jogo com o 20 aberto (acréscimos) não entra
        expect(
            ligaTrechoOk(upTo20, orders, 21, LIGA_PEN_TICK, [{ tick: ft - 5, team: 0, kind: 'flyGk', on: true }]),
        ).toBe(false);
    });

    it('ordens: só do seu time, válidas e poucas', () => {
        expect(ligaOrders([{ tick: 10, team: 0, tactic: 'offensive' }])).toHaveLength(1);
        expect(ligaOrders([{ tick: 10, team: 1, tactic: 'offensive' }])).toBeNull();
        expect(ligaOrders([{ tick: -1, team: 0, tactic: 'offensive' }])).toBeNull();
        expect(ligaOrders('x')).toBeNull();
        expect(ligaOrders(Array.from({ length: 81 }, (_, i) => ({ tick: i, team: 0, tactic: 'balanced' })))).toBeNull();
    });
});
