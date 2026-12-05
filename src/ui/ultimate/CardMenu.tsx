import { type CSSProperties, type KeyboardEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { HudIcon, type HudIconKind } from '../components/MatchHud';
import { TIP_PRESS_MS } from '../components/Tip';
import { uiZoom } from '../ui-zoom';
import { ringLayout } from './elenco-layout';

/** As cartas do Elenco que têm menu: vagas da quadra e do banco, faixa e grade do Clube. */
export const MENU_CARDS = '.ut-panel .formation-board .slot[data-uid], .ut-panel .ut-strip .slot[data-uid]';
/** O dedo andou isto: é rolagem ou arrasto, não segurar. */
const MOVE_PX = 8;
/** Saída do anel (o mesmo tempo da animação `ut-ring-out`). */
const OUT_MS = 160;
/** O botão do anel (px do CSS): alvo de toque de 44. */
const BTN = 44;

export interface MenuAt {
    uid: string;
    el: HTMLElement;
}
export interface MenuItem {
    label: string;
    icon?: HudIconKind;
    disabled?: boolean;
    onClick: () => void;
}

/**
 * O menu da carta no Elenco: botão direito no PC (o `contextmenu` nativo, que o teclado também manda com Shift+F10 ou
 * a tecla de menu) e, no toque, segurar o dedo pelo mesmo tempo das dicas do jogo (`TIP_PRESS_MS`). O menu do
 * navegador não abre, e o toque que viria ao soltar o dedo não marca a carta.
 */
export function useCardMenuTrigger(onMenu: (at: MenuAt) => void) {
    const cb = useRef(onMenu);
    cb.current = onMenu;
    useEffect(() => {
        let timer = 0;
        let fired = false;
        let x = 0;
        let y = 0;
        const cardOf = (t: EventTarget | null) => (t as Element | null)?.closest?.<HTMLElement>(MENU_CARDS) ?? null;
        const open = (el: HTMLElement) => cb.current({ uid: el.dataset.uid ?? '', el });
        const down = (e: PointerEvent) => {
            fired = false;
            clearTimeout(timer);
            const el = cardOf(e.target);
            if (!el || e.pointerType === 'mouse') return;
            x = e.clientX;
            y = e.clientY;
            timer = window.setTimeout(() => {
                fired = true;
                open(el);
            }, TIP_PRESS_MS);
        };
        const move = (e: PointerEvent) => {
            if (Math.hypot(e.clientX - x, e.clientY - y) > MOVE_PX) clearTimeout(timer);
        };
        const stop = () => clearTimeout(timer);
        const click = (e: MouseEvent) => {
            if (!fired) return;
            fired = false;
            e.stopPropagation();
            e.preventDefault();
        };
        const menu = (e: MouseEvent) => {
            const el = cardOf(e.target);
            if (!el) return;
            e.preventDefault();
            clearTimeout(timer);
            // no Android o segurar também manda o contextmenu: o menu já abriu pelo tempo
            if (!fired) open(el);
        };
        const key = (e: globalThis.KeyboardEvent) => {
            if (e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')) return;
            const el = cardOf(document.activeElement);
            if (!el) return;
            e.preventDefault();
            open(el);
        };
        document.addEventListener('pointerdown', down);
        document.addEventListener('pointermove', move);
        document.addEventListener('pointerup', stop);
        document.addEventListener('pointercancel', stop);
        document.addEventListener('click', click, true);
        document.addEventListener('contextmenu', menu);
        document.addEventListener('keydown', key);
        return () => {
            clearTimeout(timer);
            document.removeEventListener('pointerdown', down);
            document.removeEventListener('pointermove', move);
            document.removeEventListener('pointerup', stop);
            document.removeEventListener('pointercancel', stop);
            document.removeEventListener('click', click, true);
            document.removeEventListener('contextmenu', menu);
            document.removeEventListener('keydown', key);
        };
    }, []);
}

/**
 * O anel de ações em volta da carta: os botões (ícone do kit) nascem dela e voltam pra ela, o nome pequeno em cima (o
 * item com o foco ou o mouse aparece no lugar dele) e a quadra continua à vista. Na beirada da tela o anel inteiro
 * entra pra dentro. Setas andam, Esc e Tab fecham, tocar fora fecha. Mora na `.vt-room` (rola junto com a quadra).
 */
export function CardMenu({
    at,
    render,
    onClose,
}: {
    at: MenuAt | null;
    render: (uid: string) => { title: string; items: MenuItem[] } | null;
    onClose: () => void;
}) {
    // o último aberto fica na tela durante a saída
    const [view, setView] = useState(at);
    const [out, setOut] = useState(false);
    const [hot, setHot] = useState<string | null>(null);
    const box = useRef<HTMLDivElement>(null);
    const [pos, setPos] = useState<{
        left: number;
        top: number;
        spots: { x: number; y: number }[];
        ny: number;
        nx: number;
    } | null>(null);
    useEffect(() => {
        setHot(null);
        if (at) {
            setView(at);
            setOut(false);
            return;
        }
        setOut(true);
        const id = window.setTimeout(() => setView(null), OUT_MS);
        return () => clearTimeout(id);
    }, [at]);
    const room = view?.el.closest<HTMLElement>('.vt-room') ?? null;
    const content = view ? render(view.uid) : null;
    const n = content?.items.length ?? 0;
    useLayoutEffect(() => {
        if (!view || !room || out || !n) return;
        const z = uiZoom(room);
        const r = view.el.getBoundingClientRect();
        const o = room.getBoundingClientRect();
        // a tela que sobra: embaixo, a barra de abas (no celular deitado ela fica do lado esquerdo)
        const tabs = document.querySelector('.ut-tabs')?.getBoundingClientRect();
        const bottom = tabs && tabs.top > window.innerHeight / 2 ? tabs.top : window.innerHeight;
        const left = tabs && tabs.right < window.innerWidth / 2 ? tabs.right : 0;
        const ring = ringLayout(
            r,
            n,
            { left: left + 4, top: 4, right: window.innerWidth - 4, bottom: bottom - 4 },
            BTN * z,
        );
        setPos({
            left: (ring.cx - o.left) / z,
            top: (ring.cy - o.top) / z,
            ny: ring.nameY / z,
            nx: (r.left + r.width / 2 - ring.cx) / z,
            spots: ring.spots.map((p) => ({ x: p.x / z, y: p.y / z })),
        });
    }, [view, room, out, n]);
    // abriu: o foco vai pro 1º botão; Esc devolve pra carta
    useEffect(() => {
        if (at && pos) box.current?.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus();
    }, [at, pos]);
    useEffect(() => {
        if (!at) return;
        const away = (e: PointerEvent) => {
            if (!box.current?.contains(e.target as Node)) onClose();
        };
        const resize = () => onClose();
        document.addEventListener('pointerdown', away, true);
        window.addEventListener('resize', resize);
        return () => {
            document.removeEventListener('pointerdown', away, true);
            window.removeEventListener('resize', resize);
        };
    }, [at, onClose]);
    if (!view || !room || !content) return null;
    const keys = (e: KeyboardEvent<HTMLDivElement>) => {
        const items = [...(box.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [])];
        const i = items.indexOf(document.activeElement as HTMLElement);
        const go = (k: number) => items[(k + items.length) % items.length]?.focus();
        if (e.key === 'ArrowDown' || e.key === 'ArrowRight') go(i + 1);
        else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') go(i - 1);
        else if (e.key === 'Home') go(0);
        else if (e.key === 'End') go(items.length - 1);
        else if (e.key === 'Escape') {
            onClose();
            view.el.focus();
        } else if (e.key === 'Tab') onClose();
        else return;
        if (e.key !== 'Tab') e.preventDefault();
    };
    return createPortal(
        <div
            ref={box}
            className={`ut-ring${out ? ' out' : ''}`}
            role="menu"
            aria-label={content.title}
            onKeyDown={keys}
            style={
                pos
                    ? ({ left: pos.left, top: pos.top, '--nx': `${pos.nx}px`, '--ny': `${pos.ny}px` } as CSSProperties)
                    : { left: 0, top: 0, visibility: 'hidden' }
            }
        >
            <b className="ut-ring-name" aria-hidden>
                {hot ?? content.title}
            </b>
            {content.items.map((it, k) => (
                <button
                    key={it.label}
                    type="button"
                    role="menuitem"
                    className="ut-ring-btn"
                    aria-label={it.label}
                    title={it.label}
                    disabled={it.disabled}
                    style={
                        {
                            '--x': `${pos?.spots[k]?.x ?? 0}px`,
                            '--y': `${pos?.spots[k]?.y ?? 0}px`,
                            '--i': k,
                        } as CSSProperties
                    }
                    onPointerEnter={() => setHot(it.label)}
                    onPointerLeave={() => setHot(null)}
                    // só o foco do teclado troca o nome (o foco que o anel põe sozinho ao abrir não)
                    onFocus={(e) => e.currentTarget.matches(':focus-visible') && setHot(it.label)}
                    onBlur={() => setHot(null)}
                    onClick={() => {
                        onClose();
                        it.onClick();
                    }}
                >
                    <HudIcon kind={it.icon ?? 'more'} />
                </button>
            ))}
        </div>,
        room,
    );
}
