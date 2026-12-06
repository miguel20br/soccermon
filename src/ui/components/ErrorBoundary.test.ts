import { describe, expect, it, vi } from 'vitest';

const reportError = vi.fn();
vi.mock('../../analytics/track', () => ({ reportError }));
const { ErrorBoundary } = await import('./ErrorBoundary');
const { isChunkError, OfflineNotice } = await import('./AppNotice');

describe('ErrorBoundary', () => {
    it('a tela de crash manda o evento de erro (antes só ia pro console)', () => {
        const err = new TypeError("Cannot read properties of undefined (reading 'zoom')");
        const b = new ErrorBoundary({ children: null });
        b.setState = () => {};
        vi.spyOn(console, 'error').mockImplementation(() => {});
        b.componentDidCatch(err, { componentStack: '\n    at Home' });
        expect(reportError).toHaveBeenCalledWith('react', err);
    });
});

describe('sem conexão quando um pedaço do jogo ia baixar (Voltar pra partida, entrada do UT)', () => {
    const show = (e: Error) => {
        const b = new ErrorBoundary({ children: null });
        b.state = { error: e, stack: null, copied: null };
        return b.render() as { type: unknown };
    };
    it('falha de import dinâmico (Chrome, Firefox, Safari, CSS do Vite) mostra o aviso de sem conexão', () => {
        for (const msg of [
            'Failed to fetch dynamically imported module: https://soccermon.com/bundle/Ultimate-BuYRMxLy.js',
            'error loading dynamically imported module: https://soccermon.com/bundle/PhaserCanvas-B_B8ifDy.js',
            'Importing a module script failed.',
            'Unable to preload CSS for /bundle/Ultimate-BDMTkk2-.css',
        ]) {
            expect(isChunkError(new TypeError(msg))).toBe(true);
            expect(show(new TypeError(msg)).type).toBe(OfflineNotice);
        }
    });
    it('erro de tela de verdade continua na tela de erro', () => {
        const e = new TypeError("Cannot read properties of undefined (reading 'zoom')");
        expect(isChunkError(e)).toBe(false);
        expect(show(e).type).not.toBe(OfflineNotice);
    });
});
