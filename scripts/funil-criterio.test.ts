import { describe, expect, it } from 'vitest';
import { ehMaratona, ehVersaoAntiga, versoesRecentes } from './funil-criterio';

describe('critério do funil do stats', () => {
    it('maratona é mais de 20 copas', () => {
        expect(ehMaratona(20)).toBe(false);
        expect(ehMaratona(21)).toBe(true);
    });
    // PATCH_NOTES vem do mais novo pro mais antigo
    const notas = [
        { version: '0.9.53', date: '2026-11-24' },
        { version: '0.9.52.3', date: '2026-11-17' },
        { version: '0.9.52.2', date: '2026-11-17' },
        { version: '0.9.52.1', date: '2026-11-17' },
        { version: '0.9.52', date: '2026-11-14' },
        { version: '0.9.51', date: '2026-11-08' },
        { version: '0.9.50', date: '2026-11-02' },
    ];
    it('hotfixes no mesmo dia não esvaziam o funil: conta pela data de lançamento (7 dias)', () => {
        // 18/11 à noite em Brasília: tudo lançado desde 11/11, mais a 0.9.51, que estava no ar no começo da janela
        const r = versoesRecentes(notas, new Date('2026-11-18T22:00:00-03:00'));
        expect([...r].sort()).toEqual(['0.9.51', '0.9.52', '0.9.52.1', '0.9.52.2', '0.9.52.3']);
        expect(ehVersaoAntiga('0.9.52', r)).toBe(false);
        expect(ehVersaoAntiga('0.9.50', r)).toBe(true);
        expect(ehVersaoAntiga(undefined, r)).toBe(false);
    });
    it('semana sem lançamento: fica a versão no ar', () => {
        const r = versoesRecentes(notas, new Date('2026-12-10T12:00:00-03:00'));
        expect([...r]).toEqual(['0.9.53']);
    });
    it('versão com data depois do fim (outra janela) não entra', () => {
        const r = versoesRecentes(notas, new Date('2026-11-20T12:00:00-03:00'));
        expect(r.has('0.9.53')).toBe(false);
    });
});
