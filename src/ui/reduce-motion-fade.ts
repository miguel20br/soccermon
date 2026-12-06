import { reduceMotionOn } from './reduce-motion';

/**
 * Reduzir movimento troca o movimento por um fade curto, nunca por corte (ADR 0011, regra 4). O CSS (motion.css) deixa
 * toda animação com 120 ms, sem atraso e uma volta só; aqui cada animação de CSS que começa perde o que mexe (deslocar,
 * girar, escalar: fica parado no lugar do fim) e só a opacidade anda. Transição de posição ou tamanho acaba na hora.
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

const META = new Set(['offset', 'computedOffset', 'easing', 'composite', 'opacity']);

/**
 * Os quadros-chave só com a opacidade animando. O resto (deslocar, girar, escalar, cor) fica parado no valor do fim
 * (`hold`: o que termina num lugar novo e fica lá já começa nele) ou sai (a cópia que está saindo, exit-motion.ts: ela
 * só apaga no lugar). Sem opacidade nenhuma, nada anda.
 */
export function fadeOnly(frames: Keyframe[], hold = true): Keyframe[] {
    const end = hold ? [...frames].reverse().find((k) => k.offset === 1) : undefined;
    const still: Keyframe = {};
    for (const [p, v] of Object.entries(end ?? {})) if (!META.has(p)) still[p] = v as string | number;
    return frames.map((k) => {
        const out: Keyframe = { offset: k.offset, ...still };
        if (k.opacity !== undefined) out.opacity = k.opacity;
        if (k.easing && k.easing !== 'linear') out.easing = k.easing;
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
                fx.setKeyframes(fadeOnly(fx.getKeyframes(), !e.target.closest('.is-leaving')));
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

/**
 * Reduzir movimento onde o JS pulava a animação inteira (deslizar a carta, abrir a grade, andar no mapa): o elemento
 * já fica no lugar novo e aparece com o fade curto, em vez de pular seco (ADR 0011, regra 4).
 */
export function rmFade(...els: (Element | null | undefined)[]) {
    for (const el of els)
        if (el && typeof (el as HTMLElement).animate === 'function')
            (el as HTMLElement).animate([{ opacity: 0 }, { opacity: 1 }], { duration: RM_MS, easing: 'ease-out' });
}
