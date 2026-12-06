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
import { gridRect, ringLayout, withLeaving } from './elenco-layout';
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

    it('a faixa tem o Ver todas, com todas as cartas na ordem da vaga; nome comprido inteiro, num corpo menor', () => {
        const u = club();
        const closed = strip(false, u);
        expect(closed).toContain('Ver todas · 13');
        expect(closed).toContain('aria-expanded="false"');
        const uids = [...closed.matchAll(/data-uid="([^"]+)"/g)].map((m) => m[1]);
        expect(uids).toEqual(stripCards(u, 2).map((x) => x.c.uid));
        expect(closed).toMatch(/<span class="slot-name" data-long="true">Charmander<\/span>/);
        expect(closed).toMatch(/<span class="slot-name">Golem<\/span>/);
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
        expect(squad).toMatch(
            /\{ label: t\('ultimate\.why\.card'\), icon: 'cards' as const, onClick: \(\) => see\(c\) \}/,
        );
        expect(squad).toMatch(
            /\{ label: t\('ultimate\.menu\.chem'\), icon: 'max' as const, onClick: \(\) => setWhy\(i\) \}/,
        );
        expect(squad).not.toContain('useLongPress');
        // as cartas da faixa avisam que têm menu (leitor de tela e teclado)
        expect(strip(false)).toContain('aria-haspopup="menu"');
    });
});

/**
 * Revisão do Elenco (05/12, o Miguel: "interessante, mas dá pra dar uma revisada"): o menu da carta vira um anel de
 * ícones em volta dela, a vaga marcada brilha, a grade sobe pela metade de baixo com a quadra à vista, menos texto fixo
 * e cartas que saem pelo filtro saem animadas.
 */
describe('revisão do Elenco', () => {
    const src = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');

    it('anel de ações: nada sai da tela, nem com a carta na beirada do celular (320x568, abas embaixo)', () => {
        const view = { left: 4, top: 4, right: 316, bottom: 500 };
        const card = (x: number, y: number) => ({ left: x, top: y, right: x + 62, bottom: y + 70 });
        for (const c of [card(4, 4), card(254, 4), card(4, 420), card(254, 420), card(129, 200), card(200, 200)])
            for (const n of [3, 5, 7]) {
                const ring = ringLayout(c, n, view, 44);
                for (const p of ring.spots) {
                    expect(ring.cx + p.x - 22).toBeGreaterThanOrEqual(view.left);
                    expect(ring.cx + p.x + 22).toBeLessThanOrEqual(view.right);
                    expect(ring.cy + p.y - 22).toBeGreaterThanOrEqual(view.top);
                    expect(ring.cy + p.y + 22).toBeLessThanOrEqual(view.bottom);
                }
                // botões de 44 sem encostar um no outro
                for (let k = 1; k < n; k++) {
                    const [a, b] = [ring.spots[k - 1], ring.spots[k]];
                    expect(Math.hypot(b.x - a.x, b.y - a.y)).toBeGreaterThanOrEqual(44);
                }
            }
        // longe da beirada: o anel inteiro, centrado na carta, com o topo livre pro nome
        const mid = ringLayout(card(129, 200), 6, view, 44);
        expect([mid.cx, mid.cy]).toEqual([160, 235]);
        expect(mid.nameY).toBe(-mid.r);
        expect(Math.min(...mid.spots.map((p) => p.y))).toBeGreaterThan(-mid.r * Math.cos((39 * Math.PI) / 180));
        // na beirada direita: meio anel do lado esquerdo (não por cima da própria carta), o nome em cima da carta
        const edge = ringLayout(card(254, 200), 6, view, 44);
        expect(edge.spots.every((p) => p.x < 0)).toBe(true);
        expect(edge.cx).toBe(285);
        const ring = src('./CardMenu.tsx');
        expect(ring).toContain('<HudIcon kind={it.icon');
        expect(ring).not.toContain('{it.label}</button>');
    });

    it('a grade sobe pela metade de baixo, acima da barra de abas, e a página leva a vaga marcada pro meio de cima', () => {
        const g = gridRect({ left: 12, top: 900, right: 378, bottom: 1010 }, 779, 640);
        expect(g).toMatchObject({ left: 12, width: 366, height: 390, top: 389 });
        expect(g.top + g.height).toBe(779);
        // a vaga (centro em 640) vai pra 194,5: o meio do que sobra em cima da grade
        expect(Math.abs(640 - g.scroll - g.top / 2)).toBeLessThanOrEqual(1);
        expect(gridRect({ left: 0, top: 0, right: 10, bottom: 10 }, 800, null).scroll).toBe(0);
        const strip = src('./ClubStrip.tsx');
        expect(strip).toContain('const g = gridRect(r, floorOf(), a ? (a.top + a.bottom) / 2 : null);');
        expect(src('./ultimate.css')).toMatch(/\.panel\.ut-strip\.open \{\s+position: fixed;/);
    });

    it('carta que sai pelo filtro fica no lugar até a animação acabar; a que foi pro time não (ela voa pra vaga)', () => {
        const it = (uid: string) => ({ c: { uid } });
        const out = withLeaving([it('a'), it('b'), it('c'), it('d')], [it('a'), it('c')], ['d']);
        expect(out.map((x) => [x.c.uid, !!x.leaving])).toEqual([
            ['a', false],
            ['b', true],
            ['c', false],
        ]);
        expect(src('./ultimate.css')).toMatch(
            /\.ut-strip \.slot\.leaving \{\s+pointer-events: none;\s+animation: ut-strip-out/,
        );
    });

    it('a vaga marcada brilha e pulsa; o resto só escurece um pouco, sem pintar as vagas de verde e vermelho', () => {
        const css = src('./ultimate.css');
        expect(css).toMatch(
            /\.ut-panel :is\(\.formation-board, \.ut-strip\) \.slot\.selected \{[^}]*outline: 3px solid var\(--yellow\);[^}]*animation: ut-sel-pulse/,
        );
        expect(css).toMatch(/\.ut-panel \.formation-board \.slot\.dim \{\s+opacity: 1;\s+filter: brightness\(0\.72\)/);
        expect(css).toMatch(
            /\.ut-panel \.formation-board \.slot\.sc:is\(\.proj-good, \.proj-bad\) \{[^}]*background: var\(--metal-base\);/,
        );
        // o número da projeção no meio do lado (em cima encostava no GOLEIRO, embaixo nos losangos), só 8 px pra fora
        // (mais que isso entrava na vaga vizinha)
        expect(css).toMatch(
            /\.ut-panel \.formation-board \.proj-badge \{\s+top: 50%;[^}]*left: -8px;\s+right: auto;/,
        );
    });

    it('sem as dicas fixas em volta da quadra no Elenco (a regra mora no balão e no "?")', () => {
        const u = club();
        useGame.setState({ ultimate: u });
        const init = useGame.getInitialState();
        const was = init.ultimate;
        Object.assign(init, { ultimate: u, records: { ...init.records, cups: 0 } });
        const html = renderToStaticMarkup(createElement(Squad, { onPacks: () => undefined }));
        Object.assign(init, { ultimate: was });
        expect(html).not.toContain('Substituir troca quem cansou');
        expect(html).not.toContain('Toque em dois pra trocar de vaga');
        expect(src('../screens/Lineup.tsx')).toContain('const firstCup = useFirstCup() && !quiet;');
    });
});
