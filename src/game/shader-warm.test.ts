import { describe, expect, it } from 'vitest';
import { warmBatchShaders } from './shader-warm';

// Desempenho da partida: as variantes do shader do lote compilavam nos primeiros segundos de jogo (20 a 50 ms cada).
describe('shaders aquecidos no VERSUS', () => {
    const fake = (max: number) => {
        const asked: number[] = [];
        let count = 0;
        const quad = {
            maxTexturesPerBatch: max,
            finalizeTextureCount: (n: number) => {
                count = n;
            },
            programManager: { getCurrentProgramSuite: () => asked.push(count) },
        };
        return {
            asked,
            renderer: { renderNodes: { getNode: (n: string) => (n === 'BatchHandlerQuad' ? quad : null) } },
        };
    };

    it('compila de 1 a N texturas, três variantes por momento ocioso', () => {
        const { asked, renderer } = fake(16);
        const queue: (() => void)[] = [];
        warmBatchShaders(
            renderer,
            () => true,
            (cb) => queue.push(cb),
        );
        expect(asked).toEqual([]);
        queue.shift()?.();
        expect(asked).toEqual([1, 2, 3]);
        while (queue.length) queue.shift()?.();
        expect(asked).toEqual(Array.from({ length: 16 }, (_, i) => i + 1));
    });

    it('saiu da partida no meio: para; renderer de canvas: nada', () => {
        const { asked, renderer } = fake(8);
        let alive = true;
        const queue: (() => void)[] = [];
        warmBatchShaders(
            renderer,
            () => alive,
            (cb) => queue.push(cb),
        );
        queue.shift()?.();
        alive = false;
        while (queue.length) queue.shift()?.();
        expect(asked).toEqual([1, 2, 3]);
        warmBatchShaders(
            {},
            () => true,
            () => {
                throw new Error('não devia agendar');
            },
        );
    });
});

describe('shaders aquecidos: tempo ocioso sobrando', () => {
    it('com folga no momento ocioso, compila várias de uma vez', () => {
        const asked: number[] = [];
        let count = 0;
        const quad = {
            maxTexturesPerBatch: 6,
            finalizeTextureCount: (n: number) => {
                count = n;
            },
            programManager: { getCurrentProgramSuite: () => asked.push(count) },
        };
        let left = 1; // folga pra mais uma depois das 3 de sempre
        const queue: ((d?: { timeRemaining(): number }) => void)[] = [];
        warmBatchShaders(
            { renderNodes: { getNode: () => quad } },
            () => true,
            (cb) => queue.push(cb),
        );
        queue.shift()?.({ timeRemaining: () => (left-- > 0 ? 40 : 0) });
        expect(asked).toEqual([1, 2, 3, 4]);
        while (queue.length) queue.shift()?.();
        expect(asked).toEqual([1, 2, 3, 4, 5, 6]);
    });
});
