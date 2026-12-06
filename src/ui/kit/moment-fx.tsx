import { type CSSProperties, useEffect, useState } from 'react';
import { playSfx } from '../../game/audio';
import { reduceMotionOn } from '../reduce-motion';
import './moment-fx.css';

/**
 * Peças dos momentos que se mexem (ADR 0010): a explosão de prêmio, as batidas de um momento e a escada de moedinhas.
 * Vieram do lab da revisão de fluidez (E-02, E-05, E-08).
 */

/**
 * As batidas de um momento (`[nome, ms desde o começo]`): avança sozinho, `to(nome)` pula (toque), e com Reduzir
 * movimento já nasce em `rest` (a última, se não disser).
 */
export function useBeats<B extends string>(steps: readonly (readonly [B, number])[], rest?: B) {
    const at = (b: B) => steps.findIndex(([x]) => x === b);
    const [i, setI] = useState(() => (reduceMotionOn() ? at(rest ?? steps[steps.length - 1][0]) : 0));
    useEffect(() => {
        if (i >= steps.length - 1) return;
        const id = window.setTimeout(() => setI(i + 1), steps[i + 1][1] - steps[i][1]);
        return () => clearTimeout(id);
    }, [i, steps]);
    return {
        beat: steps[i][0],
        /** Já passou (ou está em) `b`. */
        past: (b: B) => i >= at(b),
        to: (b: B) => setI((now) => Math.max(now, at(b))),
    };
}

/** A escada de moedinhas (o som da cascata do pós-jogo): o tom sobe a cada uma. Devolve o cancelar. */
export function coinLadder(n: number, gap: number): () => void {
    const ids = Array.from({ length: n }, (_, i) =>
        window.setTimeout(() => playSfx('select', 2 ** ((i * 2) / 12)), i * gap),
    );
    return () => {
        for (const id of ids) clearTimeout(id);
    };
}

const SHARD_COLORS = ['var(--yellow)', '#ffffff', 'var(--blue)', '#ffd84a', 'var(--green)', '#ffb02e'];

/** Explosão de prêmio: clarão, anel duplo e faíscas (a do Transformar do Ditto, em dourado). */
export function Burst({ n = 18, d = 90, ring = 'var(--yellow)' }: { n?: number; d?: number; ring?: string }) {
    return (
        <span className="mfx-burst" aria-hidden style={{ '--ring': ring } as CSSProperties}>
            <i className="mfx-flash" />
            <i className="mfx-ring" />
            <i className="mfx-ring mfx-ring2" />
            {Array.from({ length: n }, (_, i) => (
                <i
                    // biome-ignore lint/suspicious/noArrayIndexKey: lista fixa
                    key={i}
                    className="mfx-shard"
                    style={
                        {
                            '--a': `${(i / n) * 360 + (i % 4) * 9}deg`,
                            '--d': `${d + (i % 5) * 14}px`,
                            '--s': `${i % 3 === 0 ? 8 : 5}px`,
                            background: SHARD_COLORS[i % SHARD_COLORS.length],
                        } as CSSProperties
                    }
                />
            ))}
        </span>
    );
}
