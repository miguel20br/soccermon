import { HudIcon } from './MatchHud';
import './day-dots.css';

/**
 * Dias de jogo (xp.ts): as 7 bolinhas do ciclo, a 7ª é o baú. `fresh` = a de hoje acabou de acender (estoura no lugar);
 * os Descansos guardados ficam no fim, como escudinhos.
 */
export function DayDots({
    lit,
    fresh = false,
    rests = 0,
    label,
}: {
    lit: number;
    fresh?: boolean;
    rests?: number;
    label: string;
}) {
    return (
        <span className="dd" role="img" aria-label={label}>
            {Array.from({ length: 7 }, (_, i) => (
                <i
                    // biome-ignore lint/suspicious/noArrayIndexKey: a bolinha é a posição
                    key={i}
                    className={`dd-dot${i === 6 ? ' is-chest' : ''}${i < lit ? ' is-on' : ''}${fresh && i === lit - 1 ? ' is-new' : ''}`}
                >
                    {i === 6 && <HudIcon kind="chest" />}
                </i>
            ))}
            {rests > 0 && (
                <span className="dd-rest">
                    <HudIcon kind="defensive" />
                    {rests > 1 && <b>{rests}</b>}
                </span>
            )}
        </span>
    );
}
