import { afterEach, describe, expect, it, vi } from 'vitest';
import { mediaQuery } from './media-query';

describe('mediaQuery', () => {
    afterEach(() => vi.unstubAllGlobals());

    it('pede o matchMedia uma vez por consulta, não a cada render', () => {
        const matchMedia = vi.fn((q: string) => ({ media: q, matches: false }));
        vi.stubGlobal('window', { matchMedia });
        for (let i = 0; i < 50; i++) mediaQuery('(orientation: portrait)');
        mediaQuery('(min-width: 900px)');
        expect(matchMedia).toHaveBeenCalledTimes(2);
        expect(mediaQuery('(orientation: portrait)').media).toBe('(orientation: portrait)');
    });
});
