import type { CSSProperties } from 'react';
import { natalOn } from '../tema';

/**
 * Neve do Natal (ui/tema.ts, `natalOn`): flocos de pixel caindo por cima do cenário, só CSS (`transform`), sem toque.
 * 36 flocos, 24 no celular; com "Reduzir movimento" (ou `prefers-reduced-motion`) não aparece. Posições fixas (sem
 * sorteio): a mesma neve em todo print. O atraso negativo espalha os flocos já na entrada, que é um fade de 300 ms.
 */
const FLAKES = Array.from({ length: 36 }, (_, i) => {
    const r = (k: number) => (((i + 1) * 7919 * k) % 997) / 997;
    const x = `${((i * 61.8 + 7) % 100).toFixed(1)}%`;
    const style = {
        '--x': x,
        '--d': `${(9 + r(3) * 8).toFixed(1)}s`,
        '--t': `${(-r(5) * 17).toFixed(1)}s`,
        '--dx': `${Math.round((r(11) - 0.5) * 60)}px`,
    } as CSSProperties;
    return { x, style };
});

export function Neve() {
    return (
        <div className="neve" aria-hidden>
            {FLAKES.map(({ x, style }, i) => (
                // 1 de cada 3 é o floco grande (cruz de pixel)
                <i key={x} className={i % 3 ? undefined : 'g'} style={style} />
            ))}
        </div>
    );
}

/** O cordão de luzes do Natal no alto da placa (natal.css): primeiro filho de quem tem `position` (placa, telão, festão). */
export const Luzes = () => (natalOn ? <i className="luzes" aria-hidden /> : null);

/**
 * A capa de Natal das telas de fora dos ambientes (VERSUS, campeão, mapa da copa e da Rota, Time Ultimate, menu de
 * modos, Perfil): o festão com o pisca-pisca no alto, por cima de tudo, e a neve atrás do conteúdo (V-04 da revisão
 * geral: os flocos passavam por cima dos números da carta e dos botões). Sem toque. Quem chama confere `natalOn`.
 */
export function NatalCapa() {
    return (
        <>
            <div className="natal-neve-fundo" aria-hidden>
                <Neve />
            </div>
            <div className="natal-capa" aria-hidden>
                <div className="natal-festao">
                    <Luzes />
                </div>
            </div>
        </>
    );
}
