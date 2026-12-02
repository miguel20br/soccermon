import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({ get: async () => undefined, set: async () => {}, del: async () => {} }));
vi.mock('../../game/audio', () => ({ playCry: () => {} }));
vi.mock('./Tip', async () => {
    const { createElement: h } = await import('react');
    return { Tip: ({ children }: { children: unknown }) => h('span', null, children as never) };
});

import { existsSync } from 'node:fs';
import GORRO_CARTAS from '../../data/gorro-cartas.json';
import { createInstance, type PokemonInstance } from '../../engine/instance';
import { Rng } from '../../engine/rng';
import { NATAL_EVENT } from '../../engine/specials';
import { cardArt } from './PokeCard';
import { PokeCard2 } from './PokeCard2';

const card = (special: PokemonInstance['special']) =>
    renderToStaticMarkup(
        createElement(PokeCard2, {
            inst: { ...createInstance(144, new Rng('natal-144')), shiny: false, special },
            variant: 'metal',
        }),
    );

describe('carta do Evento de Natal', () => {
    it('desenha a edição de Natal no metal da nota, com a etiqueta Natal', () => {
        const html = card({ kind: 'evento', type: 'Ice', event: NATAL_EVENT });
        expect(html).toContain('pc2-natal');
        expect(html).toContain('nt-ouro');
        expect(html).toContain('nt-laco');
        expect(html).toContain('--nt-laco:url(');
        expect(html).toMatch(/>(Natal|Christmas)</);
        expect(html).not.toMatch(/Evento · Gelo|Event · Ice/);
    });

    it('a carta Evento de Gelo comum continua a de sempre', () => {
        const html = card({ kind: 'evento', type: 'Ice' });
        expect(html).not.toContain('pc2-natal');
        expect(html).not.toContain('--nt-');
        expect(html).toMatch(/Evento · Gelo|Event · Ice/);
    });

    it('a carta de Natal leva o gorro na arte e a comum não', () => {
        const natal = card({ kind: 'evento', type: 'Ice', event: NATAL_EVENT });
        expect(natal).toContain('assets/cards/natal/144.gif');
        for (const html of [card({ kind: 'evento', type: 'Ice' }), card(undefined)]) {
            expect(html).toContain('assets/cards/144.gif');
            expect(html).not.toContain('cards/natal');
            expect(html).not.toContain('--gorro');
        }
    });

    it('as 151 espécies têm o GIF com gorro (normal e shiny)', () => {
        for (let id = 1; id <= 151; id++)
            for (const shiny of [false, true]) {
                const a = cardArt({
                    speciesId: id,
                    shiny,
                    special: { kind: 'evento', type: 'Ice', event: NATAL_EVENT },
                });
                expect(a.src).toContain('cards/natal/');
                expect(existsSync(`public/${a.src}`), a.src).toBe(true);
                expect(a.grow).toBeGreaterThanOrEqual(0);
            }
    });

    it('sprite grande leva gorro grande (o pequeno sumia na carta), menos quem tem várias cabeças pequenas', () => {
        const varias = new Set(['103']); // Exeggutor: um gorrinho em cada cabeça
        for (const [id, g] of Object.entries(GORRO_CARTAS as Record<string, { t: string; m: number }>))
            if (g.m >= 72 && !varias.has(id)) expect(['grande', 'enorme'], id).toContain(g.t);
    });
});
