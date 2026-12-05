import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('zzfx', () => ({ zzfx: () => undefined, ZZFX: {} }));
vi.mock('phaser', () => ({ default: {} }));
vi.mock('idb-keyval', () => ({ get: async () => undefined, set: async () => {}, del: async () => {} }));

import { readFileSync } from 'node:fs';
import { FORMATIONS } from '../../engine/formations';
import { createInstance, viewInstance } from '../../engine/instance';
import { Rng } from '../../engine/rng';
import { useGame } from '../../store/game-store';
import { chemTotal } from '../../store/ultimate/chemistry';
import { STARTERS } from '../../store/ultimate/rules';
import { fillTeam, newUltimate, setMember, type UltimateSave } from '../../store/ultimate/ultimate';
import { metalOf } from '../rarity';
import { chemOf } from './Chemistry';
import { ClubStrip } from './ClubStrip';
import { stripCards, stripTap } from './club-pick';
import { Squad } from './Squad';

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

    it('a faixa ordena pela vaga tocada: quem joga na posição primeiro, pela nota na vaga, com a química do time', () => {
        const u = club();
        const slots = FORMATIONS[u.team.formation].slots;
        const now = chemTotal(chemOf(u).ch);
        for (let i = 0; i < STARTERS; i++) {
            const list = stripCards(u, i);
            expect(list).toHaveLength(u.cards.length - u.team.order.length);
            const rank = { main: 0, alt: 0, off: 1 };
            for (let k = 1; k < list.length; k++) {
                const a = list[k - 1].r;
                const b = list[k].r;
                expect(rank[a.fit] < rank[b.fit] || (rank[a.fit] === rank[b.fit] && a.rating >= b.rating)).toBe(true);
            }
            // tem alguém da posição no Clube: ele abre a faixa
            if (list.some((x) => x.r.fit !== 'off')) expect(list[0].r.fit).not.toBe('off');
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

/**
 * Retorno do Miguel (05/12, depois da faixa): "deve ter um jeito de ver todas elas num menu maior" e "um clique normal
 * deve selecionar a carta pra troca, um clique com o botão direito deve abrir o menu da carta, e no celular o usuário
 * deverá segurar a carta".
 */
describe('grade do Clube (Ver todas) e menu da carta', () => {
    const src = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
    const strip = (open: boolean, u = club()) =>
        renderToStaticMarkup(
            createElement(ClubStrip, {
                u,
                slot: 2,
                held: null,
                locked: false,
                open,
                onAll: () => undefined,
                onTap: () => undefined,
                onDrop: () => undefined,
            }),
        );

    it('a faixa tem o Ver todas; aberta, vira a grade com todas as cartas, na mesma ordem, e os filtros', () => {
        const u = club();
        const closed = strip(false, u);
        expect(closed).toContain('Ver todas · 13');
        expect(closed).not.toContain('ut-pos-seg');
        const open = strip(true, u);
        expect(open).toMatch(/class="panel ut-strip open"/);
        expect(open).toContain('ut-pos-seg');
        expect(open).toContain('aria-expanded="true"');
        const uids = [...open.matchAll(/data-uid="([^"]+)"/g)].map((m) => m[1]);
        expect(uids).toEqual(stripCards(u, 2).map((x) => x.c.uid));
    });

    it('filtro da grade por posição e metal, com a ordem e a química da faixa', () => {
        const u = club();
        const all = stripCards(u, 2);
        for (const f of [
            { pos: 'ALA' as const, metal: null },
            { pos: null, metal: 'ouro' as const },
            { pos: 'GK' as const, metal: 'prata' as const },
        ]) {
            const got = stripCards(u, 2, f);
            const want = all.filter(({ c }) => {
                const v = viewInstance(c);
                return (!f.pos || v.positions.includes(f.pos)) && (!f.metal || metalOf(v.overall) === f.metal);
            });
            expect(got.map((x) => [x.c.uid, x.chem])).toEqual(want.map((x) => [x.c.uid, x.chem]));
        }
    });

    it('escolheu a carta (na faixa ou na grade): ela entra e a grade fecha', () => {
        expect(src('./Squad.tsx')).toMatch(/setHeld\(null\);\s+setAll\(false\);\s+setMember\(i, uid\);/);
    });

    it('toque marca pra troca; botão direito, Shift+F10 e segurar (o tempo das dicas) abrem o menu, sem o do navegador', () => {
        const menu = src('./CardMenu.tsx');
        expect(menu).toContain("document.addEventListener('contextmenu', menu);");
        expect(menu).toMatch(
            /const menu = \(e: MouseEvent\) => \{\s+const el = cardOf\(e\.target\);\s+if \(!el\) return;\s+e\.preventDefault\(\);/,
        );
        expect(menu).toMatch(/\}, TIP_PRESS_MS\);/);
        expect(menu).toContain("e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')");
        expect(menu).toContain('role="menu"');
        expect(menu).toContain('role="menuitem"');
        // o 2º toque na mesma vaga não abre mais a carta nem a química: só o menu abre
        const lineup = src('../screens/Lineup.tsx');
        expect(lineup).toContain('} else if (!wide && !onMenu) {');
        expect(lineup).toContain('if (onMenu) return onMenu(selected);');
        const squad = src('./Squad.tsx');
        expect(squad).toContain('useCardMenuTrigger(');
        expect(squad).toMatch(/\{ label: t\('ultimate\.why\.card'\), onClick: \(\) => see\(c\) \}/);
        expect(squad).toMatch(/i >= 0 \? \[\{ label: t\('ultimate\.menu\.chem'\), onClick: \(\) => setWhy\(i\) \}\]/);
        expect(squad).not.toContain('useLongPress');
        // as cartas da faixa avisam que têm menu (leitor de tela e teclado)
        expect(strip(false)).toContain('aria-haspopup="menu"');
    });
});
