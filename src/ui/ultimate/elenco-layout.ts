/** Contas de tela do Elenco do Time Ultimate (anel de ações, grade do Clube, cartas saindo), sem DOM: dá pra testar. */

export interface Box {
    left: number;
    top: number;
    right: number;
    bottom: number;
}

/** O anel de ações abre de cá pra lá (graus, do topo no sentido do relógio): em cima fica o nome da carta. */
const ARC_FROM = 40;
const ARC_TO = 320;
/** Carta na beirada (o anel inteiro não cabe do lado dela): meio anel só do lado aberto, de cima a baixo. */
const HALF = 160;

/**
 * O anel de ações em volta da carta: o centro, o raio, onde fica cada botão e o nome (relativos ao centro). Com espaço,
 * o anel envolve a carta com o nome em cima; na beirada esquerda ou direita vira meio anel do lado aberto (mais largo
 * pra os botões não encostarem), e em cima ou embaixo o anel entra pra dentro da tela. `btn` é o tamanho do botão; tudo
 * na mesma unidade (px da tela).
 */
export function ringLayout(card: Box, n: number, view: Box, btn: number) {
    const w = card.right - card.left;
    const h = card.bottom - card.top;
    const base = Math.max(w, h) / 2 + btn * 0.6;
    const clamp = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));
    const x0 = card.left + w / 2;
    const y0 = card.top + h / 2;
    const ext = base + btn / 2 + 2;
    const fits = x0 - ext >= view.left && x0 + ext <= view.right;
    // meio anel: o lado com mais espaço, os botões espaçados pelo menos um botão (e um respiro)
    const side = x0 - view.left > view.right - x0 ? -1 : 1;
    const step = n > 1 ? (HALF / (n - 1)) * (Math.PI / 180) : 0;
    const r = fits || n < 2 ? base : Math.max(base, (btn + 4) / (2 * Math.sin(step / 2)));
    const angle = (k: number) =>
        fits
            ? n === 1
                ? 180
                : ARC_FROM + ((ARC_TO - ARC_FROM) * k) / (n - 1)
            : 90 * side + (n === 1 ? 0 : -HALF / 2 + (HALF * k) / (n - 1));
    const reach = r + btn / 2 + 2;
    const cx = fits ? x0 : clamp(x0, view.left + (side < 0 ? reach : w / 2), view.right - (side > 0 ? reach : w / 2));
    const cy = clamp(y0, view.top + reach, view.bottom - reach);
    const spots = Array.from({ length: n }, (_, k) => {
        const a = (angle(k) * Math.PI) / 180;
        return { x: Math.sin(a) * r, y: -Math.cos(a) * r };
    });
    // o nome: em cima do anel inteiro; no meio anel, logo em cima da carta
    return { cx, cy, r, spots, nameY: fits ? -r : y0 - cy - h / 2 - 12 };
}

/**
 * A grade do Clube aberta: sobe da faixa e cobre a metade de baixo da tela (acima da barra de abas, `floor`), na
 * largura da coluna da faixa. `scroll` é quanto a página rola pra vaga marcada (`focus`, o centro dela) ficar no meio
 * do que sobra em cima.
 */
export function gridRect(strip: Box, floor: number, focus: number | null) {
    const height = Math.round(floor / 2);
    const top = floor - height;
    return {
        left: strip.left,
        width: strip.right - strip.left,
        top,
        height,
        scroll: focus === null ? 0 : Math.round(focus - top / 2),
    };
}

/**
 * Cartas que saíram da grade pelo filtro: continuam desenhadas onde estavam (`leaving`) até a animação de saída
 * acabar. As que foram pro time não entram (elas voam pra vaga).
 */
export function withLeaving<T extends { c: { uid: string } }>(
    prev: readonly T[],
    next: readonly T[],
    team: readonly string[],
) {
    const now = new Set(next.map((x) => x.c.uid));
    const out: (T & { leaving?: boolean })[] = [...next];
    prev.forEach((x, k) => {
        if (now.has(x.c.uid) || team.includes(x.c.uid)) return;
        out.splice(Math.min(k, out.length), 0, { ...x, leaving: true });
    });
    return out;
}
