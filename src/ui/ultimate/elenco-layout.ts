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

/**
 * O anel de ações em volta da carta: o centro (na carta, ou empurrado pra dentro da tela quando ela está na beirada),
 * o raio e onde fica cada botão (relativo ao centro). `btn` é o tamanho do botão; tudo na mesma unidade (px da tela).
 */
export function ringLayout(card: Box, n: number, view: Box, btn: number) {
    const w = card.right - card.left;
    const h = card.bottom - card.top;
    const r = Math.max(w, h) / 2 + btn * 0.6;
    const ext = r + btn / 2 + 2;
    const clamp = (v: number, lo: number, hi: number) => (lo > hi ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));
    const cx = clamp(card.left + w / 2, view.left + ext, view.right - ext);
    const cy = clamp(card.top + h / 2, view.top + ext, view.bottom - ext);
    const spots = Array.from({ length: n }, (_, k) => {
        const a = ((n === 1 ? 180 : ARC_FROM + ((ARC_TO - ARC_FROM) * k) / (n - 1)) * Math.PI) / 180;
        return { x: Math.sin(a) * r, y: -Math.cos(a) * r };
    });
    return { cx, cy, r, spots };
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
