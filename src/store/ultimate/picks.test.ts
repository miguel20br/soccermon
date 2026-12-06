import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({ get: async () => undefined, set: async () => {}, del: async () => {} }));

import { SPECIES, species } from '../../engine/data';
import { createInstance, viewInstance } from '../../engine/instance';
import { Rng } from '../../engine/rng';
import { editionOf } from '../../engine/specials';
import { metalOf } from '../../ui/rarity';
import { migrateSave } from '../game-store';
import { EVENTS, FICHAS_PACK_PRICE, FIRST_PICK, GYMS, gymPick, PICK_FICHAS, PICK_PRICE, passReward } from './rules';
import {
    buyPick,
    choosePick,
    lastPacks,
    mergeUltimate,
    metalPools,
    natalGift,
    newInMetal,
    newUltimate,
    pickOptions,
    redeem,
    rollSeason,
    stackCount,
    type UtPick,
    ultimateOf,
} from './ultimate';

const T0 = 1_800_000_000_000;
const metal = (c: { speciesId: number } & object) => metalOf(viewInstance(c as never).overall);
const pick = (p: Partial<UtPick>): UtPick => ({ n: 3, min: 'prata', uid: 'x', from: 'shop', ref: '', ...p });

describe('Pokémon Pick (ultimate-fc.md, decidido em 09/11)', () => {
    it('save novo e temporada nova: 2 Mini + "Seu primeiro craque" 1 de 5 Prata ou melhor', () => {
        const u = newUltimate('p', T0);
        expect(u.picks).toEqual([{ ...FIRST_PICK, uid: 'start', from: 'start', ref: '' }]);
        expect(stackCount(u, T0)).toBe(3);
        const opts = pickOptions(u, u.picks[0]);
        expect(opts).toHaveLength(5);
        expect(new Set(opts.map((c) => c.speciesId)).size).toBe(5);
        expect(opts.every((c) => metal(c) !== 'bronze')).toBe(true);
        const v = rollSeason({ ...u, season: 1, picks: [] }, Date.UTC(2027, 5, 2)).u;
        expect(v.picks.map((p) => p.uid)).toEqual(['start']);
    });

    it('mesmas opções ao voltar (sem rerrolar recarregando), e nunca uma espécie que você já tem', () => {
        const u = newUltimate('det', T0);
        const p = u.picks[0];
        expect(pickOptions(ultimateOf(JSON.parse(JSON.stringify(u))), p)).toEqual(pickOptions(u, p));
        for (let k = 0; k < 40; k++) {
            const cards = SPECIES.filter((_, i) => (i + k) % 3 === 0).map((sp, i) => ({
                ...createInstance(sp.id, new Rng('own', `${k}-${i}`)),
                uid: `o${i}`,
            }));
            const opts = pickOptions({ ...u, cards }, pick({ uid: `k${k}`, n: 5 }));
            const owned = new Set(cards.map((c) => c.speciesId));
            expect(opts.some((c) => owned.has(c.speciesId))).toBe(false);
        }
    });

    it('Pick do líder: só do tipo dele; Ouro do passe: só Ouro; comprado: só o metal', () => {
        const u = newUltimate('t', T0);
        for (const g of GYMS) {
            const spec = gymPick(g);
            const opts = pickOptions(u, pick({ ...spec, uid: g.id, from: 'gym' }));
            if (spec.type)
                expect(opts.every((c) => species(c.speciesId).types.includes(spec.type as never))).toBe(true);
            expect(opts.every((c) => metal(c) !== 'bronze')).toBe(true);
        }
        const gold = passReward(20).pick!;
        expect(passReward(40).pick).toEqual(gold);
        expect([passReward(10).big, passReward(30).big, passReward(20).big]).toEqual([1, 1, 0]);
        expect(pickOptions(u, pick({ ...gold })).every((c) => metal(c) === 'ouro')).toBe(true);
        expect(pickOptions(u, pick({ min: 'bronze', exact: true })).every((c) => metal(c) === 'bronze')).toBe(true);
    });

    it('Pick comprado nunca sobe de metal: Bronze e Prata completos, o Pick Bronze dá Bronze repetida (Miguel, 10/11)', () => {
        const u = newUltimate('brecha', T0);
        const cards = [...metalPools().bronze, ...metalPools().prata].map((id, i) => ({
            ...createInstance(id, new Rng('own', `${i}`)),
            uid: `o${i}`,
        }));
        const full = { ...u, cards };
        expect(newInMetal(full, 'bronze')).toBe(0);
        for (let k = 0; k < 20; k++) {
            const opts = pickOptions(full, pick({ uid: `b${k}`, min: 'bronze', exact: true }));
            expect(opts).toHaveLength(3);
            expect(opts.every((c) => metal(c) === 'bronze')).toBe(true);
        }
        // o Pick que não é comprado (piso) continua abrindo pros metais acima
        expect(pickOptions(full, pick({ min: 'prata' })).every((c) => metal(c) === 'ouro')).toBe(true);
    });

    it('Pick de Evento: toda opção sai Evento, do tipo do evento', () => {
        const ev = EVENTS[0];
        const opts = pickOptions(newUltimate('e', T0), pick({ ...ev.pick!, uid: 'event-x', from: 'event' }));
        expect(opts.every((c) => editionOf(c) === 'evento' || editionOf(c) === 'icone')).toBe(true);
    });

    it('escolher: a carta entra no Clube e no time, as outras somem, conta o 1º passo; uid errado não faz nada', () => {
        const u = newUltimate('c', T0);
        const opts = pickOptions(u, u.picks[0]);
        expect(choosePick(u, 'start', 'nada')).toBeNull();
        expect(choosePick(u, 'outro', opts[0].uid)).toBeNull();
        const r = choosePick(u, 'start', opts[2].uid)!;
        expect(r.repeat).toBe(false);
        expect(r.u.cards).toEqual([opts[2]]);
        expect(r.u.team.order).toEqual([opts[2].uid]);
        expect(r.u.picks).toEqual([]);
        expect(r.u.picked).toBe(1);
        expect(r.u.firsts).toContain('pack');
    });

    it('Pick com Fichas: cobra o preço do metal e guarda em Meus pacotes', () => {
        const u = { ...newUltimate('b', T0), fichas: PICK_FICHAS.prata };
        expect(buyPick({ ...u, fichas: PICK_FICHAS.prata - 1 }, 'prata')).toBeNull();
        const v = buyPick(u, 'prata')!;
        expect(v.fichas).toBe(0);
        expect(v.picks.at(-1)).toMatchObject({ from: 'shop', min: 'prata', exact: true, n: 3 });
        expect(v.picks.at(-1)?.uid).not.toBe(buyPick({ ...v, fichas: 999 }, 'prata')!.picks.at(-1)?.uid);
    });

    it('o Pick Prata não sai mais barato que o Pacote Mini, e o Pick sai mais barato que escolher a carta', () => {
        expect(PICK_FICHAS.prata).toBeGreaterThanOrEqual(FICHAS_PACK_PRICE);
        for (const m of ['bronze', 'prata', 'ouro'] as const) expect(PICK_FICHAS[m]).toBeLessThan(PICK_PRICE[m]);
    });

    it('prêmio com Pick espera o Resgatar e vai pra Meus pacotes; o pós-jogo conta o Pick', () => {
        const u = newUltimate('r', T0);
        const prize = {
            kind: 'prize' as const,
            uid: 'pass-1-20',
            from: 'pass' as const,
            ref: '20',
            fichas: 0,
            packs: 0,
            big: 0,
            pick: passReward(20).pick,
        };
        const v = redeem({ ...u, pending: [prize] });
        expect(v.pending).toEqual([]);
        expect(v.picks.map((p) => p.uid)).toEqual(['start', 'pass-1-20']);
        // resgatar de novo o mesmo uid (nuvem) não duplica
        expect(redeem({ ...v, pending: [prize] }).picks).toHaveLength(2);
        expect(
            lastPacks({
                score: [1, 0],
                shootout: null,
                outcome: 'win',
                level: 'normal',
                fichas: 0,
                rival: '',
                seen: false,
                marks: [20],
                badge: true,
            }),
        ).toMatchObject({ picks: 2 });
    });

    it('save: fatia da 0.9.43 (sem picks) ganha o primeiro craque; pick estragado sai; nuvem conta o escolhido', () => {
        // a fatia vazia que está na produção (todo save tem, ninguém jogou)
        const prod = JSON.parse(JSON.stringify(newUltimate('prod', T0)));
        delete prod.picks;
        delete prod.picked;
        expect(ultimateOf(prod).picks.map((p) => p.uid)).toEqual(['start']);
        expect(ultimateOf(prod).picked).toBe(0);
        const bad = ultimateOf({
            ...prod,
            picks: [
                null,
                { uid: 'a', from: 'x', n: 3, min: 'prata' },
                pick({ uid: 'ok' }),
                pick({ uid: 'ok' }),
                pick({ uid: 'm', min: 'diamante' as never }),
            ],
        });
        expect(bad.picks.map((p) => p.uid)).toEqual(['ok']);
        // save v6 de verdade (sem a fatia): nasce com o primeiro craque
        for (const lang of ['pt', 'en']) {
            const backup = JSON.parse(readFileSync(`scripts/fixtures/backup-v6-${lang}.json`, 'utf8'));
            expect(migrateSave(backup.save, backup.version).ultimate.picks.map((p) => p.uid)).toEqual(['start']);
        }
        // nuvem x aparelho: escolher o Pick é progresso
        const a = newUltimate('m', T0);
        const b = choosePick(a, 'start', pickOptions(a, a.picks[0])[0].uid)!.u;
        expect(mergeUltimate(a, b).picked).toBe(1);
    });
});

describe('presente de Natal (25/12 a 05/01)', () => {
    const at = (d: string) => Date.parse(`${d}T15:00:00Z`);
    it('dia 24 não dá, dia 25 dá uma vez, de novo não dá; toda opção sai Evento', () => {
        const u = newUltimate('g', T0);
        expect(natalGift(u, at('2026-12-24'))).toBeNull();
        const v = natalGift(u, at('2026-12-25'))!;
        const p = v.picks.at(-1)!;
        expect(p).toMatchObject({ n: 3, min: 'prata', event: 'natal-2026', from: 'event' });
        expect(pickOptions(v, p).every((c) => editionOf(c) === 'evento' || editionOf(c) === 'icone')).toBe(true);
        expect(natalGift(v, at('2026-12-25'))).toBeNull();
        expect(ultimateOf(JSON.parse(JSON.stringify(v))).gifts).toEqual(['natal-2026']);
    });
    it('a janela vai até 05/01 (Brasília): quem abre no dia 26 ou em 05/01 ainda ganha; 06/01 não', () => {
        const u = newUltimate('g2', T0);
        expect(natalGift(u, at('2026-12-26'))?.gifts).toEqual(['natal-2026']);
        expect(natalGift(u, at('2027-01-05'))?.gifts).toEqual(['natal-2026']);
        // 05/01 23h30 em Brasília (02h30 UTC do dia 6) ainda é 05/01
        expect(natalGift(u, Date.parse('2027-01-06T02:30:00Z'))).not.toBeNull();
        expect(natalGift(u, at('2027-01-06'))).toBeNull();
    });
});

describe('escalação inicial com o craque em quadra (U-20, QA 05/12)', () => {
    // 1º acesso: os 2 Mini enchem as 5 vagas e o banco; o Pick chegava com tudo cheio e o craque (ex.: Graveler 72,
    // 89 no gol) ficava no banco com um Nidoran♂ 33 fora de posição de titular
    const r = new Rng('u20', 'qa');
    const weak = [129, 10, 13, 11, 14, 265 % 151].map((id, i) => ({ ...createInstance(id, r), uid: `w${i}` }));
    const base = (firsts: string[]) => {
        const u = newUltimate('u20', T0);
        return {
            ...u,
            firsts: firsts as never,
            cards: weak,
            team: { ...u.team, order: weak.map((c) => c.uid), captainUid: 'w0' },
        };
    };
    it('enquanto o jogador não mexeu no time, o craque entra no lugar de quem pior encaixa', () => {
        const u = base(['pack']);
        const opt = pickOptions(u, u.picks[0])[0];
        const out = choosePick(u, 'start', opt.uid)!.u;
        expect(out.team.order.slice(0, 5)).toContain(opt.uid);
        expect(out.team.order).toHaveLength(7);
        // a braçadeira fica em quadra
        expect(out.team.order.slice(0, 5)).toContain(out.team.captainUid);
    });
    it('melhor encaixe: um goleiro de verdade que caiu no banco vai pro gol (QA 05/12: Slowbro 89 de GOL no banco)', () => {
        const u = base(['pack']);
        const slowbro = { ...createInstance(80, r), uid: 'sb' };
        const team = { ...u.team, order: [...weak.slice(0, 5).map((c) => c.uid), 'sb'] };
        const v = { ...u, cards: [...weak.slice(0, 5), slowbro], team };
        const opt = pickOptions(v, v.picks[0])[0];
        const out = choosePick(v, 'start', opt.uid)!.u;
        expect(out.team.order[0]).toBe('sb');
        expect(out.team.order.slice(0, 5)).toContain(opt.uid);
    });
    it('depois que ele mexeu na escalação, nada automático: o craque vai pro banco', () => {
        const u = base(['pack', 'lineup']);
        const opt = pickOptions(u, u.picks[0])[0];
        const out = choosePick(u, 'start', opt.uid)!.u;
        expect(out.team.order.slice(0, 5)).toEqual(weak.slice(0, 5).map((c) => c.uid));
        expect(out.team.order[6]).toBe(opt.uid);
    });
});
