/** Pior caso de px da tela por px do jogo num círculo: canvas a 3, zoom de lance 1,6 e o tween crescendo 3x. */
const WORST_PX = 3 * 1.6 * 3;
/** Quanto o polígono pode se afastar do círculo de verdade, em px da tela (abaixo disso não se vê). */
const MAX_ERR_PX = 0.25;

/**
 * Lados do polígono de um círculo de raio `r` (px do jogo): o mínimo pra a corda ficar a até `MAX_ERR_PX` do arco no
 * pior caso, entre 24 e 100 (os 100 de sempre do Phaser). A sobra de uma corda de N lados é R·(1 − cos(π/N)).
 */
export function arcSegments(r: number): number {
    const R = Math.max(0, r) * WORST_PX;
    if (R <= MAX_ERR_PX) return 24;
    const n = Math.ceil(Math.PI / Math.acos(1 - MAX_ERR_PX / R));
    return Math.min(100, Math.max(24, n));
}

interface ArcLike {
    geom: { radius: number };
    _iterations: number;
    updateData(): unknown;
}

/**
 * O Arc do Phaser desenha todo círculo com 100 lados e refaz os vértices dele em todo quadro (FillPathWebGL): uma
 * partícula de 3 px do rastro da bola custava ~4x um sprite. Aqui cada círculo sai com os lados que o raio pede
 * (`arcSegments`), sem diferença na tela.
 * ponytail: troca o `iterations` de todo Arc (ninguém aqui usa setIterations; quem passar a usar perde o valor).
 */
export function lighterArcs(Arc: { prototype: unknown }) {
    const proto = Arc.prototype as ArcLike;
    const update = proto.updateData;
    proto.updateData = function (this: ArcLike) {
        this._iterations = 1 / arcSegments(this.geom.radius);
        return update.call(this);
    };
}
