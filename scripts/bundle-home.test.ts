import fs from 'node:fs';
import { describe, expect, it } from 'vitest';

// Desempenho do carregamento: o que todo mundo baixa no index-*.js.
describe('bundle da Home', () => {
    it('a galeria das cartas e a revisão de posições (dev, prévias) ficam fora do index-*.js', () => {
        const app = fs.readFileSync(new URL('../src/App.tsx', import.meta.url), 'utf8');
        expect(app).not.toMatch(/^import .*from '\.\/ui\/screens\/(CardGallery|PositionLab)'/m);
        expect(app).toMatch(/lazy\(\(\) => import\('\.\/ui\/screens\/CardGallery'\)/);
        expect(app).toMatch(/lazy\(\(\) => import\('\.\/ui\/screens\/PositionLab'\)/);
        // o CSS do UT vinha pela galeria: segue no index-*.css (o cartão do UT no menu de modos usa regras dele)
        expect(app).toContain("import './ui/ultimate/ultimate.css';");
    });
});
