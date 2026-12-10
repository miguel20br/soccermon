import { describe, expect, it, vi } from 'vitest';

vi.mock('zzfx', () => ({ zzfx: () => undefined, ZZFX: {} }));
vi.mock('phaser', () => ({ default: {} }));
vi.mock('idb-keyval', () => ({ get: async () => undefined, set: async () => {}, del: async () => {} }));

import { evolveInstance } from '../../engine/evolution';
import { createInstance, type PokemonInstance } from '../../engine/instance';
import { Rng } from '../../engine/rng';
import type { MatchEvent } from '../../engine/state';
import { ratingAt } from '../rating';
import { evoNumbers } from './EvolutionOverlay';
import { matchReveals } from './MatchReveal';

const mon = (id: number, uid: string): PokemonInstance => ({ ...createInstance(id, new Rng(uid)), uid, shiny: false });
const evolve = (uid: string, from: number, into: number, team: 0 | 1 = 0): MatchEvent =>
    ({ type: 'evolve', by: 0, team, uid, from, into, role: 'ALA' }) as unknown as MatchEvent;
const at = () => 'ALA' as const;

/** E-02 (ADR 0010): entre o apito e o Resultado, cada evolução e o Destaque da partida, em fila, uma vez cada. */
describe('Evolução e Destaque antes do Resultado', () => {
    it('sem evolução nem Destaque, nada aparece (quem não teve não espera); evolução do rival fica de fora', () => {
        const a = mon(4, 'a');
        expect(matchReveals({ events: [] }, [a], null, at)).toEqual([]);
        expect(matchReveals({ events: [evolve('rival', 1, 2, 1)] }, [a], null, at)).toEqual([]);
    });

    it('uma por evolução, na ordem, e o Destaque por último; a carta de antes é a forma de antes, sem o selo', () => {
        // Charmander evolui duas vezes na partida e vira Destaque; o Poliwhirl evolui uma vez
        const c0 = mon(4, 'c');
        const c2 = {
            ...evolveInstance(evolveInstance(c0, 5, 'ALA'), 6, 'ALA'),
            special: { kind: 'destaque' as const },
        };
        const p1 = evolveInstance(mon(61, 'p'), 62, 'ALA');
        const events = [evolve('c', 4, 5), evolve('p', 61, 62), evolve('c', 5, 6)];
        const items = matchReveals({ events }, [c2, p1], 'c', at);
        expect(items.map((x) => [x.kind, x.before.speciesId, x.after.speciesId])).toEqual([
            ['evo', 4, 5],
            ['evo', 61, 62],
            ['evo', 5, 6],
            ['destaque', 6, 6],
        ]);
        // na evolução, a carta ainda não é Destaque; o Destaque chega com o selo na última
        expect(items[0].after.special).toBeUndefined();
        expect(items[2].after.special).toBeUndefined();
        expect(items[3].before.special).toBeUndefined();
        expect(items[3].after.special).toEqual({ kind: 'destaque' });
    });

    it('Destaque que sobe de nível e Ícone com o selo MVP: a carta de antes tem o nível de antes', () => {
        const d = { ...mon(25, 'd'), special: { kind: 'destaque' as const, level: 2 } };
        expect(matchReveals({ events: [] }, [d], 'd', at)[0].before.special).toEqual({ kind: 'destaque' });
        const i = { ...mon(150, 'i'), special: { kind: 'icone' as const, level: 1 } };
        expect(matchReveals({ events: [] }, [i], 'i', at)[0].before.special).toEqual({ kind: 'icone' });
    });
});

describe('saída da revelação pro Resultado (Miguel, 05/12: "tá só cortando seco")', () => {
    it('a última carta sai animada antes do Resultado e o chip chega pulando', async () => {
        const { readFileSync } = await import('node:fs');
        const src = readFileSync('src/ui/components/MatchReveal.tsx', 'utf8');
        const css = readFileSync('src/ui/components/match-reveal.css', 'utf8');
        const res = readFileSync('src/ui/screens/Result.tsx', 'utf8');
        expect(src).toContain('window.setTimeout(onDone, LEAVE_MS)');
        expect(css).toMatch(/\.mr-stage\.is-leaving \.mr-reveal\s*\{\s*animation: mr-leave/);
        expect(res).toContain('fresh={revealed > 0}');
    });
});

/** Achado do QA de 10/12: a tela cheia da partida dizia 71 → 82 e a carta do pós-jogo 68 → 84 (contas diferentes). */
describe('Nota da evolução na partida = nota da carta do pós-jogo', () => {
    it('a tela cheia usa a carta de verdade na vaga em que ele evoluiu', () => {
        const before = { ...mon(77, 'po'), level: 40 };
        const after = evolveInstance(before, 78, 'FIXO');
        const n = evoNumbers({
            team: 0,
            from: 77,
            into: 78,
            name: 'Ponyta',
            newName: 'Rapidash',
            shiny: false,
            before,
            after,
            role: 'FIXO',
        });
        expect([n.before.overall, n.after.overall]).toEqual([
            ratingAt(before, 'FIXO').rating,
            ratingAt(after, 'FIXO').rating,
        ]);
    });
});
