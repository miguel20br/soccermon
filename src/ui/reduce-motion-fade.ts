import { reduceMotionOn } from './reduce-motion';

/**
 * Reduzir movimento troca o movimento por um fade curto, nunca por corte (ADR 0011, regra 4). O CSS (motion.css) deixa
 * toda animação com 120 ms, sem atraso e uma volta só; aqui cada animação de CSS que começa perde o que mexe (deslocar,
 * girar, escalar) e fica só com a opacidade. Transição de posição ou tamanho acaba na hora (no lugar final).
 */
export const RM_MS = 120;
const MOVE_PROPS = new Set([
    'transform',
    'translate',
    'scale',
    'rotate',
    'left',
    'top',
    'right',
    'bottom',
    'inset',
    'width',
    'height',
    'margin',
    'margin-top',
    'margin-bottom',
    'margin-left',
    'margin-right',
]);

/** Os quadros-chave só com a opacidade (e o tempo de cada um); sem opacidade nenhuma, nada (o elemento fica parado). */
export function fadeOnly(frames: Keyframe[]): Keyframe[] {
    if (!frames.some((k) => k.opacity !== undefined)) return [];
    return frames.map((k) => {
        const out: Keyframe = { offset: k.offset, opacity: k.opacity ?? 1 };
        if (k.easing) out.easing = k.easing;
        return out;
    });
}

export function startReduceMotionFade() {
    if (typeof document === 'undefined') return;
    document.addEventListener(
        'animationstart',
        (e) => {
            if (!reduceMotionOn() || !(e.target instanceof Element)) return;
            const pseudo = e.pseudoElement || null;
            for (const a of e.target.getAnimations({ subtree: !!pseudo })) {
                if (!(a instanceof CSSAnimation) || a.animationName !== e.animationName) continue;
                const fx = a.effect as KeyframeEffect | null;
                if (!fx || (fx.pseudoElement ?? null) !== pseudo || fx.target !== e.target) continue;
                fx.setKeyframes(fadeOnly(fx.getKeyframes()));
                fx.updateTiming({ duration: RM_MS, delay: 0, iterations: 1 });
            }
        },
        true,
    );
    document.addEventListener(
        'transitionrun',
        (e) => {
            if (!reduceMotionOn() || !(e.target instanceof Element) || !MOVE_PROPS.has(e.propertyName)) return;
            for (const a of e.target.getAnimations())
                if (a instanceof CSSTransition && a.transitionProperty === e.propertyName) a.finish();
        },
        true,
    );
}
