import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Consertos da varredura de polimento da 0.10.1 (01/12/2026) que são só CSS ou JSX: o teste lê o código e cobra a
 * regra que o conserto põe (sem o conserto, falha). Os prints ficaram em `polimento-0101/consertos`.
 */
const src = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');

describe('polimento da 0.10.1', () => {
    it('celular: o botão de pegar carta (Escolher, Escalar, Contratar, Comprar, Tirar) tem 44 px de altura', () => {
        expect(src('./kit/kit.css')).toMatch(
            /@media \(max-width: 999px\) \{\s*\.btn:is\(\.fut-action, \.shop-buy\) \{\s*min-height: 44px;/,
        );
        // a recompensa deitada não encolhe o botão de volta
        expect(src('./styles.css')).not.toMatch(/\.reward-grid \.fut-action \{\s*min-height: 30px/);
    });

    it('Configurações: a página rola (sem lista presa no painel nem zoom de caber) e o Mais opções rola até o Som', () => {
        const css = src('./settings.css');
        expect(css).toMatch(/\.app:has\(> \.k-stage\.settings-screen\) \{\s*height: auto;\s*overflow: visible;/);
        expect(css).not.toMatch(/\.set-panel \{[^}]*overflow-y: auto/);
        expect(src('./screens/Settings.tsx')).toMatch(/getElementById\('set-more'\)[\s\S]{0,40}scrollIntoView/);
    });
});
