import {
    type CSSProperties,
    type PointerEvent as ReactPointerEvent,
    useEffect,
    useLayoutEffect,
    useMemo,
    useRef,
    useState,
} from 'react';
import { viewInstance } from '../../engine/instance';
import { useT } from '../../i18n/react';
import { useGame } from '../../store/game-store';
import type { UltimateSave } from '../../store/ultimate/ultimate';
import { usePixelFit } from '../ambientes/sprite-scale';
import { CountText } from '../components/CountUp';
import { cardLook } from '../components/FormationBoard';
import { HudIcon } from '../components/MatchHud';
import { cardArt } from '../components/PokeCard';
import { TIP_PRESS_MS } from '../components/Tip';
import { METAL, metalLabel } from '../rarity';
import { reduceMotionOn } from '../reduce-motion';
import { rmFade } from '../reduce-motion-fade';
import { useSwapMotion } from '../swap-motion';
import { uiZoom } from '../ui-zoom';
import { METALS, POSITIONS } from './Club';
import { type ClubFilter, stripCards } from './club-pick';
import { gridRect, withLeaving } from './elenco-layout';

/** Quanto o dedo anda antes de virar arrasto. */
const DRAG_PX = 8;
/** Arrastando perto da borda da tela, a página rola. */
const EDGE_PX = 56;
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const NO_FILTER: ClubFilter = { pos: null, metal: null };
/** Carta que sai da grade pelo filtro (o tempo da animação `ut-strip-out`). */
const LEAVE_MS = 180;
/** Subida e descida da grade. */
const GRID_MS = 300;

/** Onde termina a tela útil embaixo: a barra de abas (no celular deitado ela fica do lado). */
const floorOf = () => {
    const tabs = document.querySelector('.ut-tabs')?.getBoundingClientRect();
    return tabs && tabs.top > window.innerHeight / 2 ? tabs.top : window.innerHeight;
};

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
        if (reduceMotionOn()) rmFade(el);
        else if (el.animate) {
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
 * cartas se ordenam por ela e cada uma mostra quanto a química do time muda. "Ver todas" faz a faixa subir por cima da
 * metade de baixo da tela e virar a grade do Clube (filtro por posição e metal), com a quadra e a vaga marcada à vista
 * em cima; fechar desce de volta pra faixa. Tocar numa carta (ou arrastar até uma vaga) chama `onTap`/`onDrop`; quem
 * decide a troca é o Elenco.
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
    // a grade na tela (fixa embaixo): aberta, ou descendo de volta pra faixa (`closing`)
    const [up, setUp] = useState<{ left: number; top: number; width: number; height: number; hole: number } | null>(
        null,
    );
    const [closing, setClosing] = useState(false);
    const grid = !!up;
    const f = grid ? filter : NO_FILTER;
    const list = useMemo(() => stripCards(u, slot, f), [u, slot, f]);
    const all = useMemo(() => stripCards(u, null).length, [u]);
    // as que saíram pelo filtro ficam na tela até a animação de saída acabar
    const [shown, setShown] = useState(list);
    const [lastList, setLastList] = useState(list);
    if (list !== lastList) {
        setLastList(list);
        setShown(
            reduceMotionOn()
                ? list
                : withLeaving(
                      shown.filter((x) => !('leaving' in x && x.leaving)),
                      list,
                      u.team.order,
                  ),
        );
    }
    useEffect(() => {
        if (!shown.some((x) => 'leaving' in x && x.leaving)) return;
        const id = window.setTimeout(() => setShown((s) => s.filter((x) => !('leaving' in x && x.leaving))), LEAVE_MS);
        return () => clearTimeout(id);
    }, [shown]);
    const box = useRef<HTMLElement>(null);
    const hole = useRef<HTMLDivElement>(null);
    const scroller = useRef<HTMLDivElement>(null);
    const track = useRef<HTMLDivElement>(null);
    usePixelFit(track);
    // a ordem nova (outra vaga, filtro, faixa virando grade): as cartas deslizam, medidas na trilha (que rola junto)
    useSwapMotion(
        track,
        `${shown
            .filter((x) => !('leaving' in x && x.leaving))
            .map((x) => x.c.uid)
            .join()}|${grid}`,
    );
    // abriu: a página rola pra vaga marcada (ou a quadra) ficar no meio do que sobra em cima, e a faixa sobe até a grade
    const from = useRef<DOMRect | null>(null);
    useLayoutEffect(() => {
        const el = box.current;
        if (!el) return;
        if (open && !up) {
            const r = el.getBoundingClientRect();
            const z = uiZoom(el);
            const at =
                document.querySelector('.ut-panel .formation-board .slot.selected') ??
                document.querySelector('.ut-panel .court');
            const a = at?.getBoundingClientRect();
            const g = gridRect(r, floorOf(), a ? (a.top + a.bottom) / 2 : null);
            from.current = r;
            setUp({
                left: g.left / z,
                top: g.top / z,
                width: g.width / z,
                height: g.height / z,
                hole: el.offsetHeight,
            });
            setClosing(false);
            if (g.scroll) window.scrollBy({ top: g.scroll, behavior: reduceMotionOn() ? 'auto' : 'smooth' });
        } else if (!open && up && !closing) {
            setClosing(true);
            const done = () => {
                setUp(null);
                setClosing(false);
                setFilter(NO_FILTER);
            };
            const r = el.getBoundingClientRect();
            const h = hole.current?.getBoundingClientRect();
            if (!h || !el.animate || reduceMotionOn()) return done();
            const z = uiZoom(el);
            // desce até a faixa (ou pra fora da tela, se ela está lá embaixo), encolhendo até a altura dela
            const keep = Math.min(h.height, r.height);
            const dy = Math.min(h.top - (r.bottom - keep), window.innerHeight - r.top) / z;
            el.animate(
                [
                    { clipPath: 'inset(0 round 12px)', translate: '0 0' },
                    { clipPath: `inset(${(r.height - keep) / z}px 0 0 0 round 12px)`, translate: `0 ${dy}px` },
                ],
                { duration: GRID_MS, easing: EASE },
            ).finished.then(done, done);
        }
    }, [open, up, closing]);
    // a grade fixa na tela: nasce de onde a faixa estava (sobe e cresce dela)
    useLayoutEffect(() => {
        const el = box.current;
        const r0 = from.current;
        if (!el || !up || closing || !r0) return;
        from.current = null;
        if (reduceMotionOn()) return rmFade(el);
        if (!el.animate) return;
        const r = el.getBoundingClientRect();
        const z = uiZoom(el);
        const inset = Math.max(0, Math.min(r.height - 56 * z, r0.top - r.top)) / z;
        el.animate([{ clipPath: `inset(${inset}px 0 0 0 round 12px)` }, { clipPath: 'inset(0 round 12px)' }], {
            duration: GRID_MS,
            easing: EASE,
        });
    }, [up, closing]);
    // Esc fecha a grade (se o anel da carta não estiver aberto: ele fecha primeiro)
    useEffect(() => {
        if (!open) return;
        const key = (e: KeyboardEvent) => {
            if (e.key === 'Escape' && !document.querySelector('.ut-ring')) onAll(false);
        };
        window.addEventListener('keydown', key);
        return () => window.removeEventListener('keydown', key);
    }, [open, onAll]);
    useEffect(() => {
        if (slot === null || grid) return;
        const behavior = reduceMotionOn() ? 'auto' : 'smooth';
        scroller.current?.scrollTo({ left: 0, behavior });
        // celular: a faixa sobe até a tela (ficava embaixo da dobra), se a vaga marcada continuar à vista
        const r = scroller.current?.getBoundingClientRect();
        const at = document.querySelector('.ut-panel .formation-board .slot.selected')?.getBoundingClientRect();
        const need = r ? r.bottom - (floorOf() - 8) : 0;
        if (r && at && need > 0 && at.top - need >= 0) window.scrollBy({ top: need, behavior });
    }, [slot, grid]);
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
        /** A grade aberta é fixa na tela: o fantasma não anda com a rolagem da página. */
        fixed?: boolean;
        /** Onde o ponteiro está (a rolagem na borda continua com ele parado). */
        cx: number;
        cy: number;
        roll?: number;
        el: HTMLElement;
        ghost?: HTMLElement;
        over?: HTMLElement | null;
    } | null>(null);
    const dragged = useRef(false);
    const live = useRef({ onDrop, open: grid });
    live.current = { onDrop, open: grid };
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
                dr.fixed = getComputedStyle(host).position === 'fixed';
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
            dr.ghost.style.translate = `${(dr.cx - dr.x) / z}px ${(dr.cy - dr.y + (dr.fixed ? 0 : window.scrollY - dr.sy)) / z}px`;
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
        <>
            {/* a grade aberta sai do fluxo: o buraco guarda a altura da faixa (a página não pula) */}
            {up && <div ref={hole} className="ut-strip-hole" style={{ height: up.hole }} />}
            <section
                ref={box}
                className={`panel ut-strip${grid ? ' open' : ''}`}
                aria-label={t('ultimate.tabs.club')}
                style={up ? { left: up.left, top: up.top, width: up.width, height: up.height } : undefined}
            >
                <div className="ut-strip-head">
                    {grid ? (
                        <>
                            <div className="bc-seg ut-pos-seg">
                                {POSITIONS.map((p) => (
                                    <button
                                        type="button"
                                        key={p}
                                        aria-pressed={filter.pos === p}
                                        className={filter.pos === p ? 'on' : undefined}
                                        onClick={() => set({ pos: filter.pos === p ? null : p })}
                                    >
                                        {d.common.posShort[p]}
                                    </button>
                                ))}
                            </div>
                            <span className="ut-metals">
                                {METALS.map((m) => (
                                    <button
                                        type="button"
                                        key={m}
                                        className={`ut-metal${filter.metal === m ? ' on' : ''}`}
                                        style={{ '--m': METAL[m].color } as CSSProperties}
                                        aria-pressed={filter.metal === m}
                                        aria-label={metalLabel(m)}
                                        title={metalLabel(m)}
                                        onClick={() => set({ metal: filter.metal === m ? null : m })}
                                    />
                                ))}
                            </span>
                            <button
                                type="button"
                                className="ut-strip-close"
                                aria-expanded
                                aria-label={t('ultimate.strip.less')}
                                title={t('ultimate.strip.less')}
                                onClick={() => onAll(false)}
                            >
                                <HudIcon kind="down" />
                            </button>
                        </>
                    ) : (
                        <button
                            type="button"
                            className="btn ghost small ut-strip-all"
                            aria-expanded={false}
                            onClick={() => onAll(true)}
                        >
                            {t('ultimate.strip.all', { n: all })}
                        </button>
                    )}
                </div>
                <div className="ut-strip-scroll" ref={scroller}>
                    <div className="ut-strip-track" ref={track}>
                        {shown.map((x) => {
                            const { c, r, chem } = x;
                            const leaving = 'leaving' in x && !!x.leaving;
                            const look = cardLook(c);
                            const art = cardArt(c);
                            const name = viewInstance(c).displayName;
                            return (
                                <button
                                    key={leaving ? `out-${c.uid}` : c.uid}
                                    type="button"
                                    data-uid={leaving ? undefined : c.uid}
                                    className={`slot filled ${held === c.uid ? 'selected' : 'idle'} ${look.className}${leaving ? ' leaving' : ''}`}
                                    style={look.style}
                                    disabled={locked || leaving}
                                    tabIndex={leaving ? -1 : undefined}
                                    aria-hidden={leaving || undefined}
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
                                    {/* nome comprido (Charmander, Kangaskhan) num corpo menor, inteiro */}
                                    <span className="slot-name" data-long={name.length >= 9 || undefined}>
                                        {name}
                                    </span>
                                    <span className={`slot-rating ${r.fit}`}>
                                        <CountText text={r.display} />
                                        {r.fit === 'off' && <span className="slot-off">{t('team.board.off')}</span>}
                                    </span>
                                    {chem !== 0 && (
                                        <span className={`ut-strip-chem ${chem > 0 ? 'up' : 'down'}`} aria-hidden>
                                            <i />
                                            {chem > 0 ? `+${chem}` : `\u2212${-chem}`}
                                        </span>
                                    )}
                                </button>
                            );
                        })}
                        {!list.length && <small className="muted ut-strip-none">{t('ultimate.strip.none')}</small>}
                    </div>
                </div>
            </section>
        </>
    );
}
