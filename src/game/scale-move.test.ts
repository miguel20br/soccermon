import { describe, expect, it } from 'vitest';
import { type MovingScale, refreshOnlyOnResize } from './scale-move';

/** ScaleManager de mentira: `next` é o que a caixa mede na próxima checagem; mexer só na posição devolve true. */
function fake(next: { width: number; height: number; moved: boolean }) {
    const s = {
        parentSize: { width: 390, height: 300 },
        bounds: 0,
        getParentBounds() {
            if (next.width !== s.parentSize.width || next.height !== s.parentSize.height) {
                s.parentSize = { width: next.width, height: next.height };
                return true;
            }
            return next.moved;
        },
        updateBounds() {
            s.bounds++;
        },
    };
    refreshOnlyOnResize(s as MovingScale);
    return s;
}

describe('escala da partida com a quadra andando', () => {
    it('só a posição do canvas mudou (a quadra grande seguindo a bola): sem refresh, só os limites do toque', () => {
        const s = fake({ width: 390, height: 300, moved: true });
        expect(s.getParentBounds()).toBe(false);
        expect(s.bounds).toBe(1);
    });

    it('a caixa mudou de tamanho (girar o celular): refresh como antes', () => {
        const s = fake({ width: 844, height: 300, moved: false });
        expect(s.getParentBounds()).toBe(true);
        expect(s.bounds).toBe(0);
    });

    it('nada mudou: nada a fazer', () => {
        const s = fake({ width: 390, height: 300, moved: false });
        expect(s.getParentBounds()).toBe(false);
        expect(s.bounds).toBe(0);
    });
});
