import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const SRC = new URL('../src/', import.meta.url).pathname;
const read = (f: string) => fs.readFileSync(path.join(SRC, f), 'utf8');
const walk = (dir: string): string[] =>
    fs
        .readdirSync(dir, { withFileTypes: true })
        .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

// Desempenho do carregamento: o que todo mundo baixa no index-*.js antes do JOGAR.
describe('bundle da Home', () => {
    it('a galeria das cartas e a revisão de posições (dev, prévias) ficam fora do index-*.js', () => {
        const app = read('App.tsx');
        expect(app).not.toMatch(/^import .*from '\.\/ui\/screens\/(CardGallery|PositionLab)'/m);
        expect(app).toMatch(/lazy\(\(\) => import\('\.\/ui\/screens\/CardGallery'\)/);
        expect(app).toMatch(/lazy\(\(\) => import\('\.\/ui\/screens\/PositionLab'\)/);
    });

    it('as telas da copa, do Duelo e do Perfil vêm do pedaço à parte (ui/telas.ts), não de import estático', () => {
        const app = read('App.tsx');
        const telas = [...read('ui/telas.ts').matchAll(/from '\.\/([^']+)'/g)].map((m) => m[1]);
        expect(telas.length).toBeGreaterThan(10);
        for (const t of telas) expect(app).not.toContain(`from './ui/${t}'`);
        expect(app).not.toMatch(/^import .*from '\.\/ui\/telas'/m);
        expect(read('ui/telas-lazy.tsx')).toContain("import('./telas')");
    });

    it('o CSS da primeira pintura vem só do ui/base.css, numa ordem fixa (a divisão do JS não mexe na cascata)', () => {
        const base = [...read('ui/base.css').matchAll(/@import "([^"]+)";/g)].map((m) => path.join(SRC, 'ui', m[1]));
        expect(base.length).toBeGreaterThan(40);
        for (const f of base) expect(fs.existsSync(f), f).toBe(true);
        const inBase = new Set(base);
        // um componente importando uma folha da base criava outra cópia dela num pedaço de JS (e outra ordem)
        const twice: string[] = [];
        for (const f of walk(SRC).filter((f) => /\.tsx?$/.test(f))) {
            for (const m of fs.readFileSync(f, 'utf8').matchAll(/^import '(\.[^']+\.css)';/gm))
                if (inBase.has(path.join(path.dirname(f), m[1]))) twice.push(`${path.relative(SRC, f)} → ${m[1]}`);
        }
        expect(twice).toEqual([]);
        expect(read('main.tsx')).toContain("import './ui/base.css';");
    });
});
