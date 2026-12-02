import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// o pedaço de verdade puxa as telas todas (e o Phaser); aqui basta uma tela de mentira
vi.mock('./telas', () => ({ Help: () => createElement('p', null, 'ajuda') }));

const { loadTelas, tela } = await import('./telas-lazy');

describe('telas fora da Home (telas-lazy)', () => {
    it('a promessa do pedaço, depois de baixada, diz ao use() do React que já resolveu (desenha sem suspender)', async () => {
        const m = await loadTelas();
        const p = loadTelas() as Promise<unknown> & { status?: string; value?: unknown };
        expect(p.status).toBe('fulfilled');
        expect(p.value).toBe(m);
        const Help = tela('Help');
        expect(renderToString(createElement(Help))).toContain('ajuda');
    });

    it('o use() é chamado sempre: o "mod ?? use(...)" fazia o React acusar use() condicional ao abrir direto numa tela', () => {
        const src = readFileSync(new URL('./telas-lazy.tsx', import.meta.url), 'utf8');
        expect(src).toContain('use(loadTelas())');
        expect(src).not.toMatch(/=\s*mod\s*\?\?\s*use\(/);
    });
});
