import { describe, expect, it } from 'vitest';
import { culprit, FpsMeter, LongFrames } from './frames';

describe('régua de desempenho (frames.ts)', () => {
    it('quadros longos: conta, soma, o maior e o script que mais pesou (sem o hash do build); zera a cada volta', () => {
        const l = new LongFrames();
        const url = 'https://soccermon.com/bundle/sprite-scale-AbC12_x9.js';
        l.add({ duration: 120, scripts: [{ duration: 90, sourceURL: url, sourceFunctionName: 'fitPixelSprites' }] });
        l.add({ duration: 60, scripts: [{ duration: 40, sourceURL: '', invoker: 'FrameRequestCallback' }] });
        expect(l.take()).toEqual({
            long_n: 2,
            long_ms: 180,
            long_max: 120,
            long_top: 'sprite-scale.js:fitPixelSprites',
        });
        expect(l.take()).toEqual({ long_n: 0, long_ms: 0, long_max: 0, long_top: null });
        expect(culprit({ invoker: 'FrameRequestCallback' })).toBe('?:FrameRequestCallback');
    });

    it('fps: médio e a pior janela de 1 s; quadro de aba escondida não conta', () => {
        const f = new FpsMeter();
        for (let i = 0; i < 60; i++) f.frame(1000 / 60);
        for (let i = 0; i < 61; i++) f.frame(1000 / 30);
        f.frame(5000);
        expect(f.take()).toEqual({ fps: 40, fps_min: 30 });
        expect(f.take()).toBeNull();
    });
});
