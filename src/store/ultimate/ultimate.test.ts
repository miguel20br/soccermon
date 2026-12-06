import { describe, expect, it } from 'vitest';
import { ENGINE_VERSION, FUTSAL_5 } from '../../engine/config';
import { CROWD, clubLeader } from '../../engine/cup';
import { SPECIES } from '../../engine/data';
import { EVO_THRESHOLD } from '../../engine/evolution';
import { DEFAULT_FORMATION } from '../../engine/formations';
import { createInstance, viewInstance } from '../../engine/instance';
import { Rng } from '../../engine/rng';
import { runMatch } from '../../engine/runners/batch-runner';
import { metalOf } from '../../ui/rarity';
import {
    FICHAS,
    FIRST_STEPS,
    LEVEL_GAP,
    OBJECTIVES,
    OPEN_FICHAS,
    PACK_INTERVAL_MS,
    PACK_MAX,
    PACK_SIZE,
    PACK_START,
    PENDING_MAX,
    RIVAL_TOLERANCE,
    STARTERS,
    TEAM_SIZE,
} from './rules';
import {
    canPlay,
    fieldCaptain,
    finishMatch,
    homeTeam,
    isRepeat,
    matchRival,
    mergeUltimate,
    NO_MID_EVO,
    newUltimate,
    nextPackIn,
    openMany,
    openPack,
    packMetals,
    packsOf,
    paidLevel,
    redeem,
    refill,
    rollPack,
    setMember,
    teamAverage,
    teamStrength,
    ultimateOf,
    ultimateRival,
    ultimateRun,
} from './ultimate';

const H = PACK_INTERVAL_MS;
const T0 = 1_800_000_000_000;

describe('relógio dos pacotes (12 h, guarda até PACK_MAX em Meus pacotes)', () => {
    it(`nasce com ${PACK_START}; o relógio conta até ${PACK_MAX} e só aí para; abriu, volta a contar`, () => {
        let u = newUltimate('a', T0);
        expect(u.packs).toBe(PACK_START);
        expect(refill(u, T0 + 100 * H)).toEqual({ packs: PACK_MAX, packAt: T0 + 100 * H });
        u = openPack(u, T0)!.u;
        u = openPack(u, T0)!.u;
        expect(u.packs).toBe(0);
        expect(openPack(u, T0 + H - 1)).toBeNull();
        expect(refill(u, T0 + H - 1).packs).toBe(0);
        expect(refill(u, T0 + H).packs).toBe(1);
        expect(nextPackIn(u, T0 + H / 2)).toBe(H / 2);
        // 3 dias fora: guardou 6 (o relógio não trava a pilha antes disso)
        expect(refill(u, T0 + 3 * H)).toEqual({ packs: 3, packAt: T0 + 3 * H });
        expect(refill(u, T0 + 10 * H)).toEqual({ packs: PACK_MAX, packAt: T0 + 10 * H });
        expect(nextPackIn(u, T0 + 10 * H)).toBeNull();
    });

    it('o resto do tempo não se perde: 1 pacote em 18 h e o próximo 6 h depois', () => {
        const u = { packs: 0, packAt: T0 };
        const r = refill(u, T0 + 1.5 * H);
        expect(r).toEqual({ packs: 1, packAt: T0 + H });
        expect(nextPackIn(r, T0 + 1.5 * H)).toBe(H / 2);
    });

    it('relógio que voltou no tempo não dá nem tira pacote', () => {
        expect(refill({ packs: 1, packAt: T0 }, T0 - 5 * H)).toEqual({ packs: 1, packAt: T0 - 5 * H });
    });
});

describe('Abrir todos (openMany)', () => {
    it('abrir 4 de uma vez dá as mesmas cartas (e o mesmo save) que abrir 4 um por um', () => {
        const u = { ...newUltimate('many', T0), extraPacks: 2 };
        let one = u;
        const cards = [];
        for (let i = 0; i < 4; i++) {
            const r = openPack(one, T0)!;
            one = r.u;
            cards.push(...r.pack.cards);
        }
        const all = openMany(u, T0, 'mini');
        expect(all.packs).toHaveLength(4);
        expect(all.packs.flatMap((p) => p.cards)).toEqual(cards);
        expect(all.u).toEqual(one);
        expect(all.full).toBe(false);
        expect(openMany(u, T0, 'mini', 2).packs).toHaveLength(2);
        expect(openMany(u, T0, 'big').packs).toHaveLength(0);
    });

    it('Pendentes cheio no meio: para, guarda o resto e avisa', () => {
        // a coleção com todas as espécies: toda carta do pacote é repetida e vai pros Pendentes
        const cards = SPECIES.map((sp, i) => ({ ...createInstance(sp.id, new Rng('all', String(i))), uid: `c${i}` }));
        const pending = Array.from({ length: PENDING_MAX - 2 }, (_, i) => ({
            kind: 'card' as const,
            card: { ...cards[0], uid: `p${i}` },
        }));
        const u = { ...newUltimate('cheio', T0), cards, extraPacks: 3, pending };
        const all = openMany(u, T0, 'mini');
        expect(all.packs).toHaveLength(1);
        expect(all.full).toBe(true);
        expect(packsOf(all.u, T0, 'mini')).toBe(PACK_START + 3 - 1);
    });
});

describe('pacote Mini', () => {
    it(`piso: em ${PACK_SIZE} cartas sempre tem prata ou melhor`, () => {
        for (let i = 0; i < 400; i++) {
            const metals = packMetals(new Rng('piso', String(i)));
            expect(metals).toHaveLength(PACK_SIZE);
            expect(metals.some((m) => m !== 'bronze')).toBe(true);
        }
        // e a carta de verdade bate com o metal sorteado
        for (let i = 0; i < 60; i++) {
            const cards = rollPack({ salt: 'piso', opened: i, cards: [] });
            expect(cards.some((c) => metalOf(viewInstance(c).overall) !== 'bronze')).toBe(true);
        }
    });

    it('sem espécie repetida no pacote; os 2 pacotes iniciais montam um time sem repetir', () => {
        for (const salt of ['a', 'b', 'c', 'd', 'e', 'f']) {
            let u = newUltimate(salt, T0);
            u = openPack(u, T0)!.u;
            u = openPack(u, T0)!.u;
            expect(u.cards).toHaveLength(2 * PACK_SIZE);
            expect(new Set(u.cards.map((c) => c.speciesId)).size).toBe(2 * PACK_SIZE);
            expect(canPlay(u)).toBe(true);
            expect(u.team.order).toHaveLength(Math.min(TEAM_SIZE, 2 * PACK_SIZE));
            // capitão: o de melhor nota do 1º pacote (quem chegou primeiro); depois só muda se você trocar
            const best = Math.max(...u.cards.slice(0, PACK_SIZE).map((c) => viewInstance(c).overall));
            expect(viewInstance(u.cards.find((c) => c.uid === u.team.captainUid)!).overall).toBe(best);
        }
    });

    it('repetida não entra no Clube nem vira Ficha sozinha: fica nos Pendentes', () => {
        let u = newUltimate('rep', T0);
        const first = rollPack(u);
        // a coleção já tem as mesmas cartas (mesma espécie e edição) e o time está cheio
        u = { ...u, cards: [...first, ...rollPack({ ...u, opened: 99 })], team: { ...u.team, order: [] } };
        u.cards.push(...rollPack({ ...u, opened: 98 }));
        const res = openPack({ ...u, opened: 0 }, T0)!;
        const want = res.pack.cards.map((c) => isRepeat(u.cards, c));
        expect(res.pack.repeat).toEqual(want);
        expect(want.some(Boolean)).toBe(true);
        // o pacote aberto dá OPEN_FICHAS (+ o primeiro passo "abra o 1º pacote")
        expect(res.u.fichas).toBe(OPEN_FICHAS + FIRST_STEPS.find((f) => f.id === 'pack')!.fichas);
        expect(res.u.cards.length).toBe(u.cards.length + want.filter((r) => !r).length);
        expect(res.u.pending.map((p) => p.kind === 'card' && p.card.uid)).toEqual(
            res.pack.cards.filter((_, i) => want[i]).map((c) => c.uid),
        );
    });

    it('mesma semente, mesmo pacote', () => {
        const u = newUltimate('det', T0);
        expect(rollPack(u)).toEqual(rollPack(u));
        expect(rollPack(u)).not.toEqual(rollPack({ ...u, opened: 1 }));
    });
});

describe('time e partida', () => {
    const ready = () => {
        let u = newUltimate('time', T0);
        u = openPack(u, T0)!.u;
        return openPack(u, T0)!.u;
    };

    it('trocar com a coleção tira o capitão que saiu; trocar dentro do time só muda o lugar', () => {
        const u = ready();
        const outsider = { ...u.cards[0], uid: 'fora' };
        const cap = u.team.order.indexOf(u.team.captainUid!);
        const t = setMember(u.team, cap, outsider.uid);
        expect(t.order[cap]).toBe('fora');
        expect(t.captainUid).toBeNull();
        const swapped = setMember(u.team, 0, u.team.order[3]);
        expect(swapped.order.slice(0, 4)).toEqual([u.team.order[3], u.team.order[1], u.team.order[2], u.team.order[0]]);
        expect(swapped.captainUid).toBe(u.team.captainUid);
    });

    it('capitão no banco não conta como capitão em quadra', () => {
        const u = ready();
        expect(fieldCaptain(u.team)).toBe(u.team.captainUid);
        const cap = u.team.order.indexOf(u.team.captainUid!);
        const benched = setMember(u.team, cap, u.team.order[STARTERS]);
        expect(benched.captainUid).toBe(u.team.captainUid);
        expect(fieldCaptain(benched)).toBeNull();
    });

    it('o rival acompanha a força do seu time: mais difícil = rival mais forte', () => {
        const u = ready();
        const avg = teamStrength(homeTeam(u, 'Eu', 0));
        const avgs = (['facil', 'normal', 'dificil', 'mestre'] as const).map((lv) =>
            teamStrength(ultimateRival(u.salt, 0, lv, avg)),
        );
        expect(avgs[0]).toBeLessThanOrEqual(avgs[1]);
        expect(avgs[1]).toBeLessThanOrEqual(avgs[3]);
        expect(Math.abs(avgs[1] - avg)).toBeLessThan(Math.abs(avgs[0] - avg) + 1 + Math.abs(LEVEL_GAP.facil));
        // Difícil +4 ⇒ +5 (02/12): com o rival sem técnico, no +4 ele ficava colado no Normal (V−D −3 x +3)
        // Fácil −6 ⇒ −12 e Normal 0 ⇒ −4 (05/12, Miguel): no Normal com força igual o rival com técnico ganhava mais
        expect(LEVEL_GAP).toEqual({ facil: -12, normal: -4, dificil: 5, mestre: 8 });
        // determinístico: a mesma semente, partida e média dão o mesmo rival
        expect(ultimateRival(u.salt, 0, 'facil', avg)).toEqual(ultimateRival(u.salt, 0, 'facil', avg));
        expect(homeTeam(u, 'Eu', 0).lineup).toHaveLength(STARTERS);
    });

    it('o clube sai só entre os que chegam perto do alvo: no 1º Fácil de quem começa, o rival é mais fraco', () => {
        // antes (clube sorteado sem olhar o alvo), em 200 saves novos 22 tinham rival do Fácil com média >= a sua
        for (let i = 0; i < 40; i++) {
            let u = newUltimate(`s${i}`, T0);
            u = openPack(openPack(u, T0)!.u, T0)!.u;
            const avg = teamStrength(homeTeam(u, 'Eu', 0));
            expect(teamStrength(ultimateRival(u.salt, 0, 'facil', avg))).toBeLessThan(avg);
            for (const lv of ['normal', 'dificil', 'mestre'] as const)
                expect(
                    Math.abs(teamStrength(ultimateRival(u.salt, 0, lv, avg)) - avg - LEVEL_GAP[lv]),
                ).toBeLessThanOrEqual(RIVAL_TOLERANCE);
        }
    });

    it('a química conta na força: o mesmo time com monotipo enfrenta rival mais forte', () => {
        const water = [7, 8, 9, 54, 55, 60, 61].map((id, i) => ({
            ...createInstance(id, new Rng('mono', `${i}`)),
            uid: `w${i}`,
        }));
        const team = { lineup: water.slice(0, STARTERS), bench: water.slice(STARTERS), formation: DEFAULT_FORMATION };
        const strong = teamStrength(team);
        expect(strong).toBeGreaterThan(teamAverage(team) * 1.15);
        expect(teamStrength(ultimateRival('mono', 0, 'normal', strong))).toBeGreaterThan(
            teamStrength(ultimateRival('mono', 0, 'normal', teamAverage(team))),
        );
    });

    it('sem rival à altura o nível paga como o que ele alcança, nunca acima do escolhido', () => {
        const u = ready();
        const home = homeTeam(u, 'Eu', 0);
        const near = ultimateRival(u.salt, 0, 'normal', teamStrength(home));
        expect(paidLevel('mestre', home, near)).toBe('normal');
        expect(paidLevel('dificil', home, near)).toBe('normal');
        expect(paidLevel('normal', home, near)).toBe('normal');
        expect(paidLevel('facil', home, near)).toBe('facil');
        const strong = ultimateRival(u.salt, 0, 'mestre', teamStrength(home));
        expect(paidLevel('mestre', home, strong)).toBe('mestre');
        expect(paidLevel('normal', home, strong)).toBe('normal');
    });

    it('Fichas por nível e resultado; o mais difícil paga mais e nenhum paga zero', () => {
        for (const lv of ['facil', 'normal', 'dificil', 'mestre'] as const)
            for (const [score, outcome] of [
                [[3, 1], 'win'],
                [[2, 2], 'draw'],
                [[0, 1], 'loss'],
            ] as const) {
                const u = ready();
                const live = {
                    n: 0,
                    level: lv,
                    home: homeTeam(u, 'Eu', 0),
                    rival: ultimateRival(u.salt, 0, lv, 60),
                    orders: [],
                    tick: 0,
                    engine: ENGINE_VERSION,
                };
                const out = finishMatch({ ...u, live, fichas: 7 }, { score, shootout: null }, T0);
                // + o que os objetivos do dia pagaram (vencer 1 paga Fichas no Resgatar)
                const bonus = (out.last?.objectives ?? []).reduce(
                    (s, id) => s + OBJECTIVES.find((o) => o.id === id)!.fichas,
                    0,
                );
                // e os Primeiros passos da 1ª partida (e da 1ª vitória)
                const first = (out.last?.firsts ?? []).reduce(
                    (s, id) => s + FIRST_STEPS.find((f) => f.id === id)!.fichas,
                    0,
                );
                expect(out.fichas).toBe(7 + FICHAS[lv][outcome] + first);
                expect(redeem(out).fichas).toBe(7 + FICHAS[lv][outcome] + bonus + first);
                expect(out.last).toMatchObject({ outcome, level: lv, fichas: FICHAS[lv][outcome], seen: false });
                expect(out.live).toBeNull();
                expect(out.played).toBe(1);
                expect(FICHAS[lv][outcome]).toBeGreaterThan(0);
            }
        expect(FICHAS.facil.win).toBeLessThan(FICHAS.normal.win);
        expect(FICHAS.normal.win).toBeLessThan(FICHAS.dificil.win);
        expect(FICHAS.dificil.win).toBeLessThan(FICHAS.mestre.win);
        // sem partida aberta (apito final repetido), nada muda
        const u = ready();
        expect(finishMatch(u, { score: [5, 0], shootout: null }, T0)).toBe(u);
    });
});

describe('save', () => {
    it('fatia estragada ou ausente vira uma nova, sem derrubar o resto', () => {
        expect(ultimateOf(undefined).cards).toEqual([]);
        expect(ultimateOf('x').packs).toBe(PACK_START);
        const u = ultimateOf({ salt: 's', cards: [null, { uid: 1 }], fichas: -5, packs: 9, team: { order: ['nada'] } });
        expect(u).toMatchObject({ salt: 's', cards: [], fichas: 0, packs: PACK_MAX });
        expect(ultimateOf({ packs: 2.7 }).packs).toBe(2);
        expect(u.team.order).toEqual([]);
    });

    it('volta igual do JSON', () => {
        const u = openPack(newUltimate('json', T0), T0)!.u;
        expect(ultimateOf(JSON.parse(JSON.stringify(u)))).toEqual(u);
    });

    it('nuvem x aparelho: fica o que andou mais', () => {
        const a = newUltimate('a', T0);
        const b = openPack(newUltimate('b', T0), T0)!.u;
        expect(mergeUltimate(a, b).salt).toBe('b');
        expect(mergeUltimate(b, a).salt).toBe('b');
        expect(mergeUltimate(a, newUltimate('c', T0)).salt).toBe('a');
    });
});

describe('sem evolução no meio da partida', () => {
    // a mesma partida com a barra quase cheia: sem a trava, alguém do seu time evolui; com ela, ninguém
    it('ninguém evolui na partida do Time Ultimate (dos dois lados); a mesma barra sem a trava evolui', () => {
        let free = 0;
        for (let i = 0; i < 3; i++) {
            const u = openPack(openPack(newUltimate(`evo${i}`, T0), T0)!.u, T0)!.u;
            const home = homeTeam(u, 'Eu', 0);
            const rival = ultimateRival(u.salt, i, 'normal', teamAverage(home));
            for (const p of [...home.lineup, ...home.bench, ...rival.lineup, ...rival.bench])
                expect(p.evo).toBe(NO_MID_EVO);
            const locked = runMatch(FUTSAL_5, home, rival, `ut-evo-${i}`, { snapshots: false });
            expect(locked.events.filter((e) => e.type === 'evolve')).toEqual([]);
            const full = (ps: typeof home.lineup) => ps.map((p) => ({ ...p, evo: EVO_THRESHOLD - 0.1 }));
            const open = runMatch(FUTSAL_5, { ...home, lineup: full(home.lineup) }, rival, `ut-evo-${i}`, {
                snapshots: false,
            });
            free += open.events.filter((e) => e.type === 'evolve' && e.team === 0).length;
        }
        expect(free).toBeGreaterThan(0);
    }, 60_000);
});

describe('rival sem técnico e com torcida nas Batalhas e no Draft (opção 1, 01/12/2026)', () => {
    const u = openPack(openPack(newUltimate('rival', T0), T0)!.u, T0)!.u;
    const home = homeTeam(u, 'Eu', 0);
    const live = (rival: ReturnType<typeof ultimateRival>, gym?: string) => ({
        n: 0,
        level: 'normal' as const,
        home,
        rival,
        orders: [],
        tick: 120,
        engine: ENGINE_VERSION,
        ...(gym && { gym }),
    });
    /** A partida aberta salva, recarregada como o jogo faz (JSON da nuvem ou do aparelho), no formato da tela. */
    const reopened = (l: ReturnType<typeof live>) =>
        ultimateRun({ ultimate: ultimateOf(JSON.parse(JSON.stringify({ ...u, live: l }))) })!.opponents[0];

    it('Batalha e Draft: sem técnico, torcida 0,96; desafio de líder: o líder reagindo, sem torcida', () => {
        const battle = ultimateRival(u.salt, 0, 'normal', teamStrength(home));
        expect(battle.coach).toBeUndefined();
        expect(battle.crowd).toBe(CROWD);
        expect(matchRival(battle)).toBe(battle);
        const gym = ultimateRival(u.salt, 0, 'dificil', teamStrength(home), 'brock');
        expect(gym.coach).toBe('brock');
        expect(gym.crowd).toBeUndefined();
        expect(reopened(live(battle))).toEqual(battle);
        expect(reopened(live(gym, 'brock'))).toEqual(gym);
    });

    it('partida aberta de antes do ajuste (rival salvo sem técnico nem torcida) acaba como começou: com o técnico', () => {
        const { coach: _, crowd: __, ...old } = ultimateRival(u.salt, 0, 'normal', teamStrength(home));
        const back = reopened(live(old));
        expect(back.coach).toBe(clubLeader(old.name));
        expect(back.crowd).toBeUndefined();
        // a mesma partida que o chute de antes simulava (`cupRival(live.rival, true)`)
        expect(back).toEqual({ ...old, coach: clubLeader(old.name) });
    });
});
