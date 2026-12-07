import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Piso de letra (QA 0.11.0): nenhum texto da interface abaixo de 12 px. A carta (pokecard2.css) tem a escala decidida
// na galeria ?cards=1 e os labs são ferramentas internas: ficam de fora. O lint visual (npm run teleporte) confere o
// resultado na tela; este teste pega o número escrito no CSS antes de chegar lá.
const FORA = /pokecard2\.css$|retro-cards\.css$|-lab\.css$/;

function css(dir: string): string[] {
    return readdirSync(dir).flatMap((n) => {
        const p = join(dir, n);
        return statSync(p).isDirectory() ? css(p) : p.endsWith('.css') && !FORA.test(p) ? [p] : [];
    });
}

describe('letra mínima de 12 px no CSS', () => {
    it('font-size e font com px menor que 12', () => {
        const achados: string[] = [];
        for (const f of css('src')) {
            readFileSync(f, 'utf8')
                .split('\n')
                .forEach((l, i) => {
                    const fs = l.match(
                        /(?:font-size|--gs):\s*(?:var\([^,]+,\s*)?(?:max|min|clamp)?\(?\s*(\d+(?:\.\d+)?)px/,
                    );
                    const sh = l.match(/^\s*\d{3}\s+(\d+(?:\.\d+)?)px/);
                    const n = Number((fs ?? sh)?.[1]);
                    if ((fs || sh) && n < 12) achados.push(`${f}:${i + 1} ${l.trim()}`);
                });
        }
        expect(achados).toEqual([]);
    });
});
