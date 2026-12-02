import fs from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

// Desempenho do carregamento: o dicionário em inglês é um pedaço à parte, só pra quem joga em inglês.
describe('dicionário em inglês sob demanda', () => {
    it('o i18n não importa o inglês de forma estática (senão ele volta pro pedaço de todo mundo)', () => {
        const src = fs.readFileSync(new URL('./index.ts', import.meta.url), 'utf8');
        expect(src).not.toMatch(/^import .* from '\.\/en(\/[^']*)?';/m);
        expect(src).toContain("import('./en')");
    });

    it('antes de chegar fica o português; setLang("en") baixa e troca, e quem assina é avisado', async () => {
        vi.resetModules();
        const i18n = await import('./index');
        expect(i18n.langReady('pt')).toBe(true);
        expect(i18n.langReady('en')).toBe(false);
        expect(i18n.t('common.ui.loading', undefined, 'en')).toBe(i18n.t('common.ui.loading', undefined, 'pt'));
        const heard = vi.fn();
        i18n.onLangLoaded(heard);
        i18n.setLang('en');
        expect(i18n.getLang()).toBe('pt');
        await i18n.loadLang('en');
        expect(heard).toHaveBeenCalled();
        expect(i18n.getLang()).toBe('en');
        expect(i18n.t('common.ui.loading')).not.toBe(i18n.t('common.ui.loading', undefined, 'pt'));
    });
});
