import { type PointerEvent as ReactPointerEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { viewInstance } from '../../engine/instance';
import { useT } from '../../i18n/react';
import { useGame } from '../../store/game-store';
import type { UltimateSave } from '../../store/ultimate/ultimate';
import { usePixelFit } from '../ambientes/sprite-scale';
import { CountText } from '../components/CountUp';
import { cardLook } from '../components/FormationBoard';
import { cardArt } from '../components/PokeCard';
import { TIP_PRESS_MS } from '../components/Tip';
import { metalLabel } from '../rarity';
import { reduceMotionOn } from '../reduce-motion';
import { useSwapMotion } from '../swap-motion';
import { uiZoom } from '../ui-zoom';
import { Chip, METALS, POSITIONS } from './Club';
import { type ClubFilter, stripCards } from './club-pick';

/** Quanto o dedo anda antes de virar arrasto. */
const DRAG_PX = 8;
/** Arrastando perto da borda da tela, a página rola. */
const EDGE_PX = 56;
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const NO_FILTER: ClubFilter = { pos: null, metal: null };

/**
 * Nada teleporta: cada carta da troca sai de onde estava (`from`, a tela de antes) e desliza até o lugar novo; a que
 * entrou fica à vista (a grade fechou embaixo dela).
 */
export function flyFrom(room: HTMLElement, from: Map<string, DOMRect>, show?: string) {
    for (const [uid, r] of from) {
        const el = room.querySelector<HTMLElement>(`[data-uid="${CSS.escape(uid)}"]`);
        if (!el) continue;
        // a que voltou pra faixa aparece nela (podia cair fora da rolagem)
        const sc = el.closest<HTMLElement>('.ut-strip-scroll');
        if (sc) sc.scrollLeft = el.offsetLeft - (sc.clientWidth - el.offsetWidth) / 2;
        if (el.animate && !reduceMotionOn()) {
            const b = el.getBoundingClientRect();
            const z = uiZoom(el);
            el.animate(
                [
                    { translate: `${(r.left - b.left) / z}px ${(r.top - b.top) / z}px`, zIndex: 5 },
                    { translate: '0 0', zIndex: 5 },
                ],
                { duration: 260, easing: EASE },
            );
        }
        if (uid === show) el.scrollIntoView({ block: 'nearest', behavior: reduceMotionOn() ? 'auto' : 'smooth' });
    }
}

/** A vaga da quadra (ou do banco) do Elenco debaixo do ponto. */
function slotAt(x: number, y: number): HTMLElement | null {
    return document.elementFromPoint(x, y)?.closest<HTMLElement>('.ut-panel .formation-board .slot[data-uid]') ?? null;
}

/**
 * A faixa do Clube embaixo da quadra (rola de lado), com o visual das vagas da prancheta. Com uma vaga marcada, as
 * cartas se ordenam por ela e cada uma mostra quanto a química do time muda. "Ver todas" abre a grade no lugar dela
 * (a faixa cresce e as cartas deslizam pra grade), com filtro por posição e metal. Tocar numa carta (ou arrastar até
 * uma vaga) chama `onTap`/`onDrop`; quem decide a troca é o Elenco.
 */
export function ClubStrip({
    u,
    slot,
    held,
    locked,
    open,
    onAll,
    onTap,
    onDrop,
}: {
    u: UltimateSave;
    slot: number | null;
    held: string | null;
    locked: boolean;
    /** A grade aberta (o Clube inteiro). */
    open: boolean;
    onAll: (open: boolean) => void;
    onTap: (uid: string) => void;
    onDrop: (i: number, uid: string, from: DOMRect) => void;
}) {
    const { t, d } = useT();
    const [filter, setFilter] = useState(NO_FILTER);
    const f = open ? filter : NO_FILTER;
    const list = useMemo(() => stripCards(u, slot, f), [u, slot, f]);
    const all = useMemo(() => stripCards(u, null).length, [u]);
    const box = useRef<HTMLElement>(null);
    const scroller = useRef<HTMLDivElement>(null);
    const track = useRef<HTMLDivElement>(null);
    usePixelFit(track);
    // a ordem nova (outra vaga, filtro, faixa virando grade): as cartas deslizam, medidas na trilha (que rola junto)
    useSwapMotion(track, `${list.map((x) => x.c.uid).join()}|${open}`);
    // a faixa cresce até a grade (e encolhe de volta): a altura anda, a página não pula
    const lastH = useRef(0);
    const wasOpen = useRef(open);
    useLayoutEffect(() => {
        const el = box.current;
        if (!el) return;
        const h = el.offsetHeight;
        const from = lastH.current;
        lastH.current = h;
        if (wasOpen.current === open) return;
        wasOpen.current = open;
        if (!open) setFilter(NO_FILTER);
        // aberta: depois de crescer, a grade sobe até a tela
        const show = () => {
            if (open) el.scrollIntoView({ block: 'nearest', behavior: reduceMotionOn() ? 'auto' : 'smooth' });
        };
        if (!from || from === h || !el.animate || reduceMotionOn()) {
            show();
            return;
        }
        el.animate([{ height: `${from}px` }, { height: `${h}px` }], { duration: 280, easing: EASE }).finished.then(
            show,
            () => undefined,
        );
    });
    useEffect(() => {
        if (slot === null || open) return;
        const behavior = reduceMotionOn() ? 'auto' : 'smooth';
        scroller.current?.scrollTo({ left: 0, behavior });
        // celular: a faixa sobe até a tela (ficava embaixo da dobra), se a vaga marcada continuar à vista
        const r = scroller.current?.getBoundingClientRect();
        const at = document.querySelector('.ut-panel .formation-board .slot.selected')?.getBoundingClientRect();
        // a barra de abas embaixo (no celular deitado ela fica do lado)
        const tabs = document.querySelector('.ut-tabs')?.getBoundingClientRect();
        const floor = tabs && tabs.top > window.innerHeight / 2 ? tabs.top : window.innerHeight;
        const need = r ? r.bottom - (floor - 8) : 0;
        if (r && at && need > 0 && at.top - need >= 0) window.scrollBy({ top: need, behavior });
    }, [slot, open]);
    // arrastar uma carta até a vaga: um fantasma segue o dedo. No toque, na faixa só o arrasto pra cima/baixo (de lado
    // rola a faixa) e na grade não tem (o dedo rola a grade); segurar parado é o menu da carta
    const drag = useRef<{
        uid: string;
        id: number;
        x: number;
        y: number;
        t0: number;
        /** A rolagem da página no começo (a grade e a quadra não cabem juntas: o arrasto rola a página). */
        sy: number;
        /** Onde o ponteiro está (a rolagem na borda continua com ele parado). */
        cx: number;
        cy: number;
        roll?: number;
        el: HTMLElement;
        ghost?: HTMLElement;
        over?: HTMLElement | null;
    } | null>(null);
    const dragged = useRef(false);
    const live = useRef({ onDrop, open });
    live.current = { onDrop, open };
    useEffect(() => {
        const end = (e: PointerEvent, ok: boolean) => {
            const dr = drag.current;
            if (!dr || e.pointerId !== dr.id) return;
            drag.current = null;
            cancelAnimationFrame(dr.roll ?? 0);
            if (!dr.ghost) return;
            dragged.current = true;
            dr.over?.classList.remove('drop');
            dr.el.classList.remove('lifted');
            const at = ok ? slotAt(e.clientX, e.clientY) : null;
            const i = at ? useGame.getState().ultimate.team.order.indexOf(at.dataset.uid ?? '') : -1;
            const r = dr.ghost.getBoundingClientRect();
            dr.ghost.remove();
            if (i >= 0) live.current.onDrop(i, dr.uid, r);
        };
        const move = (e: PointerEvent) => {
            const dr = drag.current;
            if (!dr || e.pointerId !== dr.id) return;
            dr.cx = e.clientX;
            dr.cy = e.clientY;
            const dx = e.clientX - dr.x;
            const dy = e.clientY - dr.y;
            if (!dr.ghost) {
                if (Math.hypot(dx, dy) < DRAG_PX) return;
                const touch = e.pointerType !== 'mouse';
                if (touch && (live.current.open || Math.abs(dy) < Math.abs(dx) || e.timeStamp - dr.t0 > TIP_PRESS_MS)) {
                    drag.current = null;
                    return;
                }
                // o fantasma fica fora da rolagem (senão sumia ao sair da faixa), no mesmo lugar da carta
                const host = dr.el.closest<HTMLElement>('.ut-strip');
                if (!host) return;
                const g = dr.el.cloneNode(true) as HTMLElement;
                g.removeAttribute('data-uid');
                g.classList.add('ut-strip-ghost');
                const z = uiZoom(host);
                const a = dr.el.getBoundingClientRect();
                const o = host.getBoundingClientRect();
                g.style.left = `${(a.left - o.left) / z}px`;
                g.style.top = `${(a.top - o.top) / z}px`;
                host.append(g);
                dr.el.classList.add('lifted');
                dr.ghost = g;
            }
            follow(dr);
            // perto da borda de cima ou de baixo a página rola (a vaga pode estar fora da tela)
            if (!dr.roll)
                dr.roll = requestAnimationFrame(function edge() {
                    const cur = drag.current;
                    if (!cur?.ghost) return;
                    const v = cur.cy < EDGE_PX ? -1 : cur.cy > window.innerHeight - EDGE_PX ? 1 : 0;
                    if (v) {
                        window.scrollBy(0, v * 12);
                        follow(cur);
                    }
                    cur.roll = requestAnimationFrame(edge);
                });
        };
        const follow = (dr: NonNullable<typeof drag.current>) => {
            if (!dr.ghost) return;
            const z = uiZoom(dr.ghost);
            dr.ghost.style.translate = `${(dr.cx - dr.x) / z}px ${(dr.cy - dr.y + window.scrollY - dr.sy) / z}px`;
            const over = slotAt(dr.cx, dr.cy);
            if (over !== dr.over) {
                dr.over?.classList.remove('drop');
                over?.classList.add('drop');
                dr.over = over;
            }
        };
        const up = (e: PointerEvent) => end(e, true);
        const cancel = (e: PointerEvent) => end(e, false);
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', cancel);
        return () => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
            window.removeEventListener('pointercancel', cancel);
            cancelAnimationFrame(drag.current?.roll ?? 0);
            drag.current?.ghost?.remove();
        };
    }, []);
    const down = (e: ReactPointerEvent<HTMLButtonElement>, uid: string) => {
        dragged.current = false;
        if (locked || e.button !== 0) return;
        const { clientX: x, clientY: y } = e;
        drag.current = {
            uid,
            id: e.pointerId,
            x,
            y,
            cx: x,
            cy: y,
            sy: window.scrollY,
            t0: e.timeStamp,
            el: e.currentTarget,
        };
    };
    if (!all) return null;
    const set = (p: Partial<ClubFilter>) => setFilter({ ...filter, ...p });
    return (
        <section ref={box} className={`panel ut-strip${open ? ' open' : ''}`} aria-label={t('ultimate.tabs.club')}>
            <div className="ut-strip-head">
                {open && (
                    <div className="ut-strip-filters">
                        <div className="bc-seg ut-pos-seg">
                            {[null, ...POSITIONS].map((p) => (
                                <button
                                    type="button"
                                    key={p ?? 'all'}
                                    aria-pressed={filter.pos === p}
                                    className={filter.pos === p ? 'on' : undefined}
                                    onClick={() => set({ pos: p })}
                                >
                                    {p ? d.common.posShort[p] : t('ultimate.club.all')}
                                </button>
                            ))}
                        </div>
                        <div className="ut-chips">
                            {METALS.map((m) => (
                                <Chip
                                    key={m}
                                    on={filter.metal === m}
                                    onClick={() => set({ metal: filter.metal === m ? null : m })}
                                >
                                    {metalLabel(m)}
                                </Chip>
                            ))}
                        </div>
                    </div>
                )}
                <button
                    type="button"
                    className="btn ghost small ut-strip-all"
                    aria-expanded={open}
                    onClick={() => onAll(!open)}
                >
                    {open ? t('ultimate.strip.less') : t('ultimate.strip.all', { n: all })}
                </button>
            </div>
            <div className="ut-strip-scroll" ref={scroller}>
                <div className="ut-strip-track" ref={track}>
                    {list.map(({ c, r, chem }) => {
                        const look = cardLook(c);
                        const art = cardArt(c);
                        const name = viewInstance(c).displayName;
                        return (
                            <button
                                key={c.uid}
                                type="button"
                                data-uid={c.uid}
                                className={`slot filled ${held === c.uid ? 'selected' : 'idle'} ${look.className}`}
                                style={look.style}
                                disabled={locked}
                                aria-pressed={held === c.uid}
                                aria-haspopup="menu"
                                aria-keyshortcuts="Shift+F10"
                                aria-label={`${name} ${r.display}${chem ? ` · ${t('ultimate.strip.chem', { n: chem > 0 ? `+${chem}` : chem })}` : ''}`}
                                onPointerDown={(e) => down(e, c.uid)}
                                onClick={() => {
                                    if (!dragged.current) onTap(c.uid);
                                    dragged.current = false;
                                }}
                            >
                                <img
                                    className="pixel slot-pop"
                                    src={art.src}
                                    alt=""
                                    draggable={false}
                                    data-px="box"
                                    data-pad={art.pad || undefined}
                                />
                                <span className="slot-name">{name}</span>
                                <span className={`slot-rating ${r.fit}`}>
                                    <CountText text={r.display} />
                                    {r.fit === 'off' && <span className="slot-off">{t('team.board.off')}</span>}
                                </span>
                                {chem !== 0 && (
                                    <span className={`ut-strip-chem ${chem > 0 ? 'up' : 'down'}`} aria-hidden>
                                        <i />
                                        {chem > 0 ? `+${chem}` : `−${-chem}`}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                    {!list.length && <small className="muted ut-strip-none">{t('ultimate.strip.none')}</small>}
                </div>
            </div>
        </section>
    );
}
