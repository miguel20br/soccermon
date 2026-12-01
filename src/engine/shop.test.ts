import { describe, expect, it } from 'vitest';
import { computeAttributes } from './attributes';
import { species } from './data';
import { createInstance } from './instance';
import { applyModifiers, attributeModifiers } from './modifiers';
import { Rng } from './rng';
import { interestOf, packCards, rerollPrice, shopOffers, winEarnings } from './shop';
import { NATAL_EVENT } from './specials';
import { SPONSOR_FAMILY, SPONSOR_IDS } from './sponsors';

const rng = new Rng('t', 'shop-test');
const team = [6, 9, 3, 25, 143].map((id) => createInstance(id, rng));

describe('economia do Mercado', () => {
    it('vitória: 5 + gols (até 3) + sem sofrer gol + juros do guardado', () => {
        expect(winEarnings(5, 0, 12).total).toBe(5 + 3 + 2 + 2);
        expect(winEarnings(1, 2, 0).total).toBe(6);
        expect(winEarnings(5, 1, 0, ['fanclube']).goals).toBe(5);
        expect(winEarnings(1, 1, 0, ['ssanne']).total).toBe(9);
    });

    it('juros: 1 a cada 5, até 3 (Cassino: até 5)', () => {
        expect(interestOf(4)).toBe(0);
        expect(interestOf(14)).toBe(2);
        expect(interestOf(40)).toBe(3);
        expect(interestOf(40, ['cassino'])).toBe(5);
    });

    it('trocar a vitrine sobe 1 a cada vez; a Creche dá a 1ª', () => {
        expect([0, 1, 2].map((n) => rerollPrice(n))).toEqual([2, 3, 4]);
        expect(rerollPrice(0, ['creche'])).toBe(0);
        expect(rerollPrice(1, ['creche'])).toBe(3);
    });
});

describe('vitrine', () => {
    const base = { seed: 's1', stage: 0, reroll: 0, team, sponsors: [], eventType: null, captain: team[0] };

    it('mesma copa, mesma vitrine; trocar muda', () => {
        expect(shopOffers(base)).toEqual(shopOffers(base));
        expect(shopOffers({ ...base, reroll: 1 })).not.toEqual(shopOffers(base));
    });

    it('2 Pokémon, pacote, item e um Patrocínio que você não tem', () => {
        const kinds = shopOffers(base).map((o) => o.kind);
        expect(kinds.filter((k) => k === 'pokemon')).toHaveLength(2);
        expect(kinds).toContain('pack');
        expect(kinds).toContain('item');
        const all = SPONSOR_IDS.filter((id) => id !== 'silph');
        expect(shopOffers({ ...base, sponsors: all }).find((o) => o.kind === 'sponsor')).toMatchObject({ id: 'silph' });
        const loja = shopOffers({ ...base, sponsors: ['loja'] }).filter((o) => o.kind === 'pokemon');
        expect(loja).toHaveLength(3);
    });

    it('MT não vai mais pra vitrine (fica na recompensa do ginásio); a vaga é sempre um item', () => {
        for (let r = 0; r < 40; r++)
            for (const stage of [0, 1, 2]) {
                const kinds = shopOffers({ ...base, seed: `mt-${r}`, stage }).map((o) => o.kind);
                expect(kinds).not.toContain('tm');
                expect(kinds.filter((k) => k === 'item')).toHaveLength(1);
            }
    });

    it('pacote nunca sai de um tipo que o time já tem inteiro (pacote vazio travava o Mercado)', () => {
        const ghosts = [92, 93, 94, 1, 4].map((id) => createInstance(id, rng));
        for (let r = 0; r < 20; r++) {
            const pack = shopOffers({ ...base, reroll: r, team: ghosts, eventType: 'Ghost', captain: ghosts[2] }).find(
                (o) => o.kind === 'pack',
            );
            expect(pack?.kind === 'pack' && pack.type).not.toBe('Ghost');
            if (pack?.kind === 'pack')
                expect(packCards('s1', 0, pack.type, ghosts, [], null).length).toBeGreaterThan(0);
        }
    });

    it('no Evento de Natal o pacote é de Gelo', () => {
        for (let r = 0; r < 10; r++) {
            const pack = shopOffers({ ...base, reroll: r, eventType: NATAL_EVENT }).find((o) => o.kind === 'pack');
            expect(pack?.kind === 'pack' && pack.type).toBe('Ice');
        }
    });

    it('2 Patrocínios diferentes na vitrine (1 quando só falta 1)', () => {
        const sp = shopOffers(base).filter((o) => o.kind === 'sponsor');
        expect(sp).toHaveLength(2);
        expect(new Set(sp.map((o) => o.kind === 'sponsor' && o.id)).size).toBe(2);
        const all = SPONSOR_IDS.filter((id) => id !== 'silph');
        expect(shopOffers({ ...base, sponsors: all }).filter((o) => o.kind === 'sponsor')).toHaveLength(1);
    });

    it('Mercado antes da Final: só Patrocínio de campo (os de ₽ e de Mercado não valeriam mais)', () => {
        for (let r = 0; r < 20; r++)
            for (const o of shopOffers({ ...base, reroll: r, matchesLeft: 1 }))
                if (o.kind === 'sponsor') expect(SPONSOR_FAMILY[o.id]).toBe('campo');
    });

    it('pacote de tipo: só do tipo, sem repetir o time; Safari Zone abre 4', () => {
        for (const type of ['Fire', 'Ice', 'Ghost', 'Dragon']) {
            const cards = packCards('s1', 1, type, team, [], null);
            expect(cards.length).toBeGreaterThan(0);
            expect(cards.every((c) => species(c.speciesId).types.includes(type))).toBe(true);
            expect(cards.some((c) => team.some((t) => t.speciesId === c.speciesId))).toBe(false);
        }
        expect(packCards('s1', 1, 'Water', team, ['safari'], null)).toHaveLength(4);
    });
});

describe('Patrocínios de campo (carta = campo)', () => {
    const [charizard, blastoise] = team;
    const field = (sponsors: string[], role: 'ALA' | 'FIXO' | 'PIVO' | 'GK', who = blastoise) =>
        applyModifiers(
            computeAttributes(species(who.speciesId), who.level),
            attributeModifiers(who, { lineup: team, captain: charizard, role, sponsors }),
            role,
        );

    it('sem Patrocínio, nada muda', () => {
        expect(field([], 'ALA')).toEqual(field(['fanclube', 'cassino'], 'ALA'));
    });

    it('Bicicletaria só nos Alas; Torcida nos Fixos e Goleiro; Academia em todos', () => {
        expect(field(['bicicletaria'], 'ALA').pace).toBeGreaterThan(field([], 'ALA').pace);
        expect(field(['bicicletaria'], 'PIVO').pace).toBe(field([], 'PIVO').pace);
        expect(field(['torcida'], 'FIXO').strength).toBeGreaterThan(field([], 'FIXO').strength);
        expect(field(['torcida'], 'ALA').strength).toBe(field([], 'ALA').strength);
        expect(field(['academia'], 'PIVO').passing).toBeGreaterThan(field([], 'PIVO').passing);
    });

    it('Silph Co. só pro tipo do capitão; Master cresce com os outros Patrocínios', () => {
        expect(field(['silph'], 'ALA')).toEqual(field([], 'ALA'));
        const mods = (sponsors: string[]) =>
            attributeModifiers(charizard, { lineup: team, captain: charizard, role: 'PIVO', sponsors }).find(
                (m) => m.source === 'patrocinio',
            )?.add;
        expect(mods(['silph'])).toBe(3);
        expect(mods(['master'])).toBe(2);
        expect(mods(['master', 'loja', 'creche'])).toBe(4);
    });
});
