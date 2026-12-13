import { useLayoutEffect, useRef } from 'react';
import { watchFitLines } from '../fit-lines';

/**
 * A descrição curta da carta de item e da MT (`.tactic-desc`): termina numa linha inteira com "…" quando não cabe
 * (fit-lines.ts). O texto inteiro fica no `title` e na folha que abre ao tocar na carta.
 */
export function FitDesc({ text, className = 'tactic-desc' }: { text: string; className?: string }) {
    const ref = useRef<HTMLSpanElement>(null);
    // biome-ignore lint/correctness/useExhaustiveDependencies: texto novo, medida nova
    useLayoutEffect(() => (ref.current ? watchFitLines(ref.current) : undefined), [text]);
    return (
        <span ref={ref} className={className} title={text}>
            {text}
        </span>
    );
}
