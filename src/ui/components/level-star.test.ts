import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { LevelStar } from './LevelStar';

const star = (level: number) => renderToStaticMarkup(createElement(LevelStar, { level }));

describe('estrela do nível: um degrau por título', () => {
    // nível → [estrela, anel, gemas, coroa e brilho, miolo do Mestre]
    const CASES: [number, number, boolean, boolean, boolean, boolean][] = [
        [1, 0, false, false, false, false],
        [9, 0, false, false, false, false],
        [10, 1, false, false, false, false],
        [19, 1, false, false, false, false],
        [20, 2, true, false, false, false],
        [30, 3, true, true, false, false],
        [40, 4, true, true, true, false],
        [50, 5, true, true, true, true],
        [61, 5, true, true, true, true],
    ];
    it.each(CASES)('nível %i → estrela %i', (level, tier, ring, gems, crown, core) => {
        const html = star(level);
        expect(html).toContain(`lv-star-${tier}`);
        expect(html).toContain(`>${level}</b>`);
        expect(html.includes('lv-ring')).toBe(ring);
        expect((html.match(/<rect/g) ?? []).length).toBe(gems ? 4 : 0);
        expect(html.includes('lv-crown')).toBe(crown);
        expect(html.includes('lv-shine')).toBe(crown);
        expect(html.includes('lv-core')).toBe(core);
    });
});

it('a estrela mini (barra de cima) fica só com o metal e o miolo, sem anel nem coroa por cima do avatar', () => {
    const html = renderToStaticMarkup(createElement(LevelStar, { level: 50, mini: true }));
    expect(html).toContain('lv-star-5');
    expect(html).toContain('lv-core');
    expect(html).not.toContain('lv-crown');
    expect(html).not.toContain('lv-badge');
});
