/** O pedaço do ScaleManager do Phaser que a checagem usa (sem importar o Phaser). */
export interface MovingScale {
    parentSize: { width: number; height: number };
    getParentBounds(): boolean;
    updateBounds(): void;
}

/**
 * A quadra grande do celular anda o canvas de lado com transform (court-follow.ts). A cada 500 ms o Phaser confere a
 * caixa e, vendo o canvas em outro lugar, refazia a escala inteira (`refresh`: estilo do canvas, evento RESIZE, nomes
 * e caixa de batalha redesenhados e a textura deles subindo de novo), com o tamanho igual. Só a posição mudou: basta
 * atualizar os limites do toque. Mudou o tamanho: o `refresh` de sempre.
 */
export function refreshOnlyOnResize(scale: MovingScale) {
    const check = scale.getParentBounds.bind(scale);
    scale.getParentBounds = () => {
        const { width, height } = scale.parentSize;
        if (!check()) return false;
        if (scale.parentSize.width !== width || scale.parentSize.height !== height) return true;
        scale.updateBounds();
        return false;
    };
}
