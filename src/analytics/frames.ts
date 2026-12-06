/**
 * Régua de desempenho no aparelho de verdade (otimização, onda 0/1): quadros longos (Long Animation Frames, Chrome 123+)
 * e o fps das telas de menu que mais pesam (Home e draft). Cada `takePerf` devolve o resumo desde o anterior e zera:
 * o `screen` leva o da tela que saiu e o `match_end` o da partida (VERSUS incluso). Sem evento novo no banco: são campos
 * dentro dos que já existem (track.ts).
 */

/** O que a API dá de cada quadro longo (o TypeScript ainda não tem o tipo). */
interface LoafEntry {
    duration: number;
    scripts?: { duration: number; sourceURL?: string; sourceFunctionName?: string; invoker?: string }[];
}

/** O culpado de cada script: arquivo sem o hash do build e a função (ou quem chamou), curto. */
export function culprit(s: { sourceURL?: string; sourceFunctionName?: string; invoker?: string }): string {
    const file =
        (s.sourceURL ?? '')
            .split(/[?#]/)[0]
            .split('/')
            .pop()
            ?.replace(/-[\w-]{8}\.js$/, '.js') ?? '';
    return `${file || '?'}:${s.sourceFunctionName || s.invoker || '?'}`.slice(0, 80);
}

/** Juntador dos quadros longos de uma volta: quantos, ms somados, o maior e o script que mais tempo levou. */
export class LongFrames {
    private n = 0;
    private ms = 0;
    private max = 0;
    private by = new Map<string, number>();

    add(e: LoafEntry) {
        this.n++;
        this.ms += e.duration;
        this.max = Math.max(this.max, e.duration);
        for (const s of e.scripts ?? []) {
            const k = culprit(s);
            this.by.set(k, (this.by.get(k) ?? 0) + s.duration);
        }
    }

    take(): { long_n: number; long_ms: number; long_max: number; long_top: string | null } {
        const top = [...this.by].sort((a, b) => b[1] - a[1])[0];
        const r = {
            long_n: this.n,
            long_ms: Math.round(this.ms),
            long_max: Math.round(this.max),
            long_top: top?.[0] ?? null,
        };
        this.n = 0;
        this.ms = 0;
        this.max = 0;
        this.by.clear();
        return r;
    }
}

/** fps por requestAnimationFrame: médio e a pior janela de 1 s. Quadro de mais de 250 ms (aba escondida) não conta. */
export class FpsMeter {
    private frames = 0;
    private ms = 0;
    private win = { ms: 0, n: 0 };
    private min = Number.POSITIVE_INFINITY;

    frame(dt: number) {
        if (!(dt > 0) || dt > 250) return;
        this.frames++;
        this.ms += dt;
        this.win.ms += dt;
        this.win.n++;
        if (this.win.ms >= 1000) {
            this.min = Math.min(this.min, (this.win.n * 1000) / this.win.ms);
            this.win = { ms: 0, n: 0 };
        }
    }

    take(): { fps: number; fps_min: number | null } | null {
        const r = this.frames
            ? {
                  fps: Math.round((this.frames * 1000) / this.ms),
                  fps_min: Number.isFinite(this.min) ? Math.round(this.min) : null,
              }
            : null;
        this.frames = 0;
        this.ms = 0;
        this.win = { ms: 0, n: 0 };
        this.min = Number.POSITIVE_INFINITY;
        return r;
    }
}

const long = new LongFrames();
const fps = new FpsMeter();
let lapAt = 0;
let raf = 0;
let last = 0;

const loop = (t: number) => {
    if (last) fps.frame(t - last);
    last = t;
    raf = requestAnimationFrame(loop);
};

/** Liga a escuta dos quadros longos (uma vez, com as estatísticas ligadas). */
export function startPerf() {
    lapAt = performance.now();
    try {
        new PerformanceObserver((l) => {
            for (const e of l.getEntries()) long.add(e as unknown as LoafEntry);
        }).observe({ type: 'long-animation-frame', buffered: true });
    } catch {
        // navegador sem LoAF (Safari, Firefox): vai só o fps
    }
}

/** Mede o fps enquanto `on` (Home e draft; a partida tem o dela, em game/quality.ts). */
export function measureFps(on: boolean) {
    if (on && !raf && typeof requestAnimationFrame !== 'undefined') {
        last = 0;
        raf = requestAnimationFrame(loop);
    } else if (!on && raf) {
        cancelAnimationFrame(raf);
        raf = 0;
    }
}

/** O resumo desde a última volta (e zera): segundos, quadros longos e, se mediu, o fps. */
export function takePerf(): Record<string, number | string | null> {
    const now = performance.now();
    const r = { perf_s: Math.round((now - lapAt) / 1000), ...long.take(), ...fps.take() };
    lapAt = now;
    return r;
}
