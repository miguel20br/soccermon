import { describe, expect, it } from 'vitest';
import { arcSegments, lighterArcs } from './arc-detail';

describe('lados dos círculos da partida', () => {
    it('partícula pequena com poucos lados, círculo grande com os 100 de sempre', () => {
        expect(arcSegments(1.5)).toBe(24);
        expect(arcSegments(3)).toBeLessThan(40);
        expect(arcSegments(13)).toBeLessThan(100);
        expect(arcSegments(200)).toBe(100);
    });

    it('a corda nunca se afasta mais de 0,25 px da tela do círculo no pior caso', () => {
        for (const r of [1, 2, 3, 4.5, 6, 10, 13, 20, 30]) {
            const R = r * 3 * 1.6 * 3;
            const n = arcSegments(r);
            if (n < 100) expect(R * (1 - Math.cos(Math.PI / n))).toBeLessThanOrEqual(0.25 + 1e-9);
        }
    });

    it('o Arc passa a usar os lados do raio (antes, 100 pra qualquer um)', () => {
        class Arc {
            geom = { radius: 3 };
            _iterations = 0.01;
            updateData() {
                return Math.round(1 / this._iterations);
            }
        }
        lighterArcs(Arc);
        expect(new Arc().updateData()).toBe(arcSegments(3));
    });
});
