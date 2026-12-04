import { afterEach, describe, expect, it, vi } from 'vitest';
import { createInstance } from '../../engine/instance';
import { Rng } from '../../engine/rng';
import { setUtNow, UT_AHEAD_MAX_MS, utCap, utFloor, utNow, utSeen } from './clock';
import { UT_EPOCH } from './rules';
import { mergeUltimate, metalPools, newUltimate, pickOptions, refill, type UtPick, ultimateOf } from './ultimate';

// auditoria de exploits do Time Ultimate (27/11/2026): os consertos que não mudam número nenhum
const T = Date.UTC(2026, 11, 1, 15);
const DAY = 86_400_000;

afterEach(() => {
    vi.restoreAllMocks();
    setUtNow(null);
});

describe('relógio do Time Ultimate nunca volta', () => {
    it('adiantar o relógio, pegar os pacotes e voltar: o relógio do modo fica no mais adiantado', () => {
        const clock = vi.spyOn(Date, 'now').mockReturnValue(T + 3 * DAY);
        expect(utNow()).toBe(T + 3 * DAY);
        clock.mockReturnValue(T);
        expect(utNow()).toBe(T + 3 * DAY);
        // os 6 pacotes do relógio saíram em T+3d; com o relógio do aparelho de volta em T, nenhum pacote novo
        expect(refill({ packs: 0, packAt: T + 3 * DAY }, utNow()).packs).toBe(0);
        // (era assim: o relógio que voltou reiniciava a contagem, e adiantar de novo dava mais 6)
        const back = refill({ packs: 0, packAt: T + 3 * DAY }, T);
        expect(refill(back, T + 3 * DAY).packs).toBe(6);
    });

    it('o save puxa o piso ao carregar (recarregar a página com o relógio voltado não ajuda)', () => {
        vi.spyOn(Date, 'now').mockReturnValue(T);
        setUtNow(null);
        utSeen(T + 2 * DAY);
        expect(utNow()).toBe(T + 2 * DAY);
        expect(utFloor()).toBe(T + 2 * DAY);
    });

    it('relógio adiantado de verdade não congela a conta: com a hora do servidor o piso desce até ela + 48 h (U-09)', () => {
        const clock = vi.spyOn(Date, 'now').mockReturnValue(T + 30 * DAY);
        expect(utNow()).toBe(T + 30 * DAY);
        clock.mockReturnValue(T);
        // relógio acertado: antes ficava 30 dias parado
        expect(utNow()).toBe(T + 30 * DAY);
        utCap(T);
        expect(utNow()).toBe(T + UT_AHEAD_MAX_MS);
        // servidor na frente do piso: nada muda (o piso só desce)
        utCap(T + 90 * DAY);
        expect(utNow()).toBe(T + UT_AHEAD_MAX_MS);
        utSeen(0);
    });

    it('a prévia (?utnow=) não prende o relógio no save', () => {
        vi.spyOn(Date, 'now').mockReturnValue(T);
        setUtNow(T + 20 * DAY);
        expect(utNow()).toBe(T + 20 * DAY);
        expect(utFloor()).toBe(0);
    });

    it('o save guarda o relógio; juntar com a nuvem fica com o mais adiantado; o recomeço não zera nem ele nem os presentes', () => {
        const a = { ...newUltimate('a', T), seen: T + DAY, played: 5 };
        const b = { ...newUltimate('a', T), seen: T + 9 * DAY, played: 1 };
        expect(ultimateOf(JSON.parse(JSON.stringify(a))).seen).toBe(T + DAY);
        expect(mergeUltimate(a, b).seen).toBe(T + 9 * DAY);
        expect(mergeUltimate(a, b).played).toBe(5);
        const old = { ...a, epoch: UT_EPOCH - 1, gifts: ['natal-2026', 'desafio-natal-1'] };
        expect(ultimateOf(old)).toMatchObject({ played: 0, seen: T + DAY, gifts: ['natal-2026', 'desafio-natal-1'] });
    });

    it('juntar nuvem x aparelho conta Desafio entregue, e no empate fica o de relógio mais novo (achado A3 do UT)', () => {
        const nuvem = { ...newUltimate('a', T), seen: T + DAY, played: 4, fichas: 320 };
        // o aparelho entregou a faxina (Mini + Fichas): antes o empate dava a nuvem e o prêmio sumia
        const faxina = { ...nuvem, sbc: { ...nuvem.sbc, n: 1, done: ['faxina'] }, fichas: 365, evMini: 1 };
        expect(mergeUltimate(nuvem, faxina)).toMatchObject({ fichas: 365, evMini: 1 });
        // só vendeu as repetidas (não conta no progresso): vale o que mexeu por último
        const vendeu = { ...nuvem, fichas: 365, seen: T + 2 * DAY };
        expect(mergeUltimate(nuvem, vendeu).fichas).toBe(365);
        expect(mergeUltimate(vendeu, nuvem).fichas).toBe(365);
        // empate de verdade: vale o `keep`
        expect(mergeUltimate(nuvem, { ...nuvem, fichas: 1 }).fichas).toBe(320);
    });
});

describe('Pick: vender e desfazer não sorteia de novo', () => {
    it('tirar uma carta do Clube só deixa a espécie dela entrar; as outras opções não mudam', () => {
        const golds = metalPools().ouro.slice(0, 20);
        const cards = golds.map((id, i) => ({ ...createInstance(id, new Rng('aud', `${i}`)), uid: `c${i}` }));
        const u = { ...newUltimate('aud', T), cards };
        const p: UtPick = { n: 3, min: 'ouro', exact: true, uid: 'shop-7', from: 'shop', ref: '' };
        const before = new Set(pickOptions(u, p).map((c) => c.speciesId));
        for (const x of cards) {
            const after = pickOptions({ ...u, cards: cards.filter((c) => c !== x) }, p).map((c) => c.speciesId);
            for (const id of after) expect(before.has(id) || id === x.speciesId).toBe(true);
        }
    });
});
