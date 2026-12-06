import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/** Ajustes de tela da 0.11.0 que são só CSS: o teste lê a regra que o conserto põe (sem o conserto, falha). */
const src = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
const rule = (css: string, sel: string) => {
    const i = css.indexOf(`\n${sel} {`);
    expect(i, `regra ${sel}`).toBeGreaterThan(-1);
    return css.slice(i, css.indexOf('}', i));
};

describe('ajustes da 0.11.0', () => {
    it('mapa da Rota: o sprite do prêmio cabe no rótulo (passava 5 px e encostava no círculo da casa)', () => {
        const css = src('./long-cup.css');
        const gift = rule(css, '.cm-node .cm-node-gift');
        expect(gift).not.toMatch(/margin:\s*-\d/);
        expect(rule(css, '.cm-node .cm-label:has(.cm-node-gift)')).toContain('align-items: center');
        // o balanço não sobe nem desce (subir passava do rótulo)
        const float = css.slice(css.indexOf('@keyframes cm-gift-float'), css.indexOf('@keyframes cm-gift-float') + 120);
        expect(float).not.toContain('translate');
    });
});
