import { describe, expect, it } from 'vitest';
import { canPickMoves, showsMidEvo } from './card-modal';

describe('canPickMoves (botão "Golpes" da ficha curta)', () => {
    it('só na escalação, com o time destravado e fora da ficha de espécie', () => {
        expect(canPickMoves({ status: 'lineup' })).toBe(true);
        expect(canPickMoves({ status: 'lineup', lockedTeam: [] })).toBe(false);
        expect(canPickMoves({ status: 'playing' })).toBe(false);
        expect(canPickMoves({ status: 'lineup' }, true)).toBe(false);
        expect(canPickMoves(null)).toBe(false);
    });
});

describe('showsMidEvo (barra "Evolução x%" da ficha)', () => {
    it('só na Copa: carta do Time Ultimate e time sem evolução no meio da partida não mostram', () => {
        const ut = [{ uid: 'a' }];
        expect(showsMidEvo({ uid: 'b', evo: 3 }, ut)).toBe(true);
        expect(showsMidEvo({ uid: 'b' }, ut)).toBe(true);
        expect(showsMidEvo({ uid: 'a', evo: 0 }, ut)).toBe(false);
        expect(showsMidEvo({ uid: 'c', evo: -1e6 }, ut)).toBe(false);
        // as 5 do Pick do Time Ultimate ainda não estão no Clube: na tela do UT também não mostram
        expect(showsMidEvo({ uid: 'b', evo: 0 }, ut, true)).toBe(false);
    });
});
