import { rmFade } from './reduce-motion-fade';
import { reduceMotionOn } from './settings-sync';
import { uiZoom } from './ui-zoom';

/**
 * Nada teleporta na saída (docs/planos/nada-teleporta.md): modal (`.modal-backdrop`) e o que tiver `data-exit` somem
 * com fade em vez de sumir na hora. O React já tirou o elemento: uma cópia sem clique fica no lugar dele durante a
 * animação (src/ui/motion.css, `.is-leaving`) e sai sozinha. Um observador só pra página inteira.
 * `data-exit="shrink"`: a cópia sai do fluxo (fica por cima, no lugar dela) e encolhe; os vizinhos deslizam pro lugar
 * novo em vez de pular quando ela some. Com Reduzir movimento a cópia também sai (só o fade, reduce-motion-fade.ts).
 */
const SEL = '.modal-backdrop, [data-exit]';
const EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';

export function startExitMotion() {
    if (typeof MutationObserver === 'undefined') return;
    // testes automáticos (Playwright) não esperam a cópia sumir; `?motion=1` liga mesmo assim (pnpm teleporte)
    if (navigator.webdriver && !new URLSearchParams(window.location.search).has('motion')) return;
    new MutationObserver((list) => {
        for (const m of list) {
            const parent = m.target;
            if (!parent.isConnected) continue;
            for (const n of m.removedNodes) {
                if (!(n instanceof HTMLElement) || !n.matches(SEL) || n.classList.contains('is-leaving')) continue;
                const ghost = n.cloneNode(true) as HTMLElement;
                ghost.classList.add('is-leaving');
                ghost.setAttribute('aria-hidden', 'true');
                ghost.inert = true;
                // a cópia não pode ser achada no lugar do original (id, data-testid)
                for (const el of [ghost, ...ghost.querySelectorAll<HTMLElement>('[id], [data-testid]')]) {
                    el.removeAttribute('id');
                    el.removeAttribute('data-testid');
                }
                const next = m.nextSibling?.parentNode === parent ? m.nextSibling : null;
                parent.insertBefore(ghost, next);
                if (ghost.dataset.exit === 'shrink') lift(ghost);
                const done = () => ghost.remove();
                ghost.addEventListener('animationend', (e) => e.target === ghost && done());
                window.setTimeout(done, 400);
            }
        }
    }).observe(document.body, { childList: true, subtree: true });
}

/**
 * Tira a cópia do fluxo sem mexer em nada: ela fica por cima, no mesmo lugar e tamanho, e cada irmão que mudou de lugar
 * com a saída dela desliza do lugar antigo (o de agora, com a cópia no fluxo) pro novo. Só `translate`.
 */
function lift(ghost: HTMLElement) {
    const pos = getComputedStyle(ghost).position;
    if (pos === 'absolute' || pos === 'fixed' || !ghost.parentElement) return;
    // a fileira inteira saindo junta (outras cópias ao lado): fica no fluxo, ninguém precisa deslizar
    if ([...ghost.parentElement.children].some((c) => c !== ghost && c.classList.contains('is-leaving'))) return;
    const sibs = [...ghost.parentElement.children].filter(
        (c): c is HTMLElement => c instanceof HTMLElement && c !== ghost && !c.classList.contains('is-leaving'),
    );
    const before = sibs.map((s) => s.getBoundingClientRect());
    const { offsetLeft, offsetTop, offsetWidth, offsetHeight } = ghost;
    Object.assign(ghost.style, {
        position: 'absolute',
        left: `${offsetLeft}px`,
        top: `${offsetTop}px`,
        width: `${offsetWidth}px`,
        height: `${offsetHeight}px`,
        margin: '0',
        boxSizing: 'border-box',
    });
    sibs.forEach((s, i) => {
        const a = s.getBoundingClientRect();
        const z = uiZoom(s);
        const dx = (before[i].left - a.left) / z;
        const dy = (before[i].top - a.top) / z;
        if (Math.abs(dx) + Math.abs(dy) < 1 || !s.animate) return;
        // Reduzir movimento: o vizinho já no lugar novo, com o fade curto
        if (reduceMotionOn()) {
            rmFade(s);
            return;
        }
        s.animate([{ translate: `${dx}px ${dy}px` }, { translate: '0 0' }], { duration: 220, easing: EASE });
    });
}

/**
 * O prêmio voa até onde fica (ADR 0010, regra 3): uma cópia de cada elemento sai de onde ele está, encolhe e voa até o
 * centro de `target` (a aba, o contador), uma atrás da outra; quando a 1ª chega, o alvo dá um pulo. Só transform e
 * opacity, numa camada por cima de tudo. Reduzir movimento ou sem alvo à vista: nada voa (quem chamou já fecha com fade).
 */
export function flyInto(els: Element[], target: Element | null, ms = 400) {
    const to = target?.getBoundingClientRect();
    if (!to || !to.width || reduceMotionOn() || typeof document.body.animate !== 'function') return;
    const layer = document.createElement('div');
    layer.className = 'fly-layer';
    layer.setAttribute('aria-hidden', 'true');
    document.body.append(layer);
    const z = uiZoom();
    const tx = (to.left + to.width / 2) / z;
    const ty = (to.top + to.height / 2) / z;
    const STAGGER = 60;
    els.slice(0, 6).forEach((el, i) => {
        const r = el.getBoundingClientRect();
        if (!r.width) return;
        const c = el.cloneNode(true) as HTMLElement;
        Object.assign(c.style, {
            position: 'fixed',
            left: `${r.left / z}px`,
            top: `${r.top / z}px`,
            width: `${r.width / z}px`,
            height: `${r.height / z}px`,
            margin: '0',
            transformOrigin: 'center',
            pointerEvents: 'none',
        });
        // a carta mede pelo --fut-w de onde ela estava (fora da grade ele não existe)
        const fw = getComputedStyle(el).getPropertyValue('--fut-w');
        if (fw) c.style.setProperty('--fut-w', fw);
        layer.append(c);
        const dx = tx - (r.left + r.width / 2) / z;
        const dy = ty - (r.top + r.height / 2) / z;
        const k = Math.min(0.25, (to.height / r.height) * 1.2);
        c.animate(
            [
                { transform: 'translate(0, 0) scale(1)', opacity: 1 },
                { transform: `translate(${dx}px, ${dy}px) scale(${k})`, opacity: 0.4 },
            ],
            { duration: ms, delay: i * STAGGER, easing: 'cubic-bezier(0.5, 0, 0.75, 0.35)', fill: 'both' },
        );
    });
    target?.animate?.([{ scale: 1 }, { scale: 1.35 }, { scale: 1 }], {
        duration: 260,
        delay: ms,
        easing: 'cubic-bezier(0.2, 0.9, 0.3, 1.4)',
    });
    window.setTimeout(() => layer.remove(), ms + STAGGER * Math.min(els.length, 6) + 40);
}
