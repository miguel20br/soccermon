import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

// Desempenho do Time Ultimate: o 1º walkout do pacote travava ~0,5 s subindo o Phaser no toque.
describe('walkout do pacote', () => {
    it('a Loja roda o Phaser e a cena do walkout num momento ocioso, antes do toque no pacote', () => {
        const src = fs.readFileSync(new URL('./Ultimate.tsx', import.meta.url), 'utf8');
        expect(src).toMatch(/if \(tab !== 'shop'\) return;[\s\S]{0,200}preloadWalkout\(\)/);
    });
});
