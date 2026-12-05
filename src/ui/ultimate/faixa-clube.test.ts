import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('zzfx', () => ({ zzfx: () => undefined, ZZFX: {} }));
vi.mock('phaser', () => ({ default: {} }));
vi.mock('idb-keyval', () => ({ get: async () => undefined, set: async () => {}, del: async () => {} }));

import { readFileSync } from 'node:fs';
import { FORMATIONS } from '../../engine/formations';
import { createInstance } from '../../engine/instance';
import { Rng } from '../../engine/rng';
import { useGame } from '../../store/game-store';
import { chemTotal } from '../../store/ultimate/chemistry';
import { STARTERS } from '../../store/ultimate/rules';
import { fillTeam, newUltimate, setMember, type UltimateSave } from '../../store/ultimate/ultimate';
import { chemOf } from './Chemistry';
import { Squad, stripCards, stripTap } from './Squad';

/**
 * Retorno do Miguel (05/12): "por que no Ultimate Team tem esse método arcaico de clicar, clicar no botão de trocar e
 * abrir um menu com os pokémons?". O Clube fica numa faixa embaixo da quadra: vaga marcada + carta da faixa = ela
 * entra, sem a lista de Trocar.
 */
const club = (): UltimateSave => {
    const rng = new Rng('faixa', 'clube');
    const team = [25, 6, 9, 68, 94, 65, 130].map((id) => createInstance(id, rng));
    const more = [1, 4, 7, 26, 59, 62, 76, 95, 106, 107, 115, 131, 143].map((id) => createInstance(id, rng));
    const u = newUltimate('faixa', Date.UTC(2026, 11, 5, 15));
    return { ...u, cards: [...team, ...more], team: fillTeam(u.team, team) };
};

describe('faixa do Clube no Elenco', () => {
    it('vaga marcada + carta da faixa: uma troca só, e a carta entra na vaga (a que saiu volta pra faixa)', () => {
        const u = club();
        useGame.setState({ ultimate: u });
        const set = vi.spyOn(useGame.getState(), 'ultimateSetMember');
        const out = u.team.order[2];
        const card = stripCards(u, 2)[0].c.uid;
        const r = stripTap(2, null, { uid: card });
        expect(r.held).toBeNull();
        if (r.place) useGame.getState().ultimateSetMember(...r.place);
        expect(set).toHaveBeenCalledTimes(1);
        expect(set).toHaveBeenCalledWith(2, card);
        const now = useGame.getState().ultimate;
        expect(now.team.order[2]).toBe(card);
        expect(stripCards(now, null).map((x) => x.c.uid)).toContain(out);
        set.mockRestore();
    });

    it('carta da faixa primeiro: fica marcada e entra na próxima vaga tocada; tocar nela de novo desmarca', () => {
        expect(stripTap(null, null, { uid: 'x' })).toEqual({ held: 'x' });
        expect(stripTap(null, 'x', { uid: 'x' })).toEqual({ held: null });
        expect(stripTap(null, 'x', { uid: 'y' })).toEqual({ held: 'y' });
        expect(stripTap(null, 'x', { slot: 6 })).toEqual({ place: [6, 'x'], held: null });
        // vaga tocada sem carta marcada: nada troca (a quadra cuida do toque)
        expect(stripTap(null, null, { slot: 1 })).toEqual({ held: null });
    });

    it('a faixa ordena pela vaga tocada: quem tem a posição primeiro, depois a nota na vaga, com a química do time', () => {
        const u = club();
        const slots = FORMATIONS[u.team.formation].slots;
        const now = chemTotal(chemOf(u).ch);
        for (let i = 0; i < STARTERS; i++) {
            const list = stripCards(u, i);
            expect(list).toHaveLength(u.cards.length - u.team.order.length);
            const rank = { main: 0, alt: 1, off: 2 };
            for (let k = 1; k < list.length; k++) {
                const a = list[k - 1].r;
                const b = list[k].r;
                expect(rank[a.fit] < rank[b.fit] || (a.fit === b.fit && a.rating >= b.rating)).toBe(true);
            }
            // tem alguém da posição no Clube: ele abre a faixa
            const main = list.filter((x) => x.r.fit === 'main');
            if (main.length) expect(list[0].r.fit).toBe('main');
            for (const x of list.slice(0, 3))
                expect(x.chem).toBe(chemTotal(chemOf({ ...u, team: setMember(u.team, i, x.c.uid) }).ch) - now);
            expect(slots[i]).toBeTruthy();
        }
        // sem vaga marcada: pela nota da carta, sem química
        const free = stripCards(u, null);
        expect(free.every((x, k) => k === 0 || free[k - 1].r.rating >= x.r.rating)).toBe(true);
        expect(free.every((x) => x.chem === 0)).toBe(true);
    });

    it('o Elenco desenha a faixa embaixo da quadra e não tem mais a lista de Trocar nem o botão Trocar', () => {
        const u = club();
        useGame.setState({ ultimate: u });
        // fora do navegador o zustand desenha o estado inicial (getInitialState): o Clube entra nele só pro desenho
        const init = useGame.getInitialState();
        const was = init.ultimate;
        Object.assign(init, { ultimate: u });
        const html = renderToStaticMarkup(createElement(Squad, { onPacks: () => undefined }));
        Object.assign(init, { ultimate: was });
        const strip = html.slice(html.indexOf('ut-strip'));
        const uids = [...strip.matchAll(/data-uid="([^"]+)"/g)].map((m) => m[1]);
        expect(uids).toEqual(stripCards(u, null).map((x) => x.c.uid));
        expect(html.indexOf('formation-board')).toBeLessThan(html.indexOf('ut-strip'));
        expect(html).not.toContain('ut-slot-sheet');
        const src = readFileSync(new URL('./Squad.tsx', import.meta.url), 'utf8');
        expect(src).not.toContain('SlotSheet');
        expect(src).not.toContain("t('ultimate.why.swap')");
    });
});
