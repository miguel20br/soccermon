/**
 * Descrição que termina numa linha inteira com reticência (card do QA 0.11.1: no celular deitado a descrição do item no
 * prêmio cortava no meio, "ficam 20%" sem o "mais fortes"). O `-webkit-line-clamp` fixo do CSS (4 linhas) só põe o "…"
 * quando o texto passa de 4 linhas; numa carta baixa a caixa encolhe antes disso e quem corta é a carta, sem reticência.
 * Aqui o clamp vira o número de linhas que cabem na altura que sobrou. O texto inteiro fica no `title` e na folha que
 * abre ao tocar na carta.
 */

/** Quantas linhas inteiras cabem em `box` px (0 = nem uma). */
export function linesThatFit(box: number, lineHeight: number): number {
    if (!(lineHeight > 0) || !(box > 0)) return 0;
    // meio px de folga: a caixa de 44,99 px com linha de 15 cabe 3
    return Math.floor((box + 0.5) / lineHeight);
}

/** Mede e ajusta o clamp de `el` (texto com `display: -webkit-box` e `overflow: hidden` no CSS). */
export function fitLines(el: HTMLElement) {
    const s = el.style;
    // volta pro CSS (o clamp dele e a caixa que sobrou) antes de medir
    s.removeProperty('-webkit-line-clamp');
    s.removeProperty('line-clamp');
    s.removeProperty('display');
    if (el.scrollHeight <= el.clientHeight + 1) return; // cabe (ou o clamp do CSS já pôs o "…")
    const cs = getComputedStyle(el);
    const lh = Number.parseFloat(cs.lineHeight) || Number.parseFloat(cs.fontSize) * 1.2;
    const n = linesThatFit(el.clientHeight, lh);
    if (n === 0) {
        // nem uma linha: sai inteira (meia linha cortada é pior); o texto está na folha ao tocar
        s.display = 'none';
        return;
    }
    s.setProperty('-webkit-line-clamp', String(n));
    s.setProperty('line-clamp', String(n));
}

/** Liga o ajuste: mede agora, quando a caixa de quem contém o texto muda de tamanho e quando as fontes chegam. */
export function watchFitLines(el: HTMLElement): () => void {
    let raf = 0;
    const later = () => {
        cancelAnimationFrame(raf);
        // no quadro seguinte: medir dentro da entrega do observador dava "ResizeObserver loop"
        raf = requestAnimationFrame(() => fitLines(el));
    };
    fitLines(el);
    const box = el.parentElement ?? el;
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(later);
    ro?.observe(box);
    document.fonts?.ready.then(later);
    return () => {
        cancelAnimationFrame(raf);
        ro?.disconnect();
    };
}
