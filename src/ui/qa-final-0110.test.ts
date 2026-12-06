import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { liga as ligaEn } from '../i18n/en/liga';
import { liga } from '../i18n/pt/liga';

/**
 * QA final da 0.11.0 (06/12/2026). Como no QA da 0.10.1, o teste lê o código e cobra a regra do conserto (sem ele,
 * falha). Prints em `qa-0110/final`.
 */
const src = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');

describe('QA final da 0.11.0', () => {
    it('draft do capitão em tela baixa (320x568 e deitado): o golpe máximo só com o nome, sem passar pra carta vizinha', () => {
        const css = src('./draft.css');
        const at = css.indexOf(
            '@media (max-height: 600px) and (orientation: portrait), (orientation: landscape) and (max-height: 520px) {',
        );
        expect(at).toBeGreaterThan(0);
        const block = css.slice(at, css.indexOf('\n}\n', at));
        expect(block).toMatch(/\.option-max \.type-icon \{\s*display: none;/);
        expect(block).toMatch(/\.option-max span \{\s*min-width: max-content;/);
    });

    it('posição no ranking (Copa do Dia e Liga) pelo dicionário: "3º" em português, "#3" em inglês', () => {
        expect(liga.rankPos).toBe('{n}º');
        expect(ligaEn.rankPos).not.toContain('º');
        for (const f of ['./screens/Daily.tsx', './screens/Liga.tsx']) expect(src(f)).not.toMatch(/pos\}º`/);
    });
});
