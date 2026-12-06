import { afterEach, describe, expect, it } from 'vitest';
import { FUTSAL_5 } from './config';
import { EVO_THRESHOLD, evolveInstance, holdCharge, holdsEvolution } from './evolution';
import { createInstance, type PokemonInstance, viewInstance } from './instance';
import { EVERSTONE, ITEM_IDS, RIVAL_ITEM_IDS, rotaItemIds } from './items';
import { applyModifiers, attributeModifiers, cardAttributes } from './modifiers';
import { Rng } from './rng';
import { runMatch } from './runners/batch-runner';

/** Pedra Eterna (atrás de bandeira): segura a evolução, acumula carga e solta a carga ao evoluir. */
const rng = new Rng('pedra-eterna');
const mon = (id: number, extra: Partial<PokemonInstance> = {}): PokemonInstance => ({
    ...createInstance(id, rng),
    uid: `pedra-${id}`,
    ...extra,
});
const team = (ps: PokemonInstance[]) => ({
    name: 'Time',
    lineup: ps,
    bench: [],
    tactic: 'balanced' as const,
    color: 0x3a7bd5,
    formation: '1-2-1' as const,
    captainUid: ps[0].uid,
    manualSubs: true,
});
// barra cheia em todo mundo do seu time (Kadabra, Haunter, Graveler, Machoke e um Bulbasaur no gol)
const full = (item: string | null) => [64, 93, 75, 67, 1].map((id) => mon(id, { evo: EVO_THRESHOLD, item }));
const rival = () => [95, 111, 27, 50, 66].map((id) => ({ ...mon(id), uid: `rival-${id}` }));

afterEach(() => {
    EVERSTONE.live = false;
});

describe('Pedra Eterna', () => {
    it('segura a evolução: com a barra cheia ninguém evolui e o momento da pedra sai uma vez por Pokémon', () => {
        const sem = runMatch(FUTSAL_5, team(full(null)), team(rival()), 'pedra-segura');
        expect(sem.events.some((e) => e.type === 'evolve' && e.team === 0)).toBe(true);

        const com = runMatch(FUTSAL_5, team(full('everstone')), team(rival()), 'pedra-segura');
        expect(com.events.filter((e) => e.type === 'evolve' && e.team === 0)).toEqual([]);
        const held = com.events.flatMap((e) => (e.type === 'evolveHeld' ? [e] : []));
        expect(held.length).toBeGreaterThan(0);
        expect(new Set(held.map((e) => e.uid)).size).toBe(held.length);
        expect(held.every((e) => e.charge === 1 && e.gained)).toBe(true);
    });

    it('a carga acumula +1 por partida com a barra passando do limite, até 3, e a barra para no limite', () => {
        let p = mon(93, { item: 'everstone', evo: 6 });
        p = holdCharge(p, 9, EVO_THRESHOLD);
        expect(p.held).toBeUndefined();
        expect(p.evo).toBe(9);
        for (const want of [1, 2, 3, 3]) {
            p = holdCharge(p, (p.evo ?? 0) + 8, EVO_THRESHOLD);
            expect(p.held).toBe(want);
            expect(p.evo).toBe(EVO_THRESHOLD);
        }
        // no teto, o momento da pedra sai sem gomo novo
        const cheia = runMatch(
            FUTSAL_5,
            team(full('everstone').map((x) => ({ ...x, held: 3 }))),
            team(rival()),
            'pedra-teto',
        );
        const held = cheia.events.flatMap((e) => (e.type === 'evolveHeld' ? [e] : []));
        expect(held.length).toBeGreaterThan(0);
        expect(held.every((e) => e.charge === 3 && !e.gained)).toBe(true);
    });

    it('tirar a pedra: evolui na partida seguinte e a carga vira +1 em tudo por partida guardada', () => {
        const guardado = full(null).map((x) => ({ ...x, held: 2 }));
        const m = runMatch(FUTSAL_5, team(guardado), team(rival()), 'pedra-tirou');
        const evo = m.events.find((e) => e.type === 'evolve' && e.team === 0);
        expect(evo?.type === 'evolve' && evo.held).toBe(2);

        const haunter = mon(93, { held: 2 });
        const gengar = evolveInstance(haunter, 94);
        const sem = evolveInstance(mon(93), 94);
        expect(gengar.held).toBeUndefined();
        expect(gengar.heldBonus).toBe(2);
        const a = viewInstance(gengar).attributes;
        const b = viewInstance(sem).attributes;
        for (const k of Object.keys(b) as (keyof typeof b)[]) expect(a[k]).toBe(Math.min(99, b[k] + 2));
    });

    it('+10% em tudo enquanto segura (só em quem ainda evolui), menos que a Eviolite', () => {
        const kadabra = mon(64);
        const pedra = cardAttributes({ ...kadabra, item: 'everstone' }).field;
        const nada = cardAttributes(kadabra).field;
        const evio = cardAttributes({ ...kadabra, item: 'eviolite' }).field;
        expect(pedra.passing).toBeGreaterThan(nada.passing);
        expect(pedra.passing).toBeLessThan(evio.passing);
        expect(attributeModifiers({ ...kadabra, item: 'everstone' }).find((m) => m.ref === 'everstone')?.factor).toBe(
            1.1,
        );
        // Alakazam não evolui: a pedra não faz nada e não segura nada
        const alakazam = mon(65, { item: 'everstone' });
        expect(holdsEvolution(alakazam)).toBe(false);
        expect(applyModifiers(viewInstance(alakazam).attributes, attributeModifiers(alakazam))).toEqual(
            applyModifiers(viewInstance(alakazam).attributes, attributeModifiers({ ...alakazam, item: null })),
        );
    });

    it('save antigo (sem os campos novos): evolui e soma como antes, sem `held`/`heldBonus` no save', () => {
        const antigo = mon(93, { evo: 3 });
        const gengar = evolveInstance(antigo, 94);
        expect('held' in gengar || 'heldBonus' in gengar).toBe(false);
        expect(holdsEvolution(antigo)).toBe(false);
        expect(JSON.parse(JSON.stringify(gengar))).toEqual(gengar);
    });

    it('bandeira: desligada, a pedra não entra em sorteio nenhum; ligada, só nos itens da Rota', () => {
        expect(ITEM_IDS).not.toContain('everstone');
        expect(RIVAL_ITEM_IDS).not.toContain('everstone');
        expect(rotaItemIds()).toEqual(ITEM_IDS);
        EVERSTONE.live = true;
        expect(rotaItemIds()).toContain('everstone');
        expect(ITEM_IDS).not.toContain('everstone');
    });
});
