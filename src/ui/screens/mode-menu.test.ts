import { describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({ get: async () => undefined, set: async () => {}, del: async () => {} }));
vi.mock('../../game/audio', () => ({ playSfx: () => {}, playCry: () => {} }));
vi.stubGlobal('__APP_VERSION__', '0.0.0');
vi.stubGlobal('__SMOKE__', false);

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { en } from '../../i18n/en';
import { pt } from '../../i18n/pt';
import { myMon } from '../ambientes/metas';
import { cutTo, daysUntil, Head, modeTopics, passers, sliceTopics, soonDate, ULTIMATE_AT } from './ModeMenu';

describe('menu de modos', () => {
    it('o Modo Clássico lista a Copa do Dia (01/12: só Copa Relâmpago, Rota Índigo e Duelo)', () => {
        expect(modeTopics('atual', pt.home.modes.atual.topics, false)).toContain('Copa do Dia');
        expect(modeTopics('atual', en.home.modes.atual.topics, false)).toContain('Daily Cup');
    });

    it('aberto pelo Estádio tem o voltar no topo; na abertura do jogo, não (01/12: a tela não tinha saída)', () => {
        expect(renderToStaticMarkup(createElement(Head, { onBack: () => {} }))).toContain('mm-back');
        expect(renderToStaticMarkup(createElement(Head))).not.toContain('mm-back');
    });

    it('conta os dias até o Ultimate pra cima e para no zero', () => {
        expect(daysUntil(ULTIMATE_AT, new Date('2026-10-29T12:00:00-03:00'))).toBe(29);
        expect(daysUntil(ULTIMATE_AT, new Date('2026-11-26T23:00:00-03:00'))).toBe(1);
        expect(daysUntil(ULTIMATE_AT, new Date('2026-12-01T00:00:00-03:00'))).toBe(0);
    });

    it('o selo EM BREVE mostra o dia da estreia do Ultimate (de ULTIMATE_AT) e o ano do Modo História', () => {
        expect(soonDate('ultimate', 'pt')).toBe('27/11');
        expect(soonDate('ultimate', 'en')).toBe('Nov 27');
        expect(soonDate('historia', 'pt')).toBe('2027');
    });

    it('o corte do JOGAR leva o centro da quadra pro centro da tela, cobrindo tudo', () => {
        const r = (left: number, top: number, width: number, height: number) => ({ left, top, width, height });
        const view = r(0, 0, 390, 844);
        const scene = r(20, 80, 350, 280);
        const c = cutTo(scene, view, r(0, -100, 390, 1000)); // conteúdo rolado 100 px pra cima
        expect(c.s).toBeCloseTo(844 / 280);
        // o centro da quadra (195, 220 na tela = 195, 320 no conteúdo) cai no centro da tela
        expect(0 + 195 * c.s + c.x).toBeCloseTo(195);
        expect(-100 + 320 * c.s + c.y).toBeCloseTo(422);
    });
});

describe('quem toca a bola no Modo Copa', () => {
    it('o Pokémon do avatar puxa o triângulo e continua shiny (o menu mostrava o Mew shiny rosa)', () => {
        expect(passers(myMon(null, { kind: 'pokemon', speciesId: 151, shiny: true }))).toEqual([
            { id: 151, shiny: true },
            { id: 4 },
            { id: 7 },
        ]);
        expect(passers(myMon(null, { kind: 'pokemon', speciesId: 4 })).map((m) => m.id)).toEqual([4, 7, 1]);
        expect(passers(myMon(null, { kind: 'google' }))[0]).toEqual({ id: 25 });
        // na fatia o capitão vai grande na frente: sai da roda e o próximo entra
        expect(passers(myMon(null, { kind: 'pokemon', speciesId: 151 }), 151).map((m) => m.id)).toEqual([4, 7, 1]);
    });
});

describe('itens do Modo Clássico', () => {
    const topics = ['Copa Relâmpago', 'Rota Índigo', 'Duelo', 'Liga'];
    it('a Liga só aparece quando aparece no jogo (antes o menu prometia um modo escondido)', () => {
        expect(modeTopics('atual', topics, false)).not.toContain('Liga');
        expect(modeTopics('atual', topics, true)).toContain('Liga');
    });
    it('os outros modos não perdem item', () => {
        expect(modeTopics('ultimate', ['a', 'b'], false)).toEqual(['a', 'b']);
    });
});

describe('itens embaixo da linha de cada fatia', () => {
    it('o Ultimate mostra o "Zera a cada temporada"; o Modo História não repete a linha', () => {
        expect(sliceTopics('ultimate', ['Time da temporada', 'Abra pacotes', 'Zera a cada temporada'], false)).toEqual([
            'Zera a cada temporada',
        ]);
        expect(sliceTopics('historia', ['Os 8 ginásios', 'Insígnias de Kanto', 'Blue de rival'], false)).toEqual([]);
        expect(sliceTopics('atual', ['a', 'b', 'Liga'], false)).toEqual(['a', 'b']);
    });
});
