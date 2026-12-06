import type { HTMLAttributes, ReactNode } from 'react';
import { levelRank } from '../../store/xp';

/** As gemas da Elite dos Quatro no anel (Lorelei gelo, Bruno lutador, Agatha fantasma, Lance dragão), nos vãos das pontas. */
const GEMS = [
    [24, 18, '#8fdcff'],
    [76, 18, '#e0773a'],
    [8, 68, '#b07ce8'],
    [92, 68, '#4f6cf0'],
] as const;

/**
 * A estrela do nível do treinador (barra de cima, Perfil, cartão, contagem), que evolui com o título (`levelRank`):
 * Novato amarela; Ás bronze de contorno grosso; Líder prata com o anel de insígnia; Elite ouro com as 4 gemas no anel;
 * Campeão com coroa e brilho; Mestre com o miolo vermelho e branco e um pulso. O tamanho vem da classe de quem usa.
 * `mini` (a barra de cima, 36 px): só o metal e o miolo, sem anel, gemas nem coroa (lá a coroa cobria o avatar).
 */
export function LevelStar({
    level,
    className = '',
    children = level,
    mini = false,
    ...rest
}: { level: number; children?: ReactNode; mini?: boolean } & HTMLAttributes<HTMLSpanElement>) {
    const tier = levelRank(level);
    const deco = mini ? 0 : tier;
    return (
        <span {...rest} className={`res-lv lv-star-${tier} lv-rank-${tier}${className ? ` ${className}` : ''}`}>
            {deco >= 2 && (
                <svg className="lv-badge" viewBox="0 0 100 100" aria-hidden>
                    <circle className="lv-ring-ink" cx="50" cy="54" r="44" />
                    <circle className="lv-ring" cx="50" cy="54" r="44" />
                    {deco >= 3 &&
                        GEMS.map(([x, y, c]) => (
                            <rect
                                key={c}
                                x={x - 6}
                                y={y - 6}
                                width="12"
                                height="12"
                                fill={c}
                                transform={`rotate(45 ${x} ${y})`}
                            />
                        ))}
                </svg>
            )}
            {tier >= 5 && <i className="lv-core" />}
            {deco >= 4 && <i className="lv-shine" />}
            {deco >= 4 && (
                <svg className="lv-crown" viewBox="0 0 40 24" aria-hidden>
                    <path d="M4 21 L2 5 L12 12 L20 2 L28 12 L38 5 L36 21 Z" />
                </svg>
            )}
            <b className="cb-num">{children}</b>
        </span>
    );
}
