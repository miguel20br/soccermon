import { type KeyboardEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { TIP_PRESS_MS } from '../components/Tip';
import { uiZoom } from '../ui-zoom';

/** As cartas do Elenco que têm menu: vagas da quadra e do banco, faixa e grade do Clube. */
export const MENU_CARDS = '.ut-panel .formation-board .slot[data-uid], .ut-panel .ut-strip .slot[data-uid]';
/** O dedo andou isto: é rolagem ou arrasto, não segurar. */
const MOVE_PX = 8;
/** Saída do menu (o mesmo tempo da animação `ut-menu-out`). */
const OUT_MS = 140;

export interface MenuAt {
    uid: string;
    el: HTMLElement;
}
export interface MenuItem {
    label: string;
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
 * O menu em cima da carta (nasce dela e volta pra ela): título e as ações. Setas, Home/End, Esc e Tab andam e fecham
 * como num menu do sistema; tocar fora fecha. Mora na `.vt-room` (rola junto com a quadra).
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
    const box = useRef<HTMLDivElement>(null);
    const [pos, setPos] = useState<{ left: number; top: number; origin: string } | null>(null);
    useEffect(() => {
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
    // embaixo da carta se couber na tela, senão em cima; centrado nela, sem sair da sala
    useLayoutEffect(() => {
        const m = box.current;
        if (!view || !room || !m || out) return;
        const z = uiZoom(room);
        const r = view.el.getBoundingClientRect();
        const o = room.getBoundingClientRect();
        const w = m.offsetWidth;
        const h = m.offsetHeight;
        const tabs = document.querySelector('.ut-tabs')?.getBoundingClientRect();
        const floor = tabs && tabs.top > window.innerHeight / 2 ? tabs.top : window.innerHeight;
        // embaixo se couber, senão em cima; sem caber em nenhum, no lado com mais espaço, sem sair da tela
        const hz = (h + 6) * z;
        const below = r.bottom + hz <= floor || (r.top - hz < 0 && floor - r.bottom >= r.top);
        const screenTop = Math.max(8, Math.min(floor - h * z - 8, below ? r.bottom + 6 * z : r.top - hz));
        const center = (r.left + r.width / 2 - o.left) / z;
        const left = Math.max(4, Math.min(room.clientWidth - w - 4, center - w / 2));
        const top = (screenTop - o.top) / z;
        setPos({ left, top, origin: `${center - left}px ${below ? 0 : h}px` });
    }, [view, room, out]);
    // abriu: o foco vai pro 1º item; Esc devolve pra carta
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
    if (!view || !room) return null;
    const content = render(view.uid);
    if (!content) return null;
    const keys = (e: KeyboardEvent<HTMLDivElement>) => {
        const items = [...(box.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not(:disabled)') ?? [])];
        const i = items.indexOf(document.activeElement as HTMLElement);
        const go = (k: number) => items[(k + items.length) % items.length]?.focus();
        if (e.key === 'ArrowDown') go(i + 1);
        else if (e.key === 'ArrowUp') go(i - 1);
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
            className={`ut-menu${out ? ' out' : ''}`}
            role="menu"
            aria-label={content.title}
            tabIndex={-1}
            onKeyDown={keys}
            style={
                pos
                    ? { left: pos.left, top: pos.top, transformOrigin: pos.origin }
                    : { left: 0, top: 0, visibility: 'hidden' }
            }
        >
            <b className="ut-menu-title">{content.title}</b>
            {content.items.map((it) => (
                <button
                    key={it.label}
                    type="button"
                    role="menuitem"
                    disabled={it.disabled}
                    onClick={() => {
                        onClose();
                        it.onClick();
                    }}
                >
                    {it.label}
                </button>
            ))}
        </div>,
        room,
    );
}
