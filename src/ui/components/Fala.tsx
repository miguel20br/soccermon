import type { ReactNode } from 'react';

/**
 * A fala de personagem do jogo inteiro (frente 5): a caixa de texto do FireRed com o rosto de quem fala e o nome em
 * negrito. Ambientes, resultado, VERSUS e mapa da Rota usam esta; a que digita letra a letra (`RoomDialog`) veste a
 * mesma caixa.
 */
export function Fala({
    face,
    who,
    children,
    className,
}: {
    /** Sprite do treinador (arquivo de 80 px); o rosto sai do recorte de cima. */
    face?: string;
    who?: string;
    children: ReactNode;
    className?: string;
}) {
    return (
        <div className={`rt-talk${className ? ` ${className}` : ''}`}>
            {face && (
                <span className="rt-talk-face">
                    <img className="pixel" src={face} alt="" width="80" height="80" draggable={false} />
                </span>
            )}
            <p>
                {who && <b>{who}</b>} {children}
            </p>
        </div>
    );
}
