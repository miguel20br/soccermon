import { describe, expect, it } from 'vitest';
import { chooseMoves } from '../engine/choose-moves';
import { FUTSAL_5 } from '../engine/config';
import { SPECIES_BY_ID } from '../engine/data';
import { aiDraftTeam, DRAFT_PICKS } from '../engine/draft';
import {
    countSpecials,
    type DuelTeamRecipe,
    teamFromRecipe,
    teamRecipe,
    validarTimeDuelo,
} from '../engine/duel-validate';
import { EVO_THRESHOLD, evolutionTarget, evolveInstance } from '../engine/evolution';
import { createInstance, viewInstance } from '../engine/instance';
import { defaultMoveset } from '../engine/moves';
import { Rng } from '../engine/rng';
import { runMatch } from '../engine/runners/batch-runner';
import type { TeamSetup } from '../engine/state';
import { duel as enDuel } from '../i18n/en/duel';
import { TRAIN_STEPS } from '../store/ultimate/rules';
import { canPlay, homeTeam, NO_MID_EVO, newUltimate, openPack } from '../store/ultimate/ultimate';
import {
    acceptTakeover,
    applyPreview,
    autoLineup,
    bestOfOf,
    blocker,
    type Ctx,
    canClaimWO,
    canUnorder,
    captainSwapOk,
    clockAdjust,
    DUEL_SHOP_LOSER,
    DUEL_SHOP_MONEY,
    type DuelBuy,
    disputaOptions,
    duelNames,
    duelOutcome,
    duelPace,
    duelTags,
    emoteAllowed,
    HALFTIME_MS,
    INTERVAL_MS,
    type Intent,
    isRoomCode,
    leadTicks,
    logVersion,
    newShared,
    ordersOf,
    type Peer,
    packOptions,
    type Role,
    reduce,
    roomCode,
    type Shared,
    seriesOf,
    tagTeam,
    teamProblems,
    tickTimers,
    trainerNames,
    utRecipe,
    WO_WAIT_MS,
} from './duel-state';
import { applyPatch, diff } from './patch';
import { buildRegistro, registroInputs } from './record';
import {
    abrir,
    baseSeedOf,
    CHAIN_LEN,
    checkReveal,
    holdTick,
    lacrar,
    makeChain,
    openedSegments,
    randomSecret,
    SEG_COUNT,
    segIdx,
    segmentOfMinute,
    segmentSeeds,
} from './seal';
import { localTransport, type NetMsg } from './transport';

const peer = (id: string): Peer => ({
    id,
    name: id,
    avatar: '',
    avatarGoogle: false,
    trainer: 'red',
    title: 'pallet',
    clubName: `${id} FC`,
    clubTag: id.slice(0, 3).toUpperCase(),
    clubColor: 0xff0000,
    engine: 1,
    app: '0.8.5',
});
const ctx = (now = 0, extra: Partial<Ctx> = {}): Ctx => ({
    now,
    present: { host: true, guest: true },
    tick: 0,
    ...extra,
});
const team = (seed: string): TeamSetup => {
    const t = aiDraftTeam(new Rng(seed, 'team'), 1);
    return { name: seed, ...t, tactic: 'balanced', color: 0xff0000, formation: '1-2-1' };
};
const H = (c: string) => c.repeat(64);

/** Sala com os dois prontos (modo à escolha). */
function lobby(mode: Shared['mode']): Shared {
    let s = newShared('ABCDEF', peer('ana'), mode, 4, 'seed-teste');
    s = reduce(s, { k: 'join', peer: peer('bia') }, 'guest', ctx());
    s = reduce(s, { k: 'ready', ready: true, commit: H('a'), specialLimit: 3 }, 'host', ctx());
    return reduce(s, { k: 'ready', ready: true, commit: H('b'), specialLimit: 3 }, 'guest', ctx());
}

/** Time pronto: os dois lacram e abrem (a sessão confere o sal; aqui é a regra do estado). */
function inMatch(): Shared {
    let s = lobby('ready');
    s = reduce(s, { k: 'choiceSeal', seal: H('1') }, 'host', ctx());
    s = reduce(s, { k: 'choiceSeal', seal: H('2') }, 'guest', ctx());
    s = reduce(s, { k: 'choiceOpen', value: teamRecipe(team('a')), salt: 'x' }, 'host', ctx());
    s = reduce(s, { k: 'choiceOpen', value: teamRecipe(team('b')), salt: 'y' }, 'guest', ctx());
    // depois do time, a mesma escalação lacrada dos drafts
    expect(s.phase).toBe('preview');
    const cfg = (r: 'host' | 'guest') => {
        const tm = s.teams[r]!;
        return {
            formation: tm.formation ?? '1-2-1',
            tactic: tm.tactic,
            order: [...tm.lineup, ...tm.bench].map((p) => p.uid),
        };
    };
    s = reduce(s, { k: 'choiceSeal', seal: H('3') }, 'host', ctx());
    s = reduce(s, { k: 'choiceSeal', seal: H('4') }, 'guest', ctx());
    s = reduce(s, { k: 'choiceOpen', value: cfg('host'), salt: 'z' }, 'host', ctx());
    return reduce(s, { k: 'choiceOpen', value: cfg('guest'), salt: 'w' }, 'guest', ctx());
}

describe('lacres (seed por trecho e por rodada)', () => {
    it('a corrente abre trecho a trecho e recusa segredo errado', async () => {
        const chain = await makeChain(randomSecret(), 5);
        expect(await checkReveal(chain[0], 1, chain[1])).toBe(true);
        expect(await checkReveal(chain[0], 3, chain[3])).toBe(true);
        expect(await checkReveal(chain[0], 2, chain[3])).toBe(false);
        expect(await checkReveal(chain[0], 1, randomSecret())).toBe(false);
    });

    it('uma corrente cobre as 7 rodadas do draft e os trechos da partida', async () => {
        const chain = await makeChain(randomSecret());
        expect(chain).toHaveLength(CHAIN_LEN + 1);
        expect(await checkReveal(chain[0], segIdx(20), chain[segIdx(20)])).toBe(true);
        expect(segIdx(0)).toBe(8);
        expect(segIdx(SEG_COUNT - 1)).toBe(CHAIN_LEN);
    });

    it('trechos do motor: 2 min de relógio (0–19) e os pênaltis (20); seed igual pros dois lados', async () => {
        expect(segmentOfMinute(0)).toBe(0);
        expect(segmentOfMinute(1.99)).toBe(0);
        expect(segmentOfMinute(2)).toBe(1);
        expect(segmentOfMinute(39.9)).toBe(19);
        expect(segmentOfMinute(40)).toBe(20);
        const h = ['a0', 'a1', 'a2'];
        const g = ['b0', 'b1'];
        expect(openedSegments(h, g)).toBe(2);
        const s1 = await segmentSeeds('SALA', h, g);
        expect(s1).toHaveLength(2);
        expect(s1).toEqual(await segmentSeeds('SALA', h, g));
        expect(s1[0]).not.toBe(s1[1]);
        const snaps = [0, 2, 4, 6].map((m, i) => ({ tick: i * 100, minute: m }));
        expect(holdTick(snaps, 2)).toBe(200);
        expect(holdTick(snaps, SEG_COUNT)).toBe(Number.POSITIVE_INFINITY);
    });

    it('lacre de escolha só abre com o mesmo valor e o mesmo sal', async () => {
        const { seal, salt } = await lacrar({ round: 2, uid: 'x' });
        expect(await abrir({ round: 2, uid: 'x' }, salt, seal)).toBe(true);
        expect(await abrir({ round: 2, uid: 'y' }, salt, seal)).toBe(false);
        expect(await abrir({ round: 2, uid: 'x' }, randomSecret(), seal)).toBe(false);
    });
});

describe('validarTimeDuelo (time pronto)', () => {
    const ok = teamRecipe(team('valido'));
    const edit = (f: (r: DuelTeamRecipe) => void) => {
        const r = structuredClone(ok);
        f(r);
        return validarTimeDuelo(r);
    };

    it('time de copa passa; receita refaz o time com os mesmos golpes', () => {
        expect(validarTimeDuelo(ok)).toEqual([]);
        const back = teamFromRecipe(ok, '~h');
        expect(back.lineup.map((p) => p.speciesId)).toEqual(ok.lineup.map((m) => m.speciesId));
        expect(back.lineup[0].level).toBe(50);
        expect(back.captainUid).toBe([...back.lineup, ...back.bench][ok.captain].uid);
    });

    it('combos de edição: shiny + Evento/Ícone/Destaque com MVP passam; nível fora da conta não', () => {
        const combo = (special: unknown, shiny = true) =>
            edit((r) => {
                r.lineup[0].shiny = shiny;
                r.lineup[0].special = special as DuelTeamRecipe['lineup'][0]['special'];
            });
        expect(combo({ kind: 'evento', type: 'Fire', level: 3 })).toEqual([]);
        expect(combo({ kind: 'evento', type: 'Fire' })).toEqual([]);
        expect(combo({ kind: 'icone', level: 3 })).toEqual([]);
        expect(combo({ kind: 'destaque', level: 3 })).toEqual([]);
        expect(combo({ kind: 'evento', type: 'Fire', level: 4 }).join()).toContain('edição');
        expect(combo({ kind: 'evento', type: 'Fire', level: 1.5 }).join()).toContain('edição');
        expect(combo({ kind: 'evento', type: 'Fire', level: '2' }).join()).toContain('edição');
        expect(combo({ kind: 'evento', type: 'Dark', level: 1 }).join()).toContain('edição');
        expect(combo({ kind: 'mega' }).join()).toContain('edição');
        // Semana Fora da Lei: a carta de lista passa; evento inventado ou misturado com tipo, não
        expect(combo({ kind: 'evento', event: 'especial', level: 2 })).toEqual([]);
        expect(combo({ kind: 'evento', event: 'natal' }).join()).toContain('edição');
        expect(combo({ kind: 'evento', event: 'especial', type: 'Fire' }).join()).toContain('edição');
        // Natal do UT: a chave do evento vem junto do tipo (Gelo); sem o tipo, não
        expect(combo({ kind: 'evento', type: 'Ice', event: 'natal-2026', level: 1 })).toEqual([]);
        expect(combo({ kind: 'evento', event: 'natal-2026' }).join()).toContain('edição');
    });

    it('save editado não passa: espécie, golpe, habilidade, item, edição, repetido, elenco', () => {
        expect(edit((r) => (r.lineup[0].speciesId = 152)).length).toBeGreaterThan(0);
        expect(edit((r) => (r.lineup[0].moves = ['hyper-beam-x'])).length).toBeGreaterThan(0);
        expect(edit((r) => (r.lineup[0].ability = 'wonder-guard')).length).toBeGreaterThan(0);
        expect(edit((r) => (r.lineup[0].item = 'master-ball')).length).toBeGreaterThan(0);
        expect(edit((r) => (r.lineup[0].special = { kind: 'destaque', level: 9 })).length).toBeGreaterThan(0);
        expect(edit((r) => (r.lineup[1] = { ...r.lineup[0] })).length).toBeGreaterThan(0);
        expect(edit((r) => r.lineup.pop()).length).toBeGreaterThan(0);
        expect(validarTimeDuelo(null)).toEqual(['time vazio']);
    });

    it('o aviso de time inválido não mostra os motivos do validador (em português) no jogo em inglês', () => {
        expect(validarTimeDuelo({ ...ok, name: 7 })).toEqual(['nome']);
        expect(enDuel.team.invalid).not.toContain('{why}');
    });

    it('capitão no banco passa (a copa deixa) e a prévia aceita deixar ele no banco', () => {
        const t = team('capitao-banco');
        const benched = { ...t, captainUid: t.bench[0].uid };
        const r = teamRecipe(benched);
        expect(r.captain).toBe(5);
        expect(validarTimeDuelo(r)).toEqual([]);
        const back = teamFromRecipe(r, '~h');
        expect(back.captainUid).toBe(back.bench[0].uid);
        const order = [...back.lineup, ...back.bench].map((p) => p.uid);
        const applied = applyPreview(back, { formation: back.formation ?? '1-2-1', tactic: 'balanced', order });
        expect(applied?.captainUid).toBe(back.bench[0].uid);
        expect(edit((x) => (x.captain = 7)).length).toBeGreaterThan(0);
    });

    it('melhor de 3: capitão novo só do 2º jogo em diante (pedido do Davi)', () => {
        const t = tagTeam(team('capitao-md3'), 'host');
        const order = [...t.lineup, ...t.bench].map((p) => p.uid);
        const cfg = { formation: t.formation ?? '1-2-1', tactic: 'balanced' as const, order, captain: t.lineup[3].uid };
        // 1 jogo, ou o 1º jogo da série: o capitão é o do draft
        expect(captainSwapOk({ bestOf: undefined, series: undefined })).toBe(false);
        expect(captainSwapOk({ bestOf: 3, series: [] })).toBe(false);
        expect(applyPreview(t, cfg, false)).toBeNull();
        // 2º jogo: troca; sem o campo fica o de antes; uid de fora do time não passa
        const g2 = captainSwapOk({ bestOf: 3, series: [{} as never] });
        expect(g2).toBe(true);
        expect(applyPreview(t, cfg, g2)?.captainUid).toBe(t.lineup[3].uid);
        expect(applyPreview(t, { ...cfg, captain: undefined }, g2)?.captainUid).toBe(t.captainUid);
        expect(applyPreview(t, { ...cfg, captain: 'nao-existe' }, g2)).toBeNull();
    });

    it('carta que evoluiu na copa leva o bônus de evolução pro duelo (carta = campo)', () => {
        const t = team('evoluiu-2');
        const charizard = { ...createInstance(6, new Rng('evoluiu', 'x')), evolved: 2 };
        expect([...t.lineup, ...t.bench].some((p) => p.speciesId === 6)).toBe(false);
        const r = teamRecipe({ ...t, lineup: [charizard, ...t.lineup.slice(1)] });
        expect(validarTimeDuelo(r)).toEqual([]);
        const back = teamFromRecipe(r, '~h').lineup[0];
        expect(viewInstance(back).overall).toBe(viewInstance(charizard).overall);
        // mais evoluções do que a linha deixa: save editado
        expect(edit((x) => (x.lineup[0] = { ...r.lineup[0], evolved: 3 })).length).toBeGreaterThan(0);
        expect(edit((x) => (x.lineup[0] = { ...r.lineup[0], speciesId: 4, evolved: 1 })).length).toBeGreaterThan(0);
    });

    it('espécie repetida só vale quando a cópia a mais evoluiu (Charmander que virou o Charmeleon do time)', () => {
        const t = team('evoluiu-2');
        const rng = new Rng('repetida', 'x');
        const drafted = createInstance(5, rng);
        const grown = { ...createInstance(5, rng), evolved: 1 };
        const r = teamRecipe({ ...t, lineup: [drafted, grown, ...t.lineup.slice(2)] });
        expect(validarTimeDuelo(r)).toEqual([]);
        const twice = teamRecipe({ ...t, lineup: [drafted, { ...grown, evolved: 0 }, ...t.lineup.slice(2)] });
        expect(validarTimeDuelo(twice)).toContain('espécie repetida');
    });

    it('barra de evolução abaixo do limiar (com 60 ele evoluía na primeira bola parada)', () => {
        expect(edit((r) => (r.lineup[0].evo = 60)).length).toBeGreaterThan(0);
        expect(edit((r) => (r.lineup[0].evo = EVO_THRESHOLD)).length).toBeGreaterThan(0);
        expect(edit((r) => (r.lineup[0].evo = EVO_THRESHOLD - 1))).toEqual([]);
        // a copa pode guardar um pouco acima (limiar no fim da partida, sem bola parada): a receita leva abaixo
        const t = team('evo');
        const r = teamRecipe({ ...t, lineup: t.lineup.map((p, i) => (i ? p : { ...p, evo: EVO_THRESHOLD + 2 })) });
        expect(r.lineup[0].evo).toBeLessThan(EVO_THRESHOLD);
        expect(validarTimeDuelo(r)).toEqual([]);
    });

    it('Eevee vira a mesma Eeveelution que a carta mostra, em qualquer vaga e lado (achado M-04)', () => {
        const t = team('eevee');
        const eevee = { ...createInstance(133, new Rng('eevee', 'x')), uid: '133-carta' };
        const shown = evolutionTarget(133, eevee.uid);
        const into = new Set<number | null>();
        for (let slot = 0; slot < 5; slot++) {
            const lineup = t.lineup.map((p, i) => (i === slot ? eevee : p));
            for (const side of ['~h', '~g']) {
                const back = teamFromRecipe(teamRecipe({ ...t, lineup }), side).lineup[slot];
                into.add(evolutionTarget(back.speciesId, back.uid));
            }
        }
        expect([...into]).toEqual([shown]);
        // uid repetido ou estranho na receita: cai na vaga (cada carta com uid próprio)
        const r = teamRecipe({ ...t, lineup: [eevee, { ...t.lineup[1], uid: '133-carta' }, ...t.lineup.slice(2)] });
        const uids = teamFromRecipe({ ...r, bench: [{ ...r.bench[0], uid: 'x y' }] }, '~h').lineup.map((p) => p.uid);
        expect(new Set(uids).size).toBe(5);
    });

    it('golpe escolhido não some quando a carta evolui no Duelo e na Liga (achado M-03)', () => {
        const t = team('picked');
        const charm = createInstance(4, new Rng('picked', 'x'));
        const sp = SPECIES_BY_ID.get(4)!;
        const extra = sp.learnset.find((m) => !charm.moves.includes(m) && SPECIES_BY_ID.get(5)!.learnset.includes(m))!;
        const chosen = chooseMoves(charm, [...charm.moves.slice(0, -1), extra])!;
        expect(chosen.picked).toEqual([extra]);
        const r = teamRecipe({ ...t, lineup: [chosen, ...t.lineup.slice(1)] });
        expect(validarTimeDuelo(r)).toEqual([]);
        const back = teamFromRecipe(r, '~h').lineup[0];
        // na copa a evolução mantém o escolhido; pela receita também
        expect(evolveInstance(chosen, 5).moves).toContain(extra);
        expect(evolveInstance(back, 5).moves).toContain(extra);
        expect(edit((x) => (x.lineup[0] = { ...r.lineup[0], picked: ['tackle-x'] }))).toContain('#1: golpe escolhido');
    });

    describe('time impossível (achado M-02: o Duelo e a Liga aceitaram 7 Eviolite e 7 Dragonite)', () => {
        const mon = (id: number, extra: Partial<DuelTeamRecipe['lineup'][0]> = {}) => {
            const sp = SPECIES_BY_ID.get(id)!;
            return { speciesId: id, moves: [...defaultMoveset(sp)], ability: sp.abilities[0], shiny: false, ...extra };
        };
        const of = (cards: DuelTeamRecipe['lineup']): DuelTeamRecipe => ({
            ...ok,
            lineup: cards.slice(0, 5),
            bench: cards.slice(5),
            captain: 0,
            cornerTaker: -1,
        });
        const sete = [93, 64, 148, 75, 67, 2, 117];

        it('item repetido: até 2 (o saque da Rocket pode repetir um), 7 Eviolite não', () => {
            expect(validarTimeDuelo(of(sete.map((id) => mon(id, { item: 'eviolite' }))))).toContain('item repetido');
            const dois = sete.map((id, i) => mon(id, i < 2 ? { item: 'eviolite' } : {}));
            expect(validarTimeDuelo(of(dois))).toEqual([]);
        });

        it('cópias da mesma linha: no máximo uma por espécie dela (3 Dragonite passam, 4 não)', () => {
            const dnite = () => mon(149, { evolved: 2, evolvedFrom: [147, 148] });
            expect(validarTimeDuelo(of(Array.from({ length: 7 }, dnite)))).toContain('cópias da mesma linha');
            const three = [dnite(), dnite(), dnite(), ...[93, 64, 75, 67].map((id) => mon(id))];
            expect(validarTimeDuelo(of(three))).toEqual([]);
            const four = [dnite(), dnite(), dnite(), dnite(), ...[93, 64, 75].map((id) => mon(id))];
            expect(validarTimeDuelo(of(four))).toContain('cópias da mesma linha');
        });

        it('MT: só golpe que a carta tem, sem repetir, até 3', () => {
            const sp = SPECIES_BY_ID.get(93)!;
            const extra = sp.learnset.find((x) => !defaultMoveset(sp).includes(x))!;
            const moves = [...defaultMoveset(sp)];
            const base = sete.map((id) => mon(id));
            const withTaught = (taught: string[], mv = moves) =>
                of([{ ...base[0], moves: mv, taught }, ...base.slice(1)]);
            expect(validarTimeDuelo(withTaught([extra]))).toContain('#1: MT');
            const ensinado = [...moves.slice(0, 3), extra];
            expect(validarTimeDuelo(withTaught([extra], ensinado))).toEqual([]);
            expect(validarTimeDuelo(withTaught([extra, extra], ensinado))).toContain('#1: MT');
            expect(validarTimeDuelo(withTaught(ensinado, ensinado))).toContain('#1: MT');
        });

        it('barras de evolução: 13,9 em todas não; três quase cheias passam', () => {
            const cheia = EVO_THRESHOLD - 0.1;
            expect(validarTimeDuelo(of(sete.map((id) => mon(id, { evo: cheia }))))).toContain('barras de evolução');
            expect(validarTimeDuelo(of(sete.map((id, i) => mon(id, i < 3 ? { evo: cheia } : {}))))).toEqual([]);
            // quem não evolui mais (Dragonite) pode ter a barra que for: ela não faz nada
            const finais = [149, 130, 6, 9, 3, 65, 94].map((id) => mon(id, { evo: cheia }));
            expect(
                validarTimeDuelo(
                    of(finais.map((m) => ({ ...m, ability: SPECIES_BY_ID.get(m.speciesId)!.abilities[0] }))),
                ),
            ).toEqual([]);
        });
    });
});

describe('limite de cartas especiais (regra da sala no Time pronto)', () => {
    const base = teamRecipe(team('especiais'));
    const withSpecials = (n: number): DuelTeamRecipe => {
        const r = structuredClone(base);
        [...r.lineup, ...r.bench].forEach((m, i) => {
            m.shiny = false;
            m.special = i < n ? { kind: 'destaque', level: 1 } : null;
        });
        return r;
    };

    it('conta Shiny, Destaque, Ícone e Evento; nenhuma, até 3 e livre', () => {
        const four = withSpecials(4);
        four.bench[1].special = null;
        four.bench[1].shiny = true;
        expect(countSpecials(four)).toBe(5);
        expect(validarTimeDuelo(withSpecials(0), 0)).toEqual([]);
        expect(validarTimeDuelo(withSpecials(1), 0).join()).toContain('cartas especiais: 1');
        expect(validarTimeDuelo(withSpecials(3), 3)).toEqual([]);
        expect(validarTimeDuelo(withSpecials(4), 3).join()).toContain('cartas especiais: 4 (a sala deixa 3)');
        expect(validarTimeDuelo(withSpecials(7), null)).toEqual([]);
    });

    it('a sala recusa time acima do limite e o pronto com outra regra na tela', () => {
        let s = newShared('ABCDEF', peer('ana'), 'ready', 4, 'x', 0);
        s = reduce(s, { k: 'join', peer: peer('bia') }, 'guest', ctx());
        // o convidado viu "até 3" (sala antiga, jogo diferente): não vale
        expect(reduce(s, { k: 'ready', ready: true, commit: H('b'), specialLimit: 3 }, 'guest', ctx())).toBe(s);
        s = reduce(s, { k: 'ready', ready: true, commit: H('a'), specialLimit: 0 }, 'host', ctx());
        s = reduce(s, { k: 'ready', ready: true, commit: H('b'), specialLimit: 0 }, 'guest', ctx());
        expect(s.phase).toBe('team');
        s = reduce(s, { k: 'choiceSeal', seal: H('1') }, 'host', ctx());
        s = reduce(s, { k: 'choiceSeal', seal: H('2') }, 'guest', ctx());
        expect(reduce(s, { k: 'choiceOpen', value: withSpecials(1), salt: 'x' }, 'host', ctx())).toBe(s);
        expect(
            reduce(s, { k: 'choiceOpen', value: withSpecials(0), salt: 'x' }, 'host', ctx()).choice?.opened.host,
        ).toBe(true);
    });

    it('a regra entra no registro do duelo', () => {
        const s = newShared('ABCDEF', peer('ana'), 'ready', 4, 'x', null);
        expect(s.specialLimit).toBeNull();
        expect(
            buildRegistro({ ...s, teams: { host: team('a'), guest: team('b') } }, 1, '0.8.5').specialLimit,
        ).toBeNull();
    });
});

describe('sala', () => {
    it('código fácil de ditar', () => {
        const c = roomCode((n) => Math.floor(Math.random() * n));
        expect(isRoomCode(c)).toBe(true);
        expect(isRoomCode('ABC10O')).toBe(false);
    });

    it('versões diferentes: os dois prontos e não começa', () => {
        let s = newShared('ABCDEF', peer('ana'), 'ready', 4, 'x');
        s = reduce(s, { k: 'join', peer: { ...peer('bia'), engine: 2 } }, 'guest', ctx());
        s = reduce(s, { k: 'ready', ready: true, commit: H('a'), specialLimit: 3 }, 'host', ctx());
        s = reduce(s, { k: 'ready', ready: true, commit: H('b'), specialLimit: 3 }, 'guest', ctx());
        expect(s.phase).toBe('lobby');
    });

    it('mensagem inválida é ignorada: pronto sem lacre, terceiro com outro id, lixo', () => {
        let s = newShared('ABCDEF', peer('ana'), 'ready', 4, 'x');
        s = reduce(s, { k: 'join', peer: peer('bia') }, 'guest', ctx());
        expect(reduce(s, { k: 'ready', ready: true }, 'guest', ctx())).toBe(s);
        expect(reduce(s, { k: 'join', peer: peer('caio') }, 'guest', ctx())).toBe(s);
        expect(reduce(s, null as unknown as Intent, 'guest', ctx())).toBe(s);
        expect(reduce(s, { k: 'nada' } as unknown as Intent, 'guest', ctx())).toBe(s);
    });

    it('time pronto: só abre depois que os dois lacraram; time inválido não entra; uids separados por lado', () => {
        let s = lobby('ready');
        expect(s.phase).toBe('team');
        s = reduce(s, { k: 'choiceSeal', seal: H('1') }, 'host', ctx());
        // o outro ainda não lacrou: abrir agora não vale (ninguém escolhe vendo o time do outro)
        expect(reduce(s, { k: 'choiceOpen', value: teamRecipe(team('a')), salt: 'x' }, 'host', ctx())).toBe(s);
        s = reduce(s, { k: 'choiceSeal', seal: H('2') }, 'guest', ctx());
        const b = teamRecipe(team('b'));
        expect(
            reduce(s, { k: 'choiceOpen', value: { ...b, lineup: b.lineup.slice(0, 4) }, salt: 'y' }, 'guest', ctx()),
        ).toBe(s);
        const m = inMatch();
        expect(m.phase).toBe('match');
        expect(m.teams.host?.lineup[0].uid.endsWith('~h')).toBe(true);
        expect(m.teams.guest?.lineup[0].uid.endsWith('~g')).toBe(true);
    });
});

describe('log de ordens', () => {
    const tactic = (t: 'offensive' | 'defensive' | 'counter' | 'balanced', seq: number, tick = 0): Intent => ({
        k: 'order',
        order: { kind: 'tactic', tactic: t },
        tick,
        seq,
    });

    it('o host só põe o tick: seq é de quem mandou, repetida não entra, e o motor ordena por (tick, time, seq)', () => {
        let s = inMatch();
        s = reduce(s, tactic('offensive', 1, 100), 'guest', ctx(0, { tick: 120 }));
        expect(s.log[0]).toMatchObject({ team: 1, tactic: 'offensive', seq: 1, tick: 120 + leadTicks(4) });
        // a mesma ordem chegando de novo (reenvio) não duplica
        expect(reduce(s, tactic('offensive', 1, 100), 'guest', ctx(0, { tick: 130 }))).toBe(s);
        s = reduce(s, tactic('defensive', 1), 'host', ctx(0, { tick: 10 }));
        expect(s.log[1]).toMatchObject({ team: 0, seq: 1 });
        expect(s.log[1].tick).toBe(s.log[0].tick + 1);
        expect(ordersOf([s.log[1], s.log[0]]).map((o) => o.team)).toEqual([1, 0]);
    });

    it('tática sem limite pros dois, e a mesma tática de agora não entra', () => {
        let s = inMatch();
        expect(reduce(s, tactic('balanced', 1), 'guest', ctx())).toBe(s);
        s = reduce(s, tactic('offensive', 1), 'guest', ctx(0, { tick: 100 }));
        s = reduce(s, tactic('defensive', 2), 'guest', ctx(0, { tick: 900 }));
        s = reduce(s, tactic('counter', 3), 'guest', ctx(0, { tick: 1000 }));
        s = reduce(s, tactic('balanced', 4), 'guest', ctx(0, { tick: 1100 }));
        expect(s.log.filter((o) => o.team === 1)).toHaveLength(4);
        expect(reduce(s, tactic('balanced', 5), 'guest', ctx(0, { tick: 1200 }))).toBe(s);
    });

    it('troca: só quem está em quadra sai, só quem está no banco entra, e no intervalo vale no tick seguinte', () => {
        let s = inMatch();
        const t = s.teams.host!;
        const sub = (outUid: string, inUid: string, seq: number, ht = false): Intent => ({
            k: 'order',
            order: { kind: 'sub', outUid, inUid },
            tick: 0,
            seq,
            ht,
        });
        expect(reduce(s, sub(t.bench[0].uid, t.bench[1].uid, 1), 'host', ctx())).toBe(s);
        s = reduce(s, sub(t.lineup[2].uid, t.bench[0].uid, 1, true), 'host', ctx(0, { tick: 3600, htTick: 3600 }));
        expect(s.log[0].tick).toBe(3601);
        expect(reduce(s, sub(t.lineup[2].uid, t.bench[1].uid, 2), 'host', ctx())).toBe(s);
        expect(reduce(s, sub(t.lineup[3].uid, t.bench[0].uid, 2), 'host', ctx())).toBe(s);
        s = reduce(s, sub(t.bench[0].uid, t.bench[1].uid, 2), 'host', ctx(0, { tick: 4000 }));
        expect(s.log).toHaveLength(2);
    });

    it('troca do intervalo que chega com o 2º tempo já andando não é carimbada no passado', () => {
        const s: Shared = {
            ...inMatch(),
            halftime: { until: 0, ready: { host: true, guest: true } },
            secondHalf: true,
        };
        const t = s.teams.host!;
        const late: Intent = {
            k: 'order',
            order: { kind: 'sub', outUid: t.lineup[2].uid, inUid: t.bench[0].uid },
            tick: 0,
            seq: 1,
            ht: true,
        };
        const out = reduce(s, late, 'host', ctx(0, { tick: 3900, htTick: 3600 }));
        expect(out.log[0].tick).toBeGreaterThan(3900);
    });

    it('beira da quadra: só com o experimento do host ligado na sala, sem grito, pênaltis só com quem é do time', () => {
        const max = (seq: number): Intent => ({ k: 'order', order: { kind: 'max' }, tick: 0, seq });
        const off = inMatch();
        expect(reduce(off, max(1), 'host', ctx())).toBe(off);
        let s: Shared = { ...inMatch(), agency: true };
        // o grito saiu (21/10/2026): o pedido de uma tela antiga não entra no log
        const shout = { k: 'order', order: { kind: 'shout', shout: 'attack' }, tick: 0, seq: 1 } as unknown as Intent;
        expect(reduce(s, shout, 'guest', ctx(0, { tick: 600 }))).toBe(s);
        s = reduce(s, max(1), 'guest', ctx(0, { tick: 600 }));
        expect(s.log[0]).toMatchObject({ team: 1, kind: 'max', seq: 1 });
        // golpe máximo em 3 níveis: a nota do toque vai carimbada; nota inválida não entra
        const graded = (q: number, seq: number) =>
            ({ k: 'order', order: { kind: 'max', q }, tick: 0, seq }) as unknown as Intent;
        const withQ = reduce(s, graded(2, 2), 'guest', ctx(0, { tick: 700 }));
        expect(withQ.log.at(-1)).toMatchObject({ kind: 'max', q: 2, seq: 2 });
        expect(reduce(s, graded(7, 2), 'guest', ctx(0, { tick: 700 })).log).toEqual(s.log);
        const mine = s.teams.guest!.lineup.map((p) => p.uid);
        const theirs = s.teams.host!.lineup.map((p) => p.uid);
        const pens = (order: string[], seq: number): Intent => ({
            k: 'order',
            order: { kind: 'penalties', order },
            tick: 0,
            seq,
        });
        expect(reduce(s, pens(theirs, 5), 'guest', ctx(0, { tick: 3000 }))).toBe(s);
        s = reduce(s, pens([mine[3], mine[1]], 5), 'guest', ctx(0, { tick: 3000 }));
        expect(s.log.at(-1)).toMatchObject({ kind: 'penalties', order: [mine[3], mine[1]] });
        s = reduce(
            s,
            { k: 'order', order: { kind: 'flyGk', on: true }, tick: 0, seq: 1 },
            'host',
            ctx(0, { tick: 3100 }),
        );
        expect(s.log.at(-1)).toMatchObject({ team: 0, kind: 'flyGk', on: true });
        // o convidado não liga nem desliga o experimento quando assume a sala
        expect(acceptTakeover(s, { ...s, rev: s.rev + 1 }, 0)).toBe(true);
        expect(acceptTakeover(s, { ...s, rev: s.rev + 1, agency: false }, 0)).toBe(false);
        expect(acceptTakeover(s, { ...s, rev: s.rev + 1, duration: 'short' }, 0)).toBe(false);
    });
});

describe('pronto que dá pra desfazer (escolha do time, escalação, intervalo)', () => {
    it('escolha: desfaz só o próprio lacre e só antes de o rival lacrar; depois lacra de novo', () => {
        let s = lobby('ready');
        s = reduce(s, { k: 'choiceSeal', seal: H('1') }, 'host', ctx());
        // o lacre de outro (reenvio velho) ou o do rival não sai
        expect(reduce(s, { k: 'choiceUnseal', seal: H('9') }, 'host', ctx())).toBe(s);
        expect(reduce(s, { k: 'choiceUnseal', seal: H('1') }, 'guest', ctx())).toBe(s);
        const undone = reduce(s, { k: 'choiceUnseal', seal: H('1') }, 'host', ctx());
        expect(undone.choice?.seal.host).toBeNull();
        expect(undone.rev).toBe(s.rev + 1);
        const again = reduce(undone, { k: 'choiceSeal', seal: H('3') }, 'host', ctx());
        expect(again.choice?.seal.host).toBe(H('3'));
        // os dois lacrados: a fase já anda, desfazer não vale
        const both = reduce(again, { k: 'choiceSeal', seal: H('2') }, 'guest', ctx());
        expect(reduce(both, { k: 'choiceUnseal', seal: H('3') }, 'host', ctx())).toBe(both);
    });

    it('corrida: o pronto do rival chega antes do desfazer, o host fica com o lacre de antes', () => {
        let s = lobby('ready');
        s = reduce(s, { k: 'choiceSeal', seal: H('1') }, 'host', ctx());
        s = reduce(s, { k: 'choiceSeal', seal: H('2') }, 'guest', ctx());
        const late = reduce(s, { k: 'choiceUnseal', seal: H('1') }, 'host', ctx());
        expect(late).toBe(s);
        expect(late.choice?.seal).toEqual({ host: H('1'), guest: H('2') });
        // e o contrário: o desfazer chega antes, o pronto do rival entra e a fase espera o meu lacre novo
        let t = lobby('ready');
        t = reduce(t, { k: 'choiceSeal', seal: H('1') }, 'host', ctx());
        t = reduce(t, { k: 'choiceUnseal', seal: H('1') }, 'host', ctx());
        t = reduce(t, { k: 'choiceSeal', seal: H('2') }, 'guest', ctx());
        expect(t.choice?.seal).toEqual({ host: null, guest: H('2') });
        expect(t.phase).toBe('team');
    });

    it('escalação: depois do tempo acabar não desfaz (vale o que está lá)', () => {
        let s = inMatch();
        // volta pra uma escalação aberta com 30 s
        s = {
            ...s,
            phase: 'preview',
            choice: { seal: { host: H('5'), guest: null }, opened: { host: false, guest: false }, until: 30_000 },
        };
        expect(reduce(s, { k: 'choiceUnseal', seal: H('5') }, 'host', ctx(29_000)).choice?.seal.host).toBeNull();
        expect(reduce(s, { k: 'choiceUnseal', seal: H('5') }, 'host', ctx(30_000))).toBe(s);
    });

    it('intervalo: tira o pronto enquanto o rival não deu; com os dois prontos ou no 2º tempo, não', () => {
        let s = inMatch();
        s = reduce(s, { k: 'atHalftime' }, 'host', ctx(1000));
        s = reduce(s, { k: 'htReady' }, 'guest', ctx(1500));
        expect(s.halftime?.ready.guest).toBe(true);
        const off = reduce(s, { k: 'htReady', ready: false }, 'guest', ctx(1600));
        expect(off.halftime?.ready.guest).toBe(false);
        // repetido não sobe o rev
        expect(reduce(off, { k: 'htReady', ready: false }, 'guest', ctx(1700))).toBe(off);
        // o rival deu pronto antes do desfazer chegar: o host decide pelo que chegou primeiro
        const both = reduce(s, { k: 'htReady' }, 'host', ctx(1650));
        expect(reduce(both, { k: 'htReady', ready: false }, 'guest', ctx(1700))).toBe(both);
        expect(tickTimers(both, ctx(1800)).secondHalf).toBe(true);
        // sem o pronto, o tempo acaba do mesmo jeito
        expect(tickTimers(off, ctx(1000 + HALFTIME_MS)).secondHalf).toBe(true);
        const second = tickTimers(both, ctx(1800));
        expect(reduce(second, { k: 'htReady', ready: false }, 'host', ctx(1900))).toBe(second);
    });

    it('intervalo: várias trocas, desfazer cada uma (o seq desfeito não volta) e a partida fica igual à sem ela', () => {
        let s = inMatch();
        const home = s.teams.host!;
        const away = s.teams.guest!;
        // o tick do intervalo de verdade (a tela para nele)
        const HT = runMatch(FUTSAL_5, home, away, 'base').events.find((e) => e.type === 'halftime')!.tick;
        s = reduce(s, { k: 'atHalftime' }, 'host', ctx(1000));
        const t = s.teams.host!;
        const sub = (outUid: string, inUid: string, seq: number): Intent => ({
            k: 'order',
            order: { kind: 'sub', outUid, inUid },
            tick: HT,
            seq,
            ht: true,
        });
        const c = ctx(1100, { tick: HT, htTick: HT });
        const v0 = logVersion(s);
        s = reduce(s, sub(t.lineup[2].uid, t.bench[0].uid, 1), 'host', c);
        s = reduce(s, sub(t.lineup[3].uid, t.bench[1].uid, 2), 'host', c);
        expect(s.log.map((o) => o.tick)).toEqual([HT + 1, HT + 2]);
        const withBoth = s;
        // desfaz a 1ª: sai do log, a versão do log sobe (a tela resimula) e o reenvio dela não entra de novo
        expect(canUnorder(s, 'host', 1, HT)).toBe(true);
        expect(canUnorder(s, 'guest', 1, HT)).toBe(false);
        s = reduce(s, { k: 'unorder', seq: 1 }, 'host', c);
        expect(s.log.map((o) => o.seq)).toEqual([2]);
        expect(logVersion(s)).toBeGreaterThan(logVersion(withBoth));
        expect(logVersion(withBoth)).toBeGreaterThan(v0);
        expect(reduce(s, sub(t.lineup[2].uid, t.bench[0].uid, 1), 'host', c)).toBe(s);
        expect(reduce(s, { k: 'unorder', seq: 1 }, 'host', c)).toBe(s);
        // o reserva volta pro banco: outra troca com ele vale (seq novo)
        s = reduce(s, sub(t.lineup[4].uid, t.bench[0].uid, 3), 'host', c);
        expect(s.log.map((o) => o.seq)).toEqual([2, 3]);
        // com o pronto dado não desfaz; tirando o pronto, desfaz
        const ready = reduce(s, { k: 'htReady' }, 'host', c);
        expect(reduce(ready, { k: 'unorder', seq: 3 }, 'host', c)).toBe(ready);
        // as duas trocas entram no vestiário (antes da saída de bola do 2º tempo)
        const m = runMatch(FUTSAL_5, home, away, 'base', { orders: ordersOf(s.log) });
        const ht = m.events.find((e) => e.type === 'halftime')!.tick;
        const ko = m.events.find((e) => e.type === 'kickoff' && e.tick > ht)!.tick;
        const subs = m.events.filter((e) => e.type === 'sub' && e.team === 0);
        expect(subs.map((e) => e.type === 'sub' && e.inUid)).toEqual([t.bench[1].uid, t.bench[0].uid]);
        expect(subs.every((e) => e.tick > ht && e.tick <= ko)).toBe(true);
        // troca desfeita = troca que nunca existiu
        const never = runMatch(FUTSAL_5, home, away, 'base', {
            orders: ordersOf(s.log.filter((o) => o.seq !== 3)),
        });
        const undoneLast = reduce(s, { k: 'unorder', seq: 3 }, 'host', c);
        const viaUndo = runMatch(FUTSAL_5, home, away, 'base', { orders: ordersOf(undoneLast.log) });
        expect(viaUndo.events).toEqual(never.events);
    });

    it('troca do 1º tempo que já aconteceu não desfaz; ordem do intervalo que chega no 2º tempo vale ao vivo', () => {
        const HT = 3600;
        let s = inMatch();
        const t = s.teams.host!;
        s = reduce(
            s,
            { k: 'order', order: { kind: 'sub', outUid: t.lineup[2].uid, inUid: t.bench[0].uid }, tick: 100, seq: 1 },
            'host',
            ctx(0, { tick: 100 }),
        );
        s = reduce(s, { k: 'atHalftime' }, 'host', ctx(1000));
        expect(canUnorder(s, 'host', 1, HT)).toBe(false);
        s = reduce(s, { k: 'htReady' }, 'host', ctx(1100));
        s = reduce(s, { k: 'htReady' }, 'guest', ctx(1100));
        s = tickTimers(s, ctx(1200));
        expect(s.secondHalf).toBe(true);
        s = reduce(
            s,
            {
                k: 'order',
                order: { kind: 'sub', outUid: t.lineup[3].uid, inUid: t.bench[1].uid },
                tick: HT,
                seq: 2,
                ht: true,
            },
            'host',
            ctx(1300, { tick: HT + 50, htTick: HT }),
        );
        expect(s.log.at(-1)?.tick).toBe(HT + 50 + leadTicks(4));
    });

    it('o host que volta não aceita troca desfeita do host feita pelo convidado', () => {
        const s = inMatch();
        expect(acceptTakeover(s, { ...s, rev: s.rev + 1, voided: { host: [1] } }, 0)).toBe(false);
        expect(acceptTakeover(s, { ...s, rev: s.rev + 1, voided: { guest: [1] } }, 0)).toBe(true);
    });
});

describe('intervalo, velocidade, W.O. e dessincronização', () => {
    it('intervalo acaba com os dois prontos, com quem está fora, ou no tempo', () => {
        let s = inMatch();
        s = reduce(s, { k: 'atHalftime' }, 'host', ctx(1000));
        expect(s.halftime?.until).toBe(1000 + HALFTIME_MS);
        s = reduce(s, { k: 'htReady' }, 'host', ctx(2000));
        expect(tickTimers(s, ctx(3000)).secondHalf).toBe(false);
        expect(tickTimers(s, ctx(3000, { present: { host: true, guest: false } })).secondHalf).toBe(true);
        expect(tickTimers(s, ctx(1000 + HALFTIME_MS)).secondHalf).toBe(true);
    });

    it('pedido de velocidade: aceito troca, sem resposta em 5 s fica como está', () => {
        let s = inMatch();
        s = reduce(s, { k: 'speed', speed: 8 }, 'guest', ctx(0));
        expect(s.speedAsk).toMatchObject({ by: 'guest', speed: 8 });
        expect(reduce(s, { k: 'speedAnswer', yes: true }, 'guest', ctx(1))).toBe(s);
        expect(reduce(s, { k: 'speedAnswer', yes: true }, 'host', ctx(1)).speed).toBe(8);
        const late = tickTimers(s, ctx(5000));
        expect(late.speedAsk).toBeUndefined();
        expect(late.speed).toBe(4);
    });

    it('quem não abre o trecho seguinte trava a sala; W.O. só pelo botão de quem ficou, depois de 60 s', () => {
        let s = inMatch();
        const k0 = s.kickoffAt ?? 0;
        s = reduce(s, { k: 'reveal', seg: 0, x: H('1') }, 'host', ctx(k0));
        s = reduce(s, { k: 'reveal', seg: 0, x: H('2') }, 'guest', ctx(k0));
        s = reduce(s, { k: 'reveal', seg: 1, x: H('3') }, 'host', ctx(k0));
        // tela no meio do trecho 0: não trava
        expect(blocker(s, { now: k0 + 9000, atHold: false })).toBeNull();
        // chegou no fim do trecho 0 sem o convidado abrir o 1
        s = tickTimers(s, ctx(k0 + 9000, { atHold: true }));
        expect(s.waitFor).toBe('guest');
        expect(s.waitSince).toBe(k0 + 9000);
        // nunca automático
        expect(tickTimers(s, ctx(k0 + 9000 + WO_WAIT_MS * 3, { atHold: true })).phase).toBe('match');
        expect(reduce(s, { k: 'claimWO' }, 'host', ctx(k0 + 9000 + WO_WAIT_MS - 1))).toBe(s);
        // quem está travando não pede W.O. contra o outro
        expect(canClaimWO(s, 'guest', k0 + 9000 + WO_WAIT_MS)).toBe(false);
        const wo = reduce(s, { k: 'claimWO' }, 'host', ctx(k0 + 9000 + WO_WAIT_MS));
        expect(wo.result).toMatchObject({ winner: 'host', wo: true });
        // voltou e abriu a tempo: a espera some
        const back = reduce(s, { k: 'reveal', seg: 1, x: H('4') }, 'guest', ctx(k0 + 9500));
        expect(tickTimers(back, ctx(k0 + 9600, { atHold: false })).waitFor).toBeUndefined();
    });

    it('hash diferente em 2 trechos seguidos anula a partida em vez de seguir com placares diferentes', () => {
        let s = inMatch();
        s = reduce(s, { k: 'reveal', seg: 2, x: H('1'), hash: 'aaa' }, 'host', ctx());
        expect(reduce(s, { k: 'reveal', seg: 2, x: H('2'), hash: 'aaa' }, 'guest', ctx()).phase).toBe('match');
        s = reduce(s, { k: 'reveal', seg: 2, x: H('2'), hash: 'bbb' }, 'guest', ctx());
        expect(s.phase).toBe('match');
        s = reduce(s, { k: 'reveal', seg: 3, x: H('3'), hash: 'ccc' }, 'host', ctx());
        const bad = reduce(s, { k: 'reveal', seg: 3, x: H('4'), hash: 'ddd' }, 'guest', ctx());
        expect(bad.phase).toBe('done');
        expect(bad.result?.desync).toBe(true);
    });

    it('trapaça: um hash falso sozinho (ou um trecho diferente seguido de um igual) não anula', () => {
        let s = inMatch();
        s = reduce(s, { k: 'reveal', seg: 4, x: H('1'), hash: '0:aaa' }, 'host', ctx());
        // o "0:deadbeef" da auditoria anulava na hora
        s = reduce(s, { k: 'reveal', seg: 4, x: H('2'), hash: '0:deadbeef' }, 'guest', ctx());
        expect(s.phase).toBe('match');
        s = reduce(s, { k: 'reveal', seg: 5, x: H('3'), hash: '0:eee' }, 'host', ctx());
        s = reduce(s, { k: 'reveal', seg: 5, x: H('4'), hash: '0:eee' }, 'guest', ctx());
        s = reduce(s, { k: 'reveal', seg: 6, x: H('5'), hash: '0:fff' }, 'host', ctx());
        s = reduce(s, { k: 'reveal', seg: 6, x: H('6'), hash: '0:bad' }, 'guest', ctx());
        expect(s.phase).toBe('match');
        expect(s.result).toBeUndefined();
    });

    it('hash feito com menos ordens (ordem atrasada) não conta: a tela refaz e manda de novo', () => {
        let s = inMatch();
        s = reduce(s, { k: 'reveal', seg: 2, x: H('1'), hash: '1:aaa' }, 'host', ctx());
        s = reduce(s, { k: 'reveal', seg: 3, x: H('3'), hash: '1:ccc' }, 'host', ctx());
        // o convidado ainda não tinha a ordem: hashes diferentes, mas com 0 ordens antes da divisa
        s = reduce(s, { k: 'reveal', seg: 2, x: H('2'), hash: '0:bbb' }, 'guest', ctx());
        s = reduce(s, { k: 'reveal', seg: 3, x: H('4'), hash: '0:ddd' }, 'guest', ctx());
        expect(s.phase).toBe('match');
        // refez com a ordem: igual, segue
        s = reduce(s, { k: 'reveal', seg: 2, x: H('2'), hash: '1:aaa' }, 'guest', ctx());
        expect(s.phase).toBe('match');
        // mesmas ordens e hashes diferentes em 2 trechos seguidos: separou de verdade
        s = reduce(s, { k: 'reveal', seg: 2, x: H('2'), hash: '1:xxx' }, 'guest', ctx());
        expect(reduce(s, { k: 'reveal', seg: 3, x: H('4'), hash: '1:yyy' }, 'guest', ctx()).result?.desync).toBe(true);
    });
});

describe('trapaça: placar, estado e revanche', () => {
    const final = { score: [2, 1] as [number, number], shootout: null, winner: 0 as const };

    it('apito final: o placar é o da partida que quem aplica simulou, nunca o da mensagem', () => {
        const s = inMatch();
        // o convidado manda "ended" com placar inventado e a tela de quem aplica ainda não acabou: nada muda
        const forged = { k: 'ended', score: [0, 9], shootout: null, winner: 1 } as unknown as Intent;
        expect(reduce(s, forged, 'guest', ctx(0, { final: null }))).toBe(s);
        expect(reduce(s, forged, 'guest', ctx())).toBe(s);
        // a tela de quem aplica chegou ao apito: vale o placar dela, mesmo com a mensagem dizendo outro
        const done = reduce(s, forged, 'guest', ctx(0, { final }));
        expect(done.phase).toBe('done');
        expect(done.result).toMatchObject({ score: [2, 1], winner: 'host' });
    });

    const away = 70_000;
    const takeoverBase = () => {
        const s = inMatch();
        return reduce(s, { k: 'reveal', seg: 0, x: H('1') }, 'host', ctx(s.kickoffAt ?? 0));
    };

    it('o host que volta só aceita o estado do convidado se nada do host mudou', () => {
        const cur = takeoverBase();
        // progresso de verdade do convidado (ele assumiu as regras): aceito
        const legit = reduce(cur, { k: 'reveal', seg: 0, x: H('2') }, 'guest', ctx(cur.kickoffAt ?? 0));
        expect(acceptTakeover(cur, legit, 2000)).toBe(true);
        // titulares do host trocados por Magikarp (a auditoria mandou isso e o host aceitou)
        const h = cur.teams.host!;
        const magikarp = { ...h, lineup: h.lineup.map((p) => ({ ...p, speciesId: 129 })) };
        expect(acceptTakeover(cur, { ...legit, teams: { ...legit.teams, host: magikarp } }, 2000)).toBe(false);
        // fim de jogo inventado: 0 x 10
        const fake = { ...legit, phase: 'done' as const, result: { score: [0, 10], shootout: null, winner: 'guest' } };
        expect(acceptTakeover(cur, fake as Shared, away)).toBe(false);
        // ordem do host que ele não deu, hash do host, segredo do host e rev velho
        const order = { tick: 99, team: 0 as const, tactic: 'defensive' as const, seq: 1 };
        expect(acceptTakeover(cur, { ...legit, log: [order] }, 2000)).toBe(false);
        expect(acceptTakeover(cur, { ...legit, segHash: { host: { 1: '0:x' }, guest: {} } }, 2000)).toBe(false);
        expect(acceptTakeover(cur, { ...legit, reveals: { ...legit.reveals, host: [H('9')] } }, 2000)).toBe(false);
        expect(acceptTakeover(cur, { ...legit, rev: cur.rev }, 2000)).toBe(false);
    });

    it('W.O. do convidado só vale se o host ficou fora o tempo da espera', () => {
        const cur = takeoverBase();
        const wo = {
            ...cur,
            rev: cur.rev + 3,
            phase: 'done' as const,
            result: { score: [0, 0] as [number, number], shootout: null, winner: 'guest' as const, wo: true },
        };
        expect(acceptTakeover(cur, wo, 3000)).toBe(false);
        expect(acceptTakeover(cur, wo, away)).toBe(true);
        expect(acceptTakeover(cur, { ...wo, result: { ...wo.result, winner: 'host' as const } }, away)).toBe(false);
    });

    it('revanche de um toque: os dois aceitam com o lacre novo e vão direto pro draft, sem lobby', () => {
        let s = inMatch();
        s = reduce(s, { k: 'ended' }, 'host', ctx(0, { final }));
        s = reduce(s, { k: 'rematch', commit: H('e') }, 'guest', ctx(100));
        expect(s.phase).toBe('done');
        s = reduce(s, { k: 'rematch', commit: H('f') }, 'host', ctx(200, { newSeed: 'nova' }));
        expect(s.game).toBe(2);
        expect(s.mode).toBe('ready');
        // mesmo modo: o Time pronto vai pra escolha do time, sem o "Estou pronto" de novo
        expect(s.phase).toBe('team');
        expect(s.commits).toEqual({ host: H('f'), guest: H('e') });
        expect(s.seed).toBe('nova');
        // sem o lacre (versão antiga): volta pro lobby, como antes
        let old = reduce(inMatch(), { k: 'ended' }, 'host', ctx(0, { final }));
        old = reduce(old, { k: 'rematch' }, 'guest', ctx());
        old = reduce(old, { k: 'rematch' }, 'host', ctx());
        expect(old.phase).toBe('lobby');
        expect(old.game).toBe(2);
    });

    it('placar, narração e resultado: clubes com o mesmo nome viram o nome do treinador', () => {
        const s = inMatch();
        expect(duelNames(s)).toEqual(['a', 'b']);
        const same = {
            ...s,
            teams: { host: { ...s.teams.host!, name: 'Pallet FC' }, guest: { ...s.teams.guest!, name: 'pallet fc ' } },
        };
        expect(duelNames(same)).toEqual(['ana', 'bia']);
        const twins = { ...same, peers: { host: peer('Ash'), guest: peer('Ash') } };
        expect(duelNames(twins)).toEqual(['Ash', 'Ash 2']);
    });

    it('siglas do placar nunca repetem (dois clubes padrão eram "PAL x PAL" no celular)', () => {
        const s = inMatch();
        const pal = (id: string) => ({ ...peer(id), clubName: 'Pallet FC', clubTag: 'PAL' });
        const same = {
            ...s,
            teams: { host: { ...s.teams.host!, name: 'Pallet FC' }, guest: { ...s.teams.guest!, name: 'Pallet FC' } },
            peers: { host: pal('ana'), guest: pal('bia') },
        };
        expect(duelTags(same)).toEqual(['ANA', 'BIA']);
        expect(duelTags({ ...same, peers: { host: pal('Ash'), guest: pal('Ash') } })).toEqual(['PAL', 'PA2']);
        expect(duelTags({ ...s, peers: { host: peer('ana'), guest: peer('bia') } })).toEqual(['ANA', 'BIA']);
    });

    it('treinador com o nome padrão ("Treinador"/"Trainer") aparece pelo nome do clube, não "Treinador 2"', () => {
        const peers = {
            host: { ...peer('a'), name: 'Treinador', clubName: 'Cerulean Ondas' },
            guest: { ...peer('b'), name: 'Trainer', clubName: 'Vermilion Voltagem' },
        };
        expect(trainerNames({ peers })).toEqual(['Cerulean Ondas', 'Vermilion Voltagem']);
        // só um no padrão: o outro segue com o nome dele
        expect(trainerNames({ peers: { ...peers, host: { ...peers.host, name: 'Ash' } } })).toEqual([
            'Ash',
            'Vermilion Voltagem',
        ]);
        // tudo padrão dos dois lados (clube "Pallet FC" também): ainda dá pra distinguir
        const all = {
            host: { ...peers.host, clubName: 'Pallet FC' },
            guest: { ...peers.guest, clubName: 'Pallet FC' },
        };
        expect(trainerNames({ peers: all })).toEqual(['Pallet FC', 'Pallet FC 2']);
    });
});

/** Abre a rodada atual dos dois (segredo + seed, como a sessão faz). */
function openRound(s: Shared, now: number): Shared {
    const r = s.draft!.round;
    s = reduce(s, { k: 'roundReveal', round: r, x: H('c') }, 'host', ctx(now));
    s = reduce(s, { k: 'roundReveal', round: r, x: H('d') }, 'guest', ctx(now));
    return reduce(s, { k: 'roundSeed', round: r, seed: `seed-${r}` }, 'host', ctx(now));
}

describe('drafts', () => {
    it('pacotes são função só da seed da rodada (sem a seed, ninguém calcula a rodada seguinte)', () => {
        const a = disputaOptions('r1', 1, new Set()).map((o) => o.speciesId);
        expect(disputaOptions('r1', 1, new Set()).map((o) => o.speciesId)).toEqual(a);
        expect(disputaOptions('r2', 1, new Set()).map((o) => o.speciesId)).not.toEqual(a);
    });

    it('Disputa: a rodada só abre com os dois segredos; 4 cartas, um tira, o outro tira, 2 queimam', () => {
        let s = lobby('disputa');
        expect(s.phase).toBe('draft');
        expect(s.draft?.options).toHaveLength(0);
        s = openRound(s, 0);
        const d0 = s.draft!;
        expect(d0.options).toHaveLength(4);
        const first = d0.turn!;
        const second: Role = first === 'host' ? 'guest' : 'host';
        expect(reduce(s, { k: 'pick', uid: d0.options[0].uid }, second, ctx())).toBe(s);
        s = reduce(s, { k: 'pick', uid: d0.options[0].uid }, first, ctx(10));
        expect(s.draft?.turn).toBe(second);
        s = reduce(s, { k: 'pick', uid: s.draft!.options[0].uid }, second, ctx(20));
        expect(s.draft?.round).toBe(1);
        expect(s.draft?.burned).toHaveLength(2);
        expect(s.draft?.options).toHaveLength(0);
        // o resto no tempo esgotado (a Disputa é aberta: quem aplica tira a de maior nota)
        let now = 100;
        while (s.phase === 'draft') {
            s = openRound(s, now);
            now += 31_000;
            s = tickTimers(s, ctx(now));
            now += 31_000;
            s = tickTimers(s, ctx(now));
        }
        expect(s.phase).toBe('preview');
        const all = [...s.draft!.picks.host, ...s.draft!.picks.guest].map((p) => p.speciesId);
        expect(all).toHaveLength(DRAFT_PICKS * 2);
        expect(new Set([...all, ...s.draft!.burned]).size).toBe(all.length + s.draft!.burned.length);
        expect(s.teams.host?.captainUid).toBe(s.draft!.picks.host[0].uid);
    });

    it('Cada um com seus pacotes: lacre por rodada, os dois andam juntos e abrem tudo no fim', () => {
        let s = lobby('pacotes');
        const picks: Record<Role, ReturnType<typeof packOptions>> = { host: [], guest: [] };
        for (let r = 0; r < DRAFT_PICKS; r++) {
            s = openRound(s, r);
            for (const role of ['host', 'guest'] as Role[]) {
                const opts = packOptions(s.draft!.seeds[r], r, picks[role], role);
                expect(opts.length).toBeGreaterThan(0);
                picks[role].push(opts[0]);
                s = reduce(s, { k: 'seal', round: r, seal: H(role === 'host' ? 'e' : 'f') }, role, ctx(r));
            }
            expect(s.draft?.round).toBe(r + 1);
        }
        // cada um abre o próprio pacote: os dois não recebem as mesmas cartas
        expect(picks.host.map((p) => p.speciesId)).not.toEqual(picks.guest.map((p) => p.speciesId));
        s = reduce(s, { k: 'picksOpened', cards: picks.host }, 'host', ctx());
        expect(s.phase).toBe('draft');
        s = reduce(s, { k: 'picksOpened', cards: picks.guest }, 'guest', ctx(100));
        expect(s.phase).toBe('preview');
        // prévia lacrada: um lacra e abre; o outro não lacrou no tempo e fica com o time do draft
        const until = s.choice!.until!;
        const t = s.teams.guest!;
        const cfg = {
            formation: '2-2' as const,
            tactic: 'offensive' as const,
            order: [...t.lineup, ...t.bench].map((p) => p.uid),
        };
        s = reduce(s, { k: 'choiceSeal', seal: H('9') }, 'guest', ctx(until - 1));
        s = tickTimers(s, ctx(until + 5000));
        expect(s.choice?.seal.host).toBe('-');
        s = reduce(s, { k: 'choiceOpen', value: cfg, salt: 's' }, 'guest', ctx(until + 5001));
        expect(s.phase).toBe('match');
        expect(s.teams.guest?.formation).toBe('2-2');
        expect(s.teams.guest?.tactic).toBe('offensive');
    });

    it('escalação automática põe o capitão em quadra', () => {
        const t = team('cap');
        const picks = [...t.bench, ...t.lineup];
        const { lineup, bench } = autoLineup(picks, '1-2-1', t.bench[0].uid);
        expect(lineup.some((p) => p.uid === t.bench[0].uid)).toBe(true);
        expect(lineup).toHaveLength(5);
        expect(bench).toHaveLength(2);
    });
});

describe('registro do duelo', () => {
    it('guarda receitas, uids, lacres e ordens por autor; refaz as entradas da partida', async () => {
        let s = inMatch();
        const x = [randomSecret(), randomSecret()];
        s = reduce(s, { k: 'reveal', seg: 0, x: x[0] }, 'host', ctx());
        s = reduce(s, { k: 'reveal', seg: 0, x: x[1] }, 'guest', ctx());
        s = reduce(s, { k: 'order', order: { kind: 'tactic', tactic: 'counter' }, tick: 0, seq: 1 }, 'guest', ctx());
        s = reduce(s, { k: 'order', order: { kind: 'corner', corner: 'area' }, tick: 0, seq: 2 }, 'guest', ctx());
        s = reduce(s, { k: 'order', order: { kind: 'tactic', tactic: 'offensive' }, tick: 0, seq: 1 }, 'host', ctx());
        const reg = JSON.parse(JSON.stringify(buildRegistro(s, 1, '0.8.5')));
        expect(reg.orders[0]).toHaveLength(1);
        expect(reg.orders[1]).toHaveLength(2);
        const inp = await registroInputs(reg);
        expect(inp.home.lineup.map((p) => p.uid)).toEqual(s.teams.host!.lineup.map((p) => p.uid));
        expect(inp.away.captainUid).toBe(s.teams.guest!.captainUid);
        expect(inp.orders.map((o) => o.team)).toEqual(ordersOf(s.log).map((o) => o.team));
        expect(inp.segmentSeeds).toEqual(await segmentSeeds('ABCDEF', [x[0]], [x[1]]));
        // o registro refaz a mesma partida
        const live = runMatch(FUTSAL_5, s.teams.host!, s.teams.guest!, inp.seed, {
            orders: ordersOf(s.log),
            segmentSeeds: inp.segmentSeeds,
            snapshots: false,
        });
        const again = runMatch(FUTSAL_5, inp.home, inp.away, inp.seed, {
            orders: inp.orders,
            segmentSeeds: inp.segmentSeeds,
            snapshots: false,
        });
        expect(again.score).toEqual(live.score);
        expect(again.events.length).toBe(live.events.length);
    });
});

describe('seed por trecho de verdade (motor)', () => {
    const home = tagTeam(team('casa'), 'host');
    const away = tagTeam(team('fora'), 'guest');
    const chainOf = (tag: string) => Array.from({ length: SEG_COUNT }, (_, k) => H(String((k + tag.length) % 10)));

    it('outros lacres dão outra partida; o mesmo trecho aberto não muda o que veio antes', async () => {
        const a = await segmentSeeds('SALA1', chainOf('a'), chainOf('b'));
        const b = await segmentSeeds('SALA1', chainOf('a'), chainOf('bb'));
        expect(a).toHaveLength(SEG_COUNT);
        const ra = runMatch(FUTSAL_5, home, away, 'base', { segmentSeeds: a });
        const ra2 = runMatch(FUTSAL_5, home, away, 'base', { segmentSeeds: a });
        const rb = runMatch(FUTSAL_5, home, away, 'base', { segmentSeeds: b });
        expect(ra2.events).toEqual(ra.events);
        expect(JSON.stringify(rb.events)).not.toBe(JSON.stringify(ra.events));
        // trava: a partida só com os 3 primeiros trechos é igual à inteira até o fim do trecho 2
        const part = runMatch(FUTSAL_5, home, away, 'base', { segmentSeeds: a.slice(0, 3) });
        const cut = holdTick(part.snapshots, 3);
        expect(cut).toBeGreaterThan(0);
        expect(part.events.filter((e) => e.tick < cut)).toEqual(ra.events.filter((e) => e.tick < cut));
    });
});

describe('prancheta no duelo', () => {
    it('sem limite, só com quem está em quadra (quem sai numa troca do log vale como quem entra)', () => {
        let s = inMatch();
        const t = s.teams.guest!;
        const u = t.lineup.map((p) => p.uid);
        const board = (order: string[], seq: number, formation = '2-2'): Intent => ({
            k: 'order',
            order: { kind: 'lineup', formation: formation as never, order },
            tick: 0,
            seq,
        });
        for (let seq = 1; seq <= 4; seq++) {
            s = reduce(s, board([u[4], u[1], u[2], u[3], u[0]], seq), 'guest', ctx(0, { tick: seq * 100 }));
        }
        expect(s.log.filter((o) => o.team === 1)).toHaveLength(4);
        const last = s.log.at(-1);
        expect(last).toMatchObject({ kind: 'lineup', team: 1, formation: '2-2', seq: 4 });
        // reserva, repetido, faltando gente, formação que não existe ou lista que não é lista: não entra
        expect(reduce(s, board([t.bench[0].uid, ...u.slice(1)], 6), 'guest', ctx())).toBe(s);
        expect(reduce(s, board([u[0], u[0], u[2], u[3], u[4]], 6), 'guest', ctx())).toBe(s);
        expect(reduce(s, board(u.slice(0, 4), 6), 'guest', ctx())).toBe(s);
        expect(reduce(s, board(u, 6, '9-9'), 'guest', ctx())).toBe(s);
        expect(reduce(s, board('abc' as never, 6), 'guest', ctx())).toBe(s);
        // troca no log: a prancheta pode citar quem sai (vale pra quem entra) ou quem entra
        s = reduce(
            s,
            { k: 'order', order: { kind: 'sub', outUid: u[2], inUid: t.bench[0].uid }, tick: 0, seq: 6 },
            'guest',
            ctx(),
        );
        const n = s.log.length;
        s = reduce(s, board([u[0], u[2], u[1], u[3], u[4]], 7, '3-1'), 'guest', ctx(0, { tick: 900 }));
        s = reduce(s, board([u[0], t.bench[0].uid, u[1], u[3], u[4]], 8, '3-1'), 'guest', ctx(0, { tick: 1000 }));
        expect(s.log).toHaveLength(n + 2);
    });
});

describe('escanteio no duelo', () => {
    it('ordem de escanteio passa pelo mesmo carimbo, sem limite de trocas', () => {
        let s = inMatch();
        const corner = (c: 'area' | 'short' | 'mixed', seq: number): Intent => ({
            k: 'order',
            order: { kind: 'corner', corner: c },
            tick: 0,
            seq,
        });
        // a instrução atual (Variar) não gasta troca
        expect(reduce(s, corner('mixed', 1), 'guest', ctx())).toBe(s);
        s = reduce(s, corner('area', 1), 'guest', ctx(0, { tick: 100 }));
        s = reduce(s, corner('short', 2), 'guest', ctx(0, { tick: 200 }));
        s = reduce(s, corner('area', 3), 'guest', ctx(0, { tick: 300 }));
        // sem limite: a 4ª troca de escanteio e as de tática entram
        s = reduce(s, corner('mixed', 4), 'guest', ctx(0, { tick: 400 }));
        for (const [i, tactic] of (['counter', 'offensive', 'defensive', 'balanced'] as const).entries()) {
            s = reduce(s, { k: 'order', order: { kind: 'tactic', tactic }, tick: 0, seq: 5 + i }, 'guest', ctx());
        }
        expect(s.log.filter((o) => o.team === 1)).toHaveLength(8);
        // instrução que não existe não entra
        expect(reduce(s, corner('nada' as never, 9), 'guest', ctx())).toBe(s);
    });

    it('o cobrador vai na receita e tem que ser alguém do time', () => {
        const t = team('cobra');
        const r = teamRecipe({ ...t, corner: 'short', cornerTakerUid: t.lineup[3].uid });
        expect(r.cornerTaker).toBe(3);
        expect(validarTimeDuelo(r)).toEqual([]);
        expect(teamFromRecipe(r, '').cornerTakerUid).toBe(teamFromRecipe(r, '').lineup[3].uid);
        expect(validarTimeDuelo({ ...r, cornerTaker: 9 }).join()).toContain('cobrador');
        expect(validarTimeDuelo({ ...r, corner: 'nada' as never }).join()).toContain('escanteio');
        expect(tagTeam(teamFromRecipe(r, ''), 'guest').cornerTakerUid?.endsWith('~g')).toBe(true);
    });
});

describe('relógio e emotes', () => {
    it('convidado atrás acelera, muito atrás pula, muito à frente espera; em Lances pula mais cedo', () => {
        expect(clockAdjust(5, 2).rate).toBe(1);
        expect(clockAdjust(30, 2).rate).toBe(1.1);
        expect(clockAdjust(-30, 2).rate).toBe(0.9);
        expect(clockAdjust(200, 2).seek).toBe(true);
        expect(clockAdjust(-200, 2).rate).toBe(0);
        expect(clockAdjust(30, 8).rate).toBe(1);
        expect(clockAdjust(100, 'highlights').seek).toBe(true);
    });

    it('1 emote a cada 3 s e o grito do capitão a cada 10 s; emote desconhecido não passa', () => {
        expect(emoteAllowed({ any: 0, grito: 0 }, 'boa', 2999)).toBe(false);
        expect(emoteAllowed({ any: 0, grito: 0 }, 'boa', 3000)).toBe(true);
        expect(emoteAllowed({ any: 0, grito: 0 }, 'grito', 9000)).toBe(false);
        expect(emoteAllowed({ any: 0, grito: -10_000 }, 'grito', 3000)).toBe(true);
        expect(emoteAllowed({ any: 0, grito: 0 }, 'xss' as never, 99_000)).toBe(false);
        expect(emoteAllowed({ any: 0, grito: 0 }, 'bravo', 3000)).toBe(true);
    });
});

describe('transporte local (BroadcastChannel)', () => {
    it('duas pontas se veem e trocam mensagens só entre si', async () => {
        const a = localTransport('TESTE1', 'a');
        const b = localTransport('TESTE1', 'b');
        const got: NetMsg[] = [];
        b.onMessage((m) => got.push(m));
        const peers: string[][] = [];
        a.onPeers((ids) => peers.push(ids));
        a.send({ t: 'hello', n: 1 });
        a.send({ t: 'hello', n: 2, to: 'c' });
        b.send({ t: 'beat-test' });
        await new Promise((r) => setTimeout(r, 50));
        expect(got.map((m) => m.n)).toEqual([1]);
        expect(peers.at(-1)).toEqual(['b']);
        a.close();
        b.close();
    });
});

describe('só o que mudou (patch do estado)', () => {
    const wire = <T>(v: T): T => JSON.parse(JSON.stringify(v));
    const size = (v: unknown) => JSON.stringify(v).length;

    it('diferença aplicada no estado de antes (como chegou pela rede) dá o mesmo estado, num duelo inteiro', () => {
        let s = newShared('ABCDEF', peer('ana'), 'ready', 4, 'seed-teste');
        const steps: Shared[] = [s];
        const push = (n: Shared) => {
            if (n !== s) steps.push(n);
            s = n;
        };
        push(reduce(s, { k: 'join', peer: peer('bia') }, 'guest', ctx()));
        push(reduce(s, { k: 'ready', ready: true, commit: H('a'), specialLimit: 3 }, 'host', ctx()));
        push(reduce(s, { k: 'ready', ready: true, commit: H('b'), specialLimit: 3 }, 'guest', ctx()));
        push(reduce(s, { k: 'choiceSeal', seal: H('1') }, 'host', ctx()));
        push(reduce(s, { k: 'choiceSeal', seal: H('2') }, 'guest', ctx()));
        push(reduce(s, { k: 'choiceOpen', value: teamRecipe(team('a')), salt: 'x' }, 'host', ctx()));
        push(reduce(s, { k: 'choiceOpen', value: teamRecipe(team('b')), salt: 'y' }, 'guest', ctx()));
        const cfg = (r: Role) => ({
            formation: s.teams[r]!.formation ?? '1-2-1',
            tactic: s.teams[r]!.tactic,
            order: [...s.teams[r]!.lineup, ...s.teams[r]!.bench].map((p) => p.uid),
        });
        push(reduce(s, { k: 'choiceSeal', seal: H('3') }, 'host', ctx()));
        push(reduce(s, { k: 'choiceSeal', seal: H('4') }, 'guest', ctx()));
        push(reduce(s, { k: 'choiceOpen', value: cfg('host'), salt: 'z' }, 'host', ctx()));
        push(reduce(s, { k: 'choiceOpen', value: cfg('guest'), salt: 'w' }, 'guest', ctx()));
        expect(s.phase).toBe('match');
        for (let k = 0; k < SEG_COUNT; k++) {
            if (k === 10) {
                push(reduce(s, { k: 'atHalftime' }, 'host', ctx(1)));
                push(tickTimers(s, ctx(1 + HALFTIME_MS)));
            }
            for (const r of ['host', 'guest'] as Role[]) {
                const x = randomSecret();
                push(reduce(s, { k: 'reveal', seg: k, x }, r, ctx()));
                if (k > 0) push(reduce(s, { k: 'reveal', seg: k, x, hash: `0:h${k}` }, r, ctx()));
            }
            if (k === 5) {
                const order = { kind: 'tactic', tactic: 'counter' } as const;
                push(reduce(s, { k: 'order', order, tick: 0, seq: 1 }, 'guest', ctx(0, { tick: 900 })));
            }
        }
        const final = { score: [1, 1] as [number, number], shootout: [4, 3] as [number, number], winner: 0 as const };
        push(reduce(s, { k: 'ended' }, 'host', ctx(0, { final })));
        push(reduce(s, { k: 'rematch', commit: H('c') }, 'host', ctx()));
        push(reduce(s, { k: 'rematch', commit: H('d') }, 'guest', ctx(0, { newSeed: 'nova' })));
        expect(s.game).toBe(2);
        expect(s.log).toEqual([]);
        let full = 0;
        let patched = 0;
        for (let i = 1; i < steps.length; i++) {
            const d = diff(steps[i - 1], steps[i]);
            expect(applyPatch(wire(steps[i - 1]), wire(d))).toEqual(wire(steps[i]));
            full += size(steps[i]);
            patched += size(d);
        }
        // o duelo inteiro em diferenças é uma fração pequena do estado inteiro a cada mudança
        expect(patched).toBeLessThan(full * 0.15);
    });

    it('lixo e caminho perigoso não aplicam (aí pede o estado inteiro); o estado de antes não muda', () => {
        const s = inMatch();
        expect(applyPatch(s, 'x')).toBeNull();
        expect(applyPatch(s, [[['__proto__', 'polluted'], 1]])).toBeNull();
        expect(applyPatch(s, [[['draft', 'round'], 1]])).toBeNull();
        expect(({} as Record<string, unknown>).polluted).toBeUndefined();
        const before = JSON.stringify(s);
        const next = applyPatch(s, [[['teams', 'host', 'name'], 'outro'], [['speedAsk']]]);
        expect(next?.teams.host?.name).toBe('outro');
        expect(JSON.stringify(s)).toBe(before);
    });
});

describe('partida curta', () => {
    const home = tagTeam(team('casa'), 'host');
    const away = tagTeam(team('fora'), 'guest');

    it('curta é a mesma partida da normal (mesma seed, mesmo placar), só tocada 2x mais rápido', async () => {
        const normal = newShared('ABCDEF', peer('ana'), 'disputa', 4, 'x');
        const short = newShared('ABCDEF', peer('ana'), 'disputa', 4, 'x', 3, 'short');
        expect([duelPace({}), duelPace(normal), duelPace(short)]).toEqual([1, 1, 2]);
        // a antecedência da ordem e a correção do relógio contam em ticks por segundo real: o dobro na curta
        expect(leadTicks(4, duelPace(short))).toBe(2 * leadTicks(4, duelPace(normal)));
        expect(clockAdjust(70, 4, duelPace(normal)).rate).toBe(1.1);
        expect(clockAdjust(70, 4, duelPace(short)).rate).toBe(1);
        // a simulação não depende da duração: a do duelo é sempre FUTSAL_5
        const seeds = await segmentSeeds('ABCDEF', Array(SEG_COUNT).fill(H('1')), Array(SEG_COUNT).fill(H('2')));
        const a = runMatch(FUTSAL_5, home, away, 'base', { segmentSeeds: seeds });
        const b = runMatch(FUTSAL_5, home, away, 'base', { segmentSeeds: seeds });
        expect(b.score).toEqual(a.score);
        expect(b.events).toEqual(a.events);
        // a revanche continua curta
        let s: Shared = { ...short, peers: { host: peer('ana'), guest: peer('bia') }, phase: 'done' };
        s = reduce(s, { k: 'rematch', commit: H('c') }, 'host', ctx());
        s = reduce(s, { k: 'rematch', commit: H('d') }, 'guest', ctx());
        expect(s.game).toBe(2);
        expect(s.duration).toBe('short');
        expect(buildRegistro({ ...s, teams: inMatch().teams }, 1, '0.8.7').duration).toBe('short');
    });
});

describe('Eevee no duelo', () => {
    it('evolui pra mesma forma da carta: o lado da sala (~h/~g no uid) não muda o sorteio', () => {
        const uids = Array.from({ length: 12 }, (_, i) => `133-${i}-eevee`);
        for (const uid of uids) {
            const card = evolutionTarget(133, uid);
            expect(evolutionTarget(133, `${uid}~h`)).toBe(card);
            expect(evolutionTarget(133, `${uid}~g`)).toBe(card);
        }
        expect(new Set(uids.map((u) => evolutionTarget(133, u))).size).toBeGreaterThan(1);
    });
});

describe('melhor de 3', () => {
    const win = (w: 0 | 1, score: [number, number] = w === 0 ? [2, 1] : [0, 3]) => ({
        score,
        shootout: null,
        winner: w,
    });
    const md3 = (): Shared => ({ ...inMatch(), bestOf: 3 });
    const end = (s: Shared, w: 0 | 1, score?: [number, number]) =>
        reduce(s, { k: 'ended' }, 'host', ctx(1000, { final: win(w, score) }));
    /** "Próximo jogo" dos dois, cada um com o lacre da partida seguinte. */
    const next = (s: Shared, n: number) => {
        s = reduce(s, { k: 'rematch', commit: H(String(n)) }, 'guest', ctx(2000));
        return reduce(s, { k: 'rematch', commit: H(String((n + 1) % 10)) }, 'host', ctx(2000, { newSeed: 'nova' }));
    };
    const cfgOf = (tm: TeamSetup) => ({
        formation: tm.formation ?? '1-2-1',
        tactic: tm.tactic,
        order: [...tm.lineup, ...tm.bench].map((p) => p.uid),
    });
    /** Os dois lacram e abrem a escalação (`cfg` muda a do host). */
    const play = (s: Shared, hostCfg = cfgOf(s.teams.host!)) => {
        s = reduce(s, { k: 'choiceSeal', seal: H('5') }, 'host', ctx(3000));
        s = reduce(s, { k: 'choiceSeal', seal: H('6') }, 'guest', ctx(3000));
        s = reduce(s, { k: 'choiceOpen', value: hostCfg, salt: 'a' }, 'host', ctx(3000));
        return reduce(s, { k: 'choiceOpen', value: cfgOf(s.teams.guest!), salt: 'b' }, 'guest', ctx(3000));
    };
    const roster = (tm: TeamSetup) =>
        JSON.stringify([...tm.lineup, ...tm.bench].sort((a, b) => (a.uid < b.uid ? -1 : 1)));

    it('1 jogo fica igual a hoje: sem campo novo, acaba no 1º e a revanche volta pro time', () => {
        const s = inMatch();
        expect('bestOf' in s || 'series' in s).toBe(false);
        expect(bestOfOf(s)).toBe(1);
        const done = end(s, 1);
        expect(seriesOf(done)).toMatchObject({ over: true, winner: 'guest', game: 1 });
        const again = next(done, 7);
        expect(again.phase).toBe('team');
        expect('series' in again || 'bestOf' in again).toBe(false);
    });

    it('2 x 0 acaba no jogo 2; a revanche abre uma série nova', () => {
        let s = end(md3(), 0);
        expect(seriesOf(s)).toMatchObject({ over: false, wins: { host: 1, guest: 0 } });
        s = next(s, 7);
        expect(s).toMatchObject({ phase: 'preview', game: 2, bestOf: 3 });
        expect(s.series).toHaveLength(1);
        expect(seriesOf(s).game).toBe(2);
        s = end(play(s), 0, [4, 0]);
        const view = seriesOf(s);
        expect(view).toMatchObject({ over: true, winner: 'host', wins: { host: 2, guest: 0 } });
        expect(view.games.map((g) => g.score)).toEqual([
            [2, 1],
            [4, 0],
        ]);
        // série decidida: o "de novo" é a revanche de sempre (Time pronto volta pra escolha do time), ainda MD3
        s = next(s, 9);
        expect(s).toMatchObject({ phase: 'team', game: 3, bestOf: 3 });
        expect(s.series).toBeUndefined();
    });

    it('1 x 1 vai pro jogo 3, que decide', () => {
        let s = next(end(md3(), 0), 7);
        s = end(play(s), 1);
        expect(seriesOf(s)).toMatchObject({ over: false, wins: { host: 1, guest: 1 } });
        s = next(s, 9);
        expect(seriesOf(s).game).toBe(3);
        s = end(play(s), 1, [1, 2]);
        expect(seriesOf(s)).toMatchObject({ over: true, winner: 'guest', wins: { host: 1, guest: 2 } });
    });

    it('cada jogo tem seed e lacres novos, e o estado sai igual nos dois lados', () => {
        const run = () => next(end(md3(), 0), 7);
        const a = run();
        expect(JSON.stringify(run())).toBe(JSON.stringify(a));
        expect(a.commits).toEqual({ host: H('8'), guest: H('7') });
        expect(baseSeedOf(a.room, a.game)).not.toBe(baseSeedOf(a.room, a.game - 1));
        // nada da partida anterior: ordens, segredos e hashes zerados
        expect([a.log, a.reveals, a.segHash]).toEqual([[], { host: [], guest: [] }, { host: {}, guest: {} }]);
        // o patch do jogo novo aplicado no estado de antes dá o mesmo estado
        const before = end(md3(), 0);
        expect(applyPatch(before, diff(before, a))).toEqual(a);
    });

    it('o time volta igual a cada jogo (a evolução da partida não passa) e a escalação nova vale', () => {
        let s = md3();
        const before = { host: roster(s.teams.host!), guest: roster(s.teams.guest!) };
        // a partida não mexe no time da sala (evolução, troca, fôlego ficam na simulação)
        runMatch(FUTSAL_5, s.teams.host!, s.teams.guest!, 'base');
        s = next(end(s, 0), 7);
        expect({ host: roster(s.teams.host!), guest: roster(s.teams.guest!) }).toEqual(before);
        // o host muda a escalação no jogo 2: quem estava no banco começa e a formação muda
        const cfg = cfgOf(s.teams.host!);
        const order = [...cfg.order];
        [order[0], order[5]] = [order[5], order[0]];
        s = play(s, { ...cfg, order, formation: '2-2' });
        expect(s.phase).toBe('match');
        expect(s.teams.host!.lineup[0].uid).toBe(order[0]);
        expect(s.teams.host!.formation).toBe('2-2');
        // o jogo 3 começa da escalação do jogo 2, com os mesmos Pokémon
        s = next(end(s, 1), 9);
        expect(s.teams.host!.formation).toBe('2-2');
        expect(roster(s.teams.host!)).toBe(before.host);
    });

    it('o jogo seguinte só começa com os dois confirmando (ou o tempo da escalação acabando)', () => {
        let s = next(end(md3(), 0), 7);
        s = reduce(s, { k: 'choiceSeal', seal: H('5') }, 'host', ctx(3000));
        // só um lacrou: não abre nem começa
        expect(reduce(s, { k: 'choiceOpen', value: cfgOf(s.teams.host!), salt: 'a' }, 'host', ctx(3000))).toBe(s);
        expect(tickTimers(s, ctx(3000)).phase).toBe('preview');
        // o tempo acabou: quem não confirmou fica com a escalação do jogo anterior; abre o do host e começa
        s = tickTimers(s, ctx(s.choice!.until! + 6000));
        expect(s.phase).toBe('preview');
        s = reduce(
            s,
            { k: 'choiceOpen', value: cfgOf(s.teams.host!), salt: 'a' },
            'host',
            ctx(s.choice!.until! + 6000),
        );
        expect(s.phase).toBe('match');
    });

    it('no histórico a série é um duelo só (placar de vitórias e de cada jogo, o seu lado primeiro)', () => {
        let s = next(end(md3(), 0, [3, 1]), 7);
        s = next(end(play(s), 1, [0, 2]), 9);
        s = end(play(s), 1, [1, 4]);
        expect(duelOutcome(s, 'guest')).toEqual({
            score: [2, 1],
            shootout: null,
            result: 'win',
            wo: undefined,
            bestOf: 3,
            games: [
                [1, 3],
                [2, 0],
                [4, 1],
            ],
        });
        expect(duelOutcome(s, 'host')).toMatchObject({ score: [1, 2], result: 'loss' });
        // 1 jogo: o de sempre
        expect(duelOutcome(end(inMatch(), 1, [1, 2]), 'guest')).toEqual({
            score: [2, 1],
            shootout: null,
            result: 'win',
            wo: undefined,
        });
    });

    it('W.O. no meio do jogo encerra a série pra quem ficou', () => {
        const s = next(end(md3(), 1), 7);
        const wo = { score: [0, 0] as [number, number], shootout: null, winner: 'host' as const, wo: true };
        expect(seriesOf({ ...s, phase: 'done', result: wo })).toMatchObject({ over: true, winner: 'host' });
    });

    const desync = { score: [0, 0] as [number, number], shootout: null, winner: null, desync: true };

    it('jogo anulado é jogado de novo: mesmo placar da série, lacres novos, e a série segue', () => {
        // 1 x 0 pro host, e o jogo 2 anula (as telas se separaram)
        let s = next(end(md3(), 0), 7);
        s = { ...s, phase: 'done', result: desync };
        expect(seriesOf(s)).toMatchObject({ over: false, game: 2, wins: { host: 1, guest: 0 } });
        // "Jogar de novo": partida nova da sala (lacres novos), mas ainda o jogo 2 da série
        const game = s.game;
        s = next(s, 3);
        expect(s).toMatchObject({ phase: 'preview', game: game + 1, commits: { host: H('4'), guest: H('3') } });
        expect(seriesOf(s)).toMatchObject({ game: 2, wins: { host: 1, guest: 0 } });
        // o guest leva o jogo 2 (o de novo) e o 3: a série é dele, e o anulado não conta em lugar nenhum
        s = next(end(play(s), 1), 5);
        expect(seriesOf(s).game).toBe(3);
        s = end(play(s), 1);
        const v = seriesOf(s);
        expect(v).toMatchObject({ over: true, winner: 'guest', wins: { host: 1, guest: 2 } });
        expect(v.played).toHaveLength(3);
        expect(v.games).toHaveLength(4);
        expect(duelOutcome(s, 'guest')).toMatchObject({ result: 'win', score: [2, 1] });
        expect(duelOutcome(s, 'guest').games).toHaveLength(3);
        // na sala de 1 jogo, a anulada continua anulada (como hoje)
        const one = { ...inMatch(), phase: 'done' as const, result: desync };
        expect(seriesOf(one)).toMatchObject({ over: true, winner: null });
        expect(duelOutcome(one, 'host').result).toBe('void');
    });

    it('sair entre um jogo e outro é W.O. da série: a mesma espera de 1 minuto e o botão de quem ficou', () => {
        let s = end(md3(), 1, [0, 2]);
        // ninguém pediu ainda: ninguém trava
        expect(blocker(s, { now: 5000 })).toBeNull();
        expect(reduce(s, { k: 'claimWO' }, 'host', ctx(999_999))).toBe(s);
        // o host pediu o próximo jogo e o guest sumiu: a espera começa
        s = reduce(s, { k: 'rematch', commit: H('8') }, 'host', ctx(5000));
        s = tickTimers(s, ctx(5000, { present: { host: true, guest: false } }));
        expect(s).toMatchObject({ waitFor: 'guest', waitSince: 5000 });
        expect(canClaimWO(s, 'host', 5000 + WO_WAIT_MS - 1)).toBe(false);
        expect(canClaimWO(s, 'guest', 5000 + WO_WAIT_MS)).toBe(false);
        s = reduce(s, { k: 'claimWO' }, 'host', ctx(5000 + WO_WAIT_MS));
        // o jogo 1 fica na série e o W.O. fecha a série pro host, mesmo perdendo o jogo 1
        expect(s.phase).toBe('done');
        expect(s.series).toHaveLength(1);
        expect(s.result).toMatchObject({ wo: true, winner: 'host' });
        expect(seriesOf(s)).toMatchObject({ over: true, winner: 'host' });
        expect(duelOutcome(s, 'host')).toMatchObject({
            result: 'win',
            wo: true,
            games: [
                [0, 2],
                [0, 0],
            ],
        });
        // série decidida: nada mais trava, e o W.O. não se repete
        expect(blocker(s, { now: 999_999 })).toBeNull();
        expect(reduce(s, { k: 'claimWO' }, 'host', ctx(999_999))).toBe(s);
        // 1 jogo: o resultado continua sem espera nem W.O.
        const one = reduce(end(inMatch(), 1), { k: 'rematch', commit: H('8') }, 'host', ctx(5000));
        expect(blocker(one, { now: 999_999 })).toBeNull();
    });

    it('o host que não voltou pro próximo jogo aceita o W.O. da série do convidado só depois da espera', () => {
        let cur = end(md3(), 0);
        cur = reduce(cur, { k: 'rematch', commit: H('7') }, 'guest', ctx(5000));
        cur = tickTimers(cur, ctx(5000, { present: { host: false, guest: true } }));
        const wo = reduce(cur, { k: 'claimWO' }, 'guest', ctx(5000 + WO_WAIT_MS));
        expect(wo.result).toMatchObject({ wo: true, winner: 'guest' });
        expect(acceptTakeover(cur, wo, 3000)).toBe(false);
        expect(acceptTakeover(cur, wo, WO_WAIT_MS)).toBe(true);
        // série reescrita junto (o host "perdeu" o jogo 1): não
        const forged = { ...wo, series: [{ ...cur.result!, winner: 'guest' as const }] };
        expect(acceptTakeover(cur, forged, WO_WAIT_MS)).toBe(false);
    });

    it('o host que volta aceita o próximo jogo aberto pelo convidado só com o mesmo time do host', () => {
        let cur = end(md3(), 0);
        cur = reduce(cur, { k: 'rematch', commit: H('8') }, 'host', ctx(2000));
        // o convidado assumiu e abriu o jogo 2 com o lacre que o host mandou
        const legit = reduce(cur, { k: 'rematch', commit: H('7') }, 'guest', ctx(2000));
        expect(legit.game).toBe(cur.game + 1);
        expect(acceptTakeover(cur, legit, 2000)).toBe(true);
        const h = legit.teams.host!;
        const magikarp = { ...h, lineup: h.lineup.map((p) => ({ ...p, speciesId: 129 })) };
        expect(acceptTakeover(cur, { ...legit, teams: { ...legit.teams, host: magikarp } }, 2000)).toBe(false);
        // série inventada (o convidado "ganhou" o jogo 1)
        const forged = { ...legit, series: [{ ...cur.result!, winner: 'guest' as const }] };
        expect(acceptTakeover(cur, forged, 2000)).toBe(false);
    });
});

describe('Duelo com o time do Time Ultimate', () => {
    const T0 = 1_800_000_000_000;
    /** Um save do UT com o time escalado pelos pacotes (o mesmo caminho de quem joga). */
    const utSave = (salt: string) => {
        let u = { ...newUltimate(salt, T0), extraPacks: 4, bigPacks: 2 };
        for (const kind of ['mini', 'mini', 'big', 'mini', 'big', 'mini'] as const) u = openPack(u, T0, kind)?.u ?? u;
        return u;
    };
    const UT = { ut: true as const, specialLimit: null };
    const utLobby = () => {
        let s = newShared('ABCDEF', peer('ana'), 'ready', 4, 'x', null, 'normal', false, 1, true);
        s = reduce(s, { k: 'join', peer: peer('bia') }, 'guest', ctx());
        s = reduce(s, { k: 'ready', ready: true, commit: H('a'), specialLimit: null }, 'host', ctx());
        s = reduce(s, { k: 'ready', ready: true, commit: H('b'), specialLimit: null }, 'guest', ctx());
        s = reduce(s, { k: 'choiceSeal', seal: H('1') }, 'host', ctx());
        return reduce(s, { k: 'choiceSeal', seal: H('2') }, 'guest', ctx());
    };

    it('fica no modo "ready" (a versão antiga mostra o Time pronto e o aviso de versão, sem quebrar o lobby)', () => {
        const s = newShared('ABCDEF', peer('ana'), 'ready', 4, 'x', null, 'normal', false, 1, true);
        expect(s.ut).toBe(true);
        expect(enDuel.modes[s.mode]).toBeDefined();
        expect(newShared('ABCDEF', peer('ana'), 'ready', 4, 'x').ut).toBeUndefined();
    });

    it('todo time do UT montado pelos pacotes vale na sala do UT', () => {
        for (const salt of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) {
            const u = utSave(salt);
            expect(canPlay(u)).toBe(true);
            expect(teamProblems(UT, utRecipe(homeTeam(u, 'Pallet FC', 0xff0000)))).toEqual([]);
        }
    });

    it('aceita o Treino (evoluções além da linha) e especiais à vontade; sem evolução no meio da partida', () => {
        const r = utRecipe(homeTeam(utSave('treino'), 'Pallet FC', 0xff0000));
        const sp = SPECIES_BY_ID.get(128)!;
        const tauros = {
            speciesId: 128,
            ability: sp.abilities[0],
            moves: defaultMoveset(sp),
            shiny: false,
            evolved: TRAIN_STEPS,
        };
        const lineup = [tauros, ...r.lineup.slice(1).filter((m) => m.speciesId !== 128)];
        const team: DuelTeamRecipe = {
            ...r,
            lineup: lineup.map((m) => ({ ...m, special: { kind: 'destaque' as const, level: 1 } })),
        };
        // no Time pronto não vale (nenhuma copa dá isso); na sala do UT vale, e um Treino a mais não
        expect(validarTimeDuelo(team, null).join()).toContain('evoluções');
        expect(teamProblems(UT, team)).toEqual([]);
        const over = { ...team, lineup: [{ ...tauros, evolved: TRAIN_STEPS + 1 }, ...team.lineup.slice(1)] };
        expect(teamProblems(UT, over).join()).toContain('evoluções');
        let s = utLobby();
        expect(reduce(s, { k: 'choiceOpen', value: over, salt: 'x' }, 'host', ctx())).toBe(s);
        s = reduce(s, { k: 'choiceOpen', value: team, salt: 'x' }, 'host', ctx());
        expect(s.choice?.opened.host).toBe(true);
        expect([...s.teams.host!.lineup, ...s.teams.host!.bench].every((p) => p.evo === NO_MID_EVO)).toBe(true);
        s = reduce(s, { k: 'choiceOpen', value: r, salt: 'y' }, 'guest', ctx());
        expect(s.phase).toBe('preview');
    });

    it('a revanche continua na sala do UT', () => {
        const done: Shared = {
            ...inMatch(),
            ut: true,
            phase: 'done',
            result: { score: [1, 0], shootout: null, winner: 'host' },
        };
        let r = reduce(done, { k: 'rematch', commit: H('c') }, 'host', ctx(0, { newSeed: 'n' }));
        r = reduce(r, { k: 'rematch', commit: H('d') }, 'guest', ctx(0, { newSeed: 'n' }));
        expect(r.game).toBe(done.game + 1);
        expect(r.ut).toBe(true);
        expect(r.phase).toBe('team');
    });
});

describe('Mercado entre os jogos do melhor de 3', () => {
    // melhor de 3 de draft (a sala de teste é Time pronto; o modo só decide se tem Mercado)
    const md3 = (mode: Shared['mode'] = 'disputa'): Shared => ({ ...inMatch(), bestOf: 3, mode });
    const end = (s: Shared, w: 0 | 1) =>
        reduce(s, { k: 'ended' }, 'host', ctx(1000, { final: { score: [2, 1], shootout: null, winner: w } }));
    const next = (s: Shared) => {
        s = reduce(s, { k: 'rematch', commit: H('7') }, 'guest', ctx(2000));
        return reduce(s, { k: 'rematch', commit: H('8') }, 'host', ctx(2000));
    };
    const cfgOf = (tm: TeamSetup, buys?: DuelBuy[]) => ({
        formation: tm.formation ?? '1-2-1',
        tactic: tm.tactic,
        order: [...tm.lineup, ...tm.bench].map((p) => p.uid),
        ...(buys ? { buys } : {}),
    });
    /** Os dois lacram e abrem; `guest` = a escalação (com as compras) do convidado. */
    const play = (s: Shared, guest: object) => {
        s = reduce(s, { k: 'choiceSeal', seal: H('5') }, 'host', ctx(3000));
        s = reduce(s, { k: 'choiceSeal', seal: H('6') }, 'guest', ctx(3000));
        s = reduce(s, { k: 'choiceOpen', value: cfgOf(s.teams.host!), salt: 'a' }, 'host', ctx(3000));
        return reduce(s, { k: 'choiceOpen', value: guest, salt: 'b' }, 'guest', ctx(3000));
    };

    it('abre com a mesma vitrine pros dois, 10 de ₽ e +3 pra quem perdeu, em 45 s', () => {
        const s = next(end(md3(), 0));
        expect(s.phase).toBe('preview');
        expect(s.choice?.until).toBe(2000 + INTERVAL_MS);
        expect(INTERVAL_MS).toBe(45_000);
        expect(s.shop?.money).toEqual({ host: DUEL_SHOP_MONEY, guest: DUEL_SHOP_MONEY + DUEL_SHOP_LOSER });
        expect(s.shop?.money.guest).toBe(13);
        // a vitrine sai da seed da sala: o mesmo jogo dá a mesma, nos dois lados (o estado é um só)
        expect(JSON.stringify(next(end(md3(), 0)).shop)).toBe(JSON.stringify(s.shop));
        const kinds = s.shop!.offers.map((o) => o.kind);
        expect(kinds).toContain('pokemon');
        expect(kinds.every((k) => k === 'pokemon' || k === 'item')).toBe(true);
        // nenhuma contratação que algum dos dois já tem
        const have = new Set(
            ['host', 'guest']
                .flatMap((r) => [...s.teams[r as Role]!.lineup, ...s.teams[r as Role]!.bench])
                .map((p) => p.speciesId),
        );
        for (const o of s.shop!.offers) if (o.kind === 'pokemon') expect(have.has(o.inst.speciesId)).toBe(false);
    });

    it('a compra entra no time do jogo seguinte (o rival recebe o time com ela) e o ₽ não passa adiante', () => {
        let s = next(end(md3(), 0));
        const g = s.teams.guest!;
        const offers = s.shop!.offers;
        const mon = offers.findIndex((o) => o.kind === 'pokemon');
        const item = offers.findIndex((o) => o.kind === 'item');
        const out = g.bench[0].uid;
        const holder = g.lineup[1].uid;
        const bought = offers[mon].kind === 'pokemon' ? offers[mon].inst : null;
        const buys = [
            { offer: mon, uid: out },
            { offer: item, uid: holder },
        ];
        const order = cfgOf(g).order.map((u) => (u === out ? bought!.uid : u));
        s = play(s, { ...cfgOf(g), order, buys });
        expect(s.phase).toBe('match');
        const after = s.teams.guest!;
        const all = [...after.lineup, ...after.bench];
        expect(all.some((p) => p.speciesId === bought!.speciesId)).toBe(true);
        expect(all.some((p) => p.uid.startsWith(out.replace(/~[hg]$/, '')))).toBe(false);
        expect(after.lineup[1].item).toBe(offers[item].kind === 'item' ? offers[item].item : '');
        expect(s.shop).toBeUndefined();
        // o jogo 3 começa do time com a compra; a vitrine é outra e o ₽ volta pros 10 (+3 de quem perdeu)
        s = next(end(s, 1));
        expect([...s.teams.guest!.lineup, ...s.teams.guest!.bench].some((p) => p.speciesId === bought!.speciesId)).toBe(
            true,
        );
        expect(s.shop?.money).toEqual({ host: DUEL_SHOP_MONEY + DUEL_SHOP_LOSER, guest: DUEL_SHOP_MONEY });
    });

    it('compra que não vale não abre: acima do ₽, a mesma oferta duas vezes, vender o capitão ou sem a compra na ordem', () => {
        const s = next(end(md3(), 1));
        const h = s.teams.host!;
        const offers = s.shop!.offers;
        const mon = offers.findIndex((o) => o.kind === 'pokemon');
        const inst = offers[mon].kind === 'pokemon' ? offers[mon].inst : null;
        const order = cfgOf(h).order.map((u) => (u === h.bench[0].uid ? inst!.uid : u));
        const open = (value: object) => {
            let x = reduce(s, { k: 'choiceSeal', seal: H('5') }, 'host', ctx(3000));
            x = reduce(x, { k: 'choiceSeal', seal: H('6') }, 'guest', ctx(3000));
            const y = reduce(x, { k: 'choiceOpen', value, salt: 'a' }, 'host', ctx(3000));
            return y === x;
        };
        expect(open({ ...cfgOf(h), order, buys: [{ offer: mon, uid: h.bench[0].uid }] })).toBe(false);
        expect(
            open({
                ...cfgOf(h),
                order,
                buys: [
                    { offer: mon, uid: h.bench[0].uid },
                    { offer: mon, uid: h.bench[1].uid },
                ],
            }),
        ).toBe(true);
        expect(open({ ...cfgOf(h), buys: [{ offer: mon, uid: h.bench[0].uid }] })).toBe(true);
        const capOrder = cfgOf(h).order.map((u) => (u === h.captainUid ? inst!.uid : u));
        expect(open({ ...cfgOf(h), order: capOrder, buys: [{ offer: mon, uid: h.captainUid! }] })).toBe(true);
        // sem ₽ (o host ganhou: 10) não leva tudo se passar do que tem
        const rich = { ...s, shop: { ...s.shop!, money: { host: 0, guest: 0 } } };
        let x = reduce(rich, { k: 'choiceSeal', seal: H('5') }, 'host', ctx(3000));
        x = reduce(x, { k: 'choiceSeal', seal: H('6') }, 'guest', ctx(3000));
        const value = { ...cfgOf(h), order, buys: [{ offer: mon, uid: h.bench[0].uid }] };
        expect(reduce(x, { k: 'choiceOpen', value, salt: 'a' }, 'host', ctx(3000))).toBe(x);
        // a prévia sem compra continua valendo, com ou sem Mercado
        expect(applyPreview(h, cfgOf(h), true, null)).not.toBeNull();
    });

    it('sem Mercado no Time pronto, no Time Ultimate e no duelo de 1 jogo', () => {
        expect(next(end(md3('ready'), 0)).shop).toBeUndefined();
        expect(next(end({ ...md3(), ut: true }, 0)).shop).toBeUndefined();
        const one = { ...inMatch(), mode: 'disputa' as const };
        expect(next(end(one, 0)).shop).toBeUndefined();
    });
});
