import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// ADR 0011 (tudo se move): texto que troca no mesmo lugar não troca seco. O padrão é o `k-swap` (src/ui/motion.css):
// key nova no elemento, o React monta o novo e ele entra com fade. O `npm run teleporte` acusava estes como "trocou".
const read = (f: string) => readFileSync(f, 'utf8');

describe('k-swap: troca de texto com passagem', () => {
    it('a classe anima a entrada, sem prender o elemento (nem both nem forwards)', () => {
        const css = read('src/ui/motion.css');
        const rule = css.match(/\.k-swap\s*\{([^}]*)\}/)?.[1] ?? '';
        expect(rule).toMatch(/animation:\s*swap-in\b/);
        expect(rule).not.toMatch(/\b(both|forwards)\b/);
        expect(css).toMatch(/@keyframes swap-in\s*\{[^}]*opacity:\s*0/);
    });

    // cada troca que o teleporte achou nos fluxos (05/12/2026): o texto novo ganha key própria e entra com k-swap
    it.each([
        ['src/ui/screens/Draft.tsx', /<h1 key=\{title\} className="k-swap">/],
        ['src/ui/screens/Draft.tsx', /<p key=\{hint\} className="muted k-swap">/],
        ['src/ui/screens/Reward.tsx', /<h2 key=\{passing \? 'pass' : 'pick'\} className="k-swap">/],
        ['src/ui/screens/Reward.tsx', /<span key=\{chosen === i \? 'chosen' : 'pick'\} className="k-swap">/],
        ['src/ui/components/HallParade.tsx', /<span key=\{i < total \? 'skip' : 'close'\} className="k-swap">/],
        ['src/ui/components/MatchHud.tsx', /<span key=\{clock\.text \? clock\.main : 'minuto'\} className="k-swap">/],
    ])('%s troca com k-swap (%s)', (file, re) => {
        expect(read(file)).toMatch(re);
    });
});
