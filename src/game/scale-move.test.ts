import { describe, expect, it } from 'vitest';
import { type MovingScale, refreshOnlyOnResize } from './scale-move';

/**
 * ScaleManager de mentira: `box` é o que a caixa do canvas mede; `getParentBounds` guarda o tamanho dela e diz true se
 * mudou o tamanho ou a posição (`moved`), como o do Phaser; `updateScale` escala com o tamanho guardado e mede de novo
 * no fim; `step` é a checagem de 500 ms (true = refresh).
 */
function fake() {
    const s = {
        box: { width: 390, height: 467, moved: false },
        parentSize: { width: 0, height: 0 },
        display: 0,
        bounds: 0,
        getParentBounds() {
            if (s.box.width !== s.parentSize.width || s.box.height !== s.parentSize.height) {
                s.parentSize = { width: s.box.width, height: s.box.height };
                return true;
            }
            return s.box.moved;
        },
        updateBounds() {
            s.bounds++;
        },
        updateScale() {
            s.display = s.parentSize.width;
            s.getParentBounds();
        },
        step() {
            if (!s.getParentBounds()) return false;
            s.updateScale();
            return true;
        },
    };
    refreshOnlyOnResize(s as MovingScale);
    s.updateScale();
    s.updateScale();
    return s;
}

describe('escala da partida com a quadra andando', () => {
    it('só a posição do canvas mudou (a quadra grande seguindo a bola): sem refresh, só os limites do toque', () => {
        const s = fake();
        s.box.moved = true;
        expect(s.step()).toBe(false);
        expect(s.bounds).toBe(1);
    });

    it('a quadra grande muda a caixa e chama refresh com o tamanho velho: a checagem seguinte acerta a escala', () => {
        const s = fake();
        s.box = { width: 650, height: 355, moved: true };
        // o refresh do court-follow: escala com o tamanho guardado (390) e só no fim mede a caixa nova
        s.updateScale();
        expect(s.display).toBe(390);
        expect(s.step()).toBe(true);
        expect(s.display).toBe(650);
        expect(s.step()).toBe(false);
    });

    it('nada mudou: nada a fazer', () => {
        const s = fake();
        expect(s.step()).toBe(false);
        expect(s.bounds).toBe(0);
    });
});
