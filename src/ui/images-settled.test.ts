import { afterEach, describe, expect, it, vi } from 'vitest';
import { imagesSettled, screenSettled } from './images-settled';

const img = (complete: boolean) => {
    const on: Record<string, () => void> = {};
    return {
        complete,
        addEventListener: (ev: string, cb: () => void) => {
            on[ev] = cb;
        },
        fire: (ev: string) => on[ev]?.(),
    };
};
const tick = () => new Promise((r) => setTimeout(r, 0));

// Desempenho do carregamento: o prefetch da partida e das telas disputava a rede com o logo da Home (o LCP).
describe('prefetch depois da Home', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.useRealTimers();
    });

    it('espera as imagens que ainda estão chegando (carregou ou falhou), com teto', async () => {
        const a = img(true);
        const b = img(false);
        const c = img(false);
        let done = false;
        void imagesSettled([a, b, c] as unknown as HTMLImageElement[], 60000).then(() => {
            done = true;
        });
        await tick();
        b.fire('load');
        await tick();
        expect(done).toBe(false);
        c.fire('error');
        await tick();
        expect(done).toBe(true);
        vi.useFakeTimers();
        let capped = false;
        void imagesSettled([img(false)] as unknown as HTMLImageElement[], 3000).then(() => {
            capped = true;
        });
        await vi.advanceTimersByTimeAsync(3000);
        expect(capped).toBe(true);
    });

    it('espera a Home aparecer (pedaço que chega depois do load) e só então olha as imagens dela', async () => {
        vi.useFakeTimers();
        let home: object | null = null;
        const logo = img(false);
        vi.stubGlobal('document', { querySelector: () => home, images: [logo] });
        let done = false;
        void screenSettled('.amb', 4000).then(() => {
            done = true;
        });
        await vi.advanceTimersByTimeAsync(1000);
        expect(done).toBe(false);
        home = {};
        await vi.advanceTimersByTimeAsync(200);
        expect(done).toBe(false); // apareceu; o logo ainda vem
        logo.fire('load');
        await vi.advanceTimersByTimeAsync(0);
        expect(done).toBe(true);
    });
});
