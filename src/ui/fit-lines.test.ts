import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { linesThatFit } from './fit-lines';

// QA 0.11.1 (844x390, prêmio da Rota): a descrição do item cortava no meio, sem "…" ("ficam 20%" sem o "mais fortes").
// O clamp fixo do CSS (4 linhas) não alcançava a caixa que sobrava na carta baixa.
describe('descrição da carta termina numa linha inteira', () => {
    it('conta as linhas inteiras que cabem na caixa', () => {
        expect(linesThatFit(28, 15)).toBe(1); // a caixa do Silver Powder no 844x390: 1 linha, não 1,9
        expect(linesThatFit(44.99, 15)).toBe(3);
        expect(linesThatFit(45, 15)).toBe(3);
        expect(linesThatFit(60, 15)).toBe(4);
        expect(linesThatFit(10, 15)).toBe(0); // nem uma linha: some, o texto fica na folha ao tocar
        expect(linesThatFit(30, 0)).toBe(0);
    });

    it('as cartas de item e de MT (prêmio, Rota, Mercado) usam a descrição que se ajusta', () => {
        for (const f of ['screens/Reward.tsx', 'screens/Shop.tsx', 'components/TmTeach.tsx']) {
            const src = readFileSync(new URL(f, import.meta.url), 'utf8');
            expect(src, f).toContain('<FitDesc ');
            expect(src, f).not.toMatch(/<span className="tactic-desc">/);
        }
    });
});
