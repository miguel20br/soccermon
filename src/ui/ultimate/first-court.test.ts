import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('zzfx', () => ({ zzfx: () => undefined, ZZFX: {} }));
vi.mock('phaser', () => ({ default: {} }));
vi.mock('idb-keyval', () => ({ get: async () => undefined, set: async () => {}, del: async () => {} }));
vi.stubGlobal('__SMOKE__', false);
vi.mock('react-dom', async (orig) => ({
    ...(await orig<typeof import('react-dom')>()),
    createPortal: (n: unknown) => n,
}));

import { useGame } from '../../store/game-store';
import { canPlay, newUltimate, openMany, type UltimateSave } from '../../store/ultimate/ultimate';
import { firstNext } from './FirstCourt';
import { Ultimate } from './Ultimate';

const AT = Date.UTC(2026, 11, 8, 15);
/** No servidor o zustand lê o estado inicial: o save do teste entra nele só durante o desenho. */
const home = (u: UltimateSave) => {
    const init = useGame.getInitialState();
    const was = init.ultimate;
    init.ultimate = u;
    try {
        return renderToStaticMarkup(createElement(Ultimate));
    } finally {
        init.ultimate = was;
    }
};

/**
 * E-05 (ADR 0010, aprovado pelo Miguel em 04/12): sem time, o Início é a quadra com o pacote em pé e o "Abrir"; com
 * time, o pacote some e volta o Início de sempre.
 */
describe('1º acesso do Time Ultimate: o pacote na quadra', () => {
    it('save novo: o pacote no chão, as 5 vagas, "0/5 NO TIME" e só o Abrir (sem blocos, sem balão do pacote)', () => {
        vi.useFakeTimers({ now: AT });
        const html = home(newUltimate('primeiro', AT));
        expect(html).toContain('ut-first');
        expect(html).toContain('ut-floorpack');
        expect(html.match(/class="ut-spot"/g)).toHaveLength(5);
        expect(html).toContain('0/5 NO TIME');
        expect(html).toContain('>Abrir</b>');
        // os textos repetidos do começo saíram: nem blocos, nem destaque, nem "Faltam N cartas"
        expect(html).not.toContain('ut-b-club');
        expect(html).not.toContain('ut-hl');
        expect(html).not.toContain('Faltam');
        vi.useRealTimers();
    });

    it('com os 5 titulares, o pacote some e o Início volta com o JOGAR', () => {
        vi.useFakeTimers({ now: AT });
        const u = openMany(newUltimate('primeiro', AT), AT, 'mini').u;
        expect(canPlay(u)).toBe(true);
        const html = home(u);
        expect(html).not.toContain('ut-floorpack');
        expect(html).not.toContain('ut-first');
        expect(html).toContain('ut-b-club');
        vi.useRealTimers();
    });

    it('o time só cai nas vagas depois que a abertura fecha; com Reduzir movimento, já fica pronto', () => {
        expect(firstNext('idle', false, false, false)).toBe('idle');
        expect(firstNext('idle', true, true, false)).toBe('idle');
        expect(firstNext('idle', true, false, false)).toBe('fill');
        expect(firstNext('idle', true, false, true)).toBe('ready');
        expect(firstNext('fill', true, false, false)).toBe('fill');
        expect(firstNext('ready', true, true, false)).toBe('ready');
    });
});
