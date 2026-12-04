import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('zzfx', () => ({ zzfx: () => undefined, ZZFX: {} }));
vi.mock('phaser', () => ({ default: {} }));
vi.mock('idb-keyval', () => ({ get: async () => undefined, set: async () => {}, del: async () => {} }));

import { heldFichas, heldPacks, type Reveal, revealDest, shiftReveal, useReveal } from '../../store/reveal';
import { Ultimate } from '../ultimate/Ultimate';
import { DEST_EL } from './RewardReveal';

const src = { kind: 'desafio', degrau: 1, total: 100, meus: 3 } as const;
const fichas = (n: number): Reveal => ({ item: { kind: 'fichas', n }, source: src });
const pack = (n: number): Reveal => ({ item: { kind: 'pack', pack: 'big', n }, source: src });

/** E-08 (ADR 0010): o prêmio voa até o lugar dele e o número de lá muda uma vez, quando ele chega. */
describe('Prêmio novo: o prêmio vai pro lugar dele', () => {
    it('pacote e Pick → Loja; Fichas → contador; título e enfeite → Perfil', () => {
        expect(revealDest({ kind: 'pack', pack: 'mini', n: 1 })).toBe('shop');
        expect(revealDest({ kind: 'pick', pick: { n: 3, min: 'prata', event: 'natal' } as never })).toBe('shop');
        expect(revealDest({ kind: 'fichas', n: 300 })).toBe('fichas');
        expect(revealDest({ kind: 'title', id: 'campeao' })).toBe('profile');
        expect(revealDest({ kind: 'ornament', id: 'x' })).toBe('profile');
    });

    it('a aba Loja e as Fichas do Time Ultimate existem com o seletor do voo', () => {
        const html = renderToStaticMarkup(createElement(Ultimate));
        expect(DEST_EL.shop).toBe('#ut-tab-shop');
        expect(html).toContain('id="ut-tab-shop"');
        expect(DEST_EL.fichas).toBe('.ut-wallet');
        expect(html).toContain('class="ut-wallet"');
    });

    it('o contador segura o valor até cada prêmio chegar: muda uma vez por prêmio, nunca antes', () => {
        const saved = 1000 + 300 + 50; // o save já tem os dois prêmios
        useReveal.setState({ queue: [fichas(300), pack(2), fichas(50)] });
        const shown = () => saved - heldFichas(useReveal.getState().queue);
        const shop = () => 5 - heldPacks(useReveal.getState().queue);
        const seen = [[shown(), shop()]];
        for (let i = 0; i < 3; i++) {
            shiftReveal();
            seen.push([shown(), shop()]);
        }
        expect(seen).toEqual([
            [1000, 3],
            [1300, 3],
            [1300, 5],
            [1350, 5],
        ]);
    });
});
