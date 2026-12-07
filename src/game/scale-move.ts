/** O pedaço do ScaleManager do Phaser que a checagem usa (sem importar o Phaser). */
export interface MovingScale {
    parentSize: { width: number; height: number };
    getParentBounds(): boolean;
    updateBounds(): void;
    updateScale(): void;
}

/**
 * A quadra grande do celular anda o canvas de lado com transform (court-follow.ts). A cada 500 ms o Phaser confere a
 * caixa e, vendo o canvas em outro lugar, refazia a escala inteira (`refresh`: estilo do canvas, evento RESIZE, nomes
 * e caixa de batalha redesenhados e a textura deles subindo de novo), com o tamanho igual. Agora o `refresh` vem só
 * quando a caixa medida não é a da última escala (o `updateScale` mede a caixa no fim e a escala certa sai na checagem
 * seguinte, como antes); se só a posição mudou, basta atualizar os limites do toque.
 */
export function refreshOnlyOnResize(scale: MovingScale) {
    let used = { width: Number.NaN, height: Number.NaN };
    const update = scale.updateScale.bind(scale);
    scale.updateScale = () => {
        used = { width: scale.parentSize.width, height: scale.parentSize.height };
        update();
    };
    const check = scale.getParentBounds.bind(scale);
    scale.getParentBounds = () => {
        const moved = check();
        if (scale.parentSize.width !== used.width || scale.parentSize.height !== used.height) return true;
        if (moved) scale.updateBounds();
        return false;
    };
}
