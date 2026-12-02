import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const DIR = new URL('.', import.meta.url).pathname;
const walk = (dir: string): string[] =>
    fs
        .readdirSync(dir, { withFileTypes: true })
        .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

// Desempenho da partida: `.setResolution()` depois do `add.text()` redesenha o texto (canvas e textura) uma 2ª vez.
describe('texto do Phaser', () => {
    it('a resolução vai no estilo da criação (`resolution`), não num setResolution depois', () => {
        const late = walk(DIR)
            .filter((f) => /\.ts$/.test(f) && !f.endsWith('.test.ts'))
            .flatMap((f) =>
                fs
                    .readFileSync(f, 'utf8')
                    .split('\n')
                    .map((l, i) => [l, i] as const)
                    .filter(([l]) => l.includes('.setResolution('))
                    .map(([, i]) => `${path.relative(DIR, f)}:${i + 1}`),
            );
        expect(late).toEqual([]);
    });
});
