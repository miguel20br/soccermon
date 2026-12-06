import { type RefObject, useEffect } from 'react';

/**
 * Animação fora da tela não gasta (otimização, onda 1): um IntersectionObserver só pra todos marca `data-fora` em quem
 * saiu da janela (rolou pra baixo, slide do lado, aba escondida) e o motion.css pausa as animações dele e de dentro.
 * Volta de onde parou quando aparece: num laço infinito não dá pra ver a diferença.
 */
let io: IntersectionObserver | null = null;
const observer = () =>
    (io ??= new IntersectionObserver(
        (es) => {
            for (const e of es) e.target.toggleAttribute('data-fora', !e.isIntersecting);
        },
        // uma folga em volta: o que está quase entrando já anda
        { rootMargin: '64px' },
    ));

export function useOffscreenPause(ref: RefObject<Element | null>) {
    useEffect(() => {
        const el = ref.current;
        if (!el || typeof IntersectionObserver === 'undefined') return;
        const o = observer();
        o.observe(el);
        return () => {
            o.unobserve(el);
            el.removeAttribute('data-fora');
        };
    }, [ref]);
}
