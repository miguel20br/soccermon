import { describe, expect, it } from 'vitest';
import pkg from '../../package.json';
import { PATCH_NOTES, PATCH_NOTES_EN } from './patch-notes';

describe('datas das Novidades', () => {
    for (const [nome, lista] of [
        ['pt', PATCH_NOTES],
        ['en', PATCH_NOTES_EN],
    ] as const) {
        it(`${nome}: toda versão tem data válida e nunca sobe descendo a lista`, () => {
            for (const n of lista) expect(n.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
            for (const n of lista) expect(Number.isNaN(Date.parse(n.date))).toBe(false);
            for (let i = 1; i < lista.length; i++) expect(lista[i].date <= lista[i - 1].date).toBe(true);
        });
    }
});

describe('versão das Novidades', () => {
    it('a mais nova é a versão do jogo (o botão e o pontinho usam __APP_VERSION__ sem baixar as notas)', () => {
        const v = (pkg as { displayVersion?: string }).displayVersion ?? pkg.version;
        // a nota pronta da próxima versão (data no futuro, numa branch de integração) pode ficar na frente, com o
        // package.json ainda na anterior ou já na nova; no dia do lançamento a data chega e só vale a primeira
        const today = new Date().toISOString().slice(0, 10);
        for (const list of [PATCH_NOTES, PATCH_NOTES_EN]) {
            const aceitas = list.slice(0, list[0].date > today ? 2 : 1).map((n) => n.version);
            expect(aceitas).toContain(v);
        }
    });
});

describe('Novidades em inglês', () => {
    it('toda versão das notas em português tem a versão em inglês (sem ela, quem joga em inglês lia português)', () => {
        const en = new Set(PATCH_NOTES_EN.map((n) => n.version));
        expect(PATCH_NOTES.map((n) => n.version).filter((v) => !en.has(v))).toEqual([]);
    });
});
