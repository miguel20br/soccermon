/**
 * O Phaser 4 compila uma variante do shader do lote de sprites para cada número de texturas no lote (1 a 16). Elas
 * apareciam no meio da partida, nos primeiros segundos de jogo (de 20 a 50 ms cada, uma dúzia delas). Aqui elas são
 * compiladas antes, enquanto o VERSUS está na frente: uma por vez, em momentos ociosos, pra não travar a animação dele.
 */
interface QuadNode {
    maxTexturesPerBatch: number;
    finalizeTextureCount(count: number): void;
    programManager: { getCurrentProgramSuite(): unknown };
}
interface Renderer {
    renderNodes?: { getNode(name: string): unknown } | null;
}

type Idle = (cb: (deadline?: { timeRemaining(): number }) => void) => void;
const idleOf = (): Idle =>
    typeof window !== 'undefined' && window.requestIdleCallback
        ? (cb) => window.requestIdleCallback(cb, { timeout: 200 })
        : (cb) => setTimeout(cb, 50);

/**
 * Compila as variantes 1..N do lote (`BatchHandlerQuad`): três por chamada de `idle`, mais enquanto sobrar tempo
 * ocioso nela. `alive` diz se a cena ainda existe
 * (saiu da partida no meio: para). Renderer de canvas (sem `renderNodes`): nada. O próximo lote acerta o número de
 * texturas de novo antes de desenhar (`finalizeTextureCount` em cada `run`), então nada muda no que aparece.
 */
export function warmBatchShaders(renderer: Renderer, alive: () => boolean, idle: Idle = idleOf()): void {
    const quad = renderer.renderNodes?.getNode('BatchHandlerQuad') as QuadNode | null | undefined;
    if (!quad?.programManager) return;
    const max = quad.maxTexturesPerBatch;
    let n = 1;
    const step = (deadline?: { timeRemaining(): number }) => {
        // 3 por vez mesmo sem folga (o ocioso que chega pelo timeout, com o VERSUS animando): ~2 a 5 ms cada
        let k = 0;
        do {
            if (!alive()) return;
            try {
                quad.finalizeTextureCount(n);
                quad.programManager.getCurrentProgramSuite();
            } catch {
                return; // renderer destruído no meio: deixa pra partida
            }
        } while (++n <= max && (++k < 3 || (deadline?.timeRemaining() ?? 0) > 10));
        if (n <= max) idle(step);
    };
    idle(step);
}
