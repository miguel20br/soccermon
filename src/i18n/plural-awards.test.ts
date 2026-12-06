import { describe, expect, it } from 'vitest';
import { plural } from './index';
import { title as en } from './en/title';
import { title as pt } from './pt/title';

// a Chuteira de Ouro com 1 gol dizia "1 gols" (06/12)
describe('valores dos prêmios', () => {
    it('singular com 1', () => {
        expect(plural(pt.awards.bootV, 1, { v: 1 })).toBe('1 gol');
        expect(plural(pt.awards.bootV, 3, { v: 3 })).toBe('3 gols');
        expect(plural(en.awards.bootV, 1, { v: 1 })).toBe('1 goal');
        expect(plural(pt.awards.ballV, 1, { v: '7.5' })).toBe('nota 7.5');
    });
});
