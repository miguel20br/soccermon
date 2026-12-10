import { type CSSProperties, useState } from 'react';
import { matchMvp } from '../../engine/mvp';
import type { MatchResult } from '../../engine/runners/batch-runner';
import { useT } from '../../i18n/react';
import { useGame } from '../../store/game-store';
import { Beat, useCascade } from '../kit/Cascade';
import { MomentStage } from '../kit/MomentStage';
import { finalOutcome, HudIcon } from './MatchHud';
import { cardSprite } from './PokeCard';

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

/**
 * Fim de partida em tela cheia (cara-de-jogo.md, decisão 6): no apito final a cartela cobre a quadra parada com o
 * placar grande. Na copa é só o placar: o ₽ passa na contagem do fim (MatchCount) e o craque e o próximo rival estão no
 * Resultado (QA de 10/12: o pós-jogo dizia tudo duas ou três vezes). Fora da copa (Duelo, Liga, Time Ultimate), sem
 * Resultado de copa depois, o craque do seu lado entra embaixo. "Ver a quadra" fecha a cartela e deixa o "Ver
 * resultado" de sempre na barra do polegar. Só mostra; nada muda no jogo.
 */
export function FinalCard({
    score,
    shootout,
    names,
    colors,
    liga,
    duel,
    heading = false,
    onGo,
}: {
    score: [number, number];
    shootout: [number, number] | null;
    names: [string, string];
    colors: [number, number];
    liga: boolean;
    /** Duelo: o seu lado, a partida (não mora no store) e o rótulo do botão. */
    duel?: { side: 0 | 1; match: MatchResult | null; label: string };
    /** VITÓRIA/DERROTA em cima do placar: só onde a tela seguinte não diz (Liga, Time Ultimate). Na copa e no Duelo a
     * palavra fica pro Resultado e a cartela é o placar grande. */
    heading?: boolean;
    onGo: () => void;
}) {
    const { t } = useT();
    const run = useGame((s) => (liga || duel ? null : s.run));
    const storeMatch = useGame((s) => s.match);
    const match = duel ? duel.match : storeMatch;
    const side = duel?.side ?? 0;
    const [open, setOpen] = useState(true);
    const outcome = finalOutcome(score, shootout, side);
    const star = match && !run ? matchMvp(match, side) : null;
    const c = useCascade(star ? [0, 450] : [0]);
    const go = (
        <button type="button" className="btn confirm bc-result" onClick={onGo}>
            {duel?.label ?? t('match.seeResult')}
        </button>
    );
    // aberta, a cartela tem o seu "Ver resultado" (o da barra só volta quando ela fecha)
    if (!open) return go;
    return (
        <MomentStage
            label={t('match.finalCard.aria')}
            className={`k-final ${outcome}`}
            style={{ '--home': hex(colors[0]), '--away': hex(colors[1]) } as CSSProperties}
        >
            {/* biome-ignore lint/a11y/useKeyWithClickEvents lint/a11y/noStaticElementInteractions: tocar pula a contagem; os botões ficam no teclado */}
            <div className="k-final-body" onClick={c.skip}>
                {/* sem a manchete na tela, o leitor de tela ainda ouve o resultado */}
                <h1 className={heading ? `k-moment-title k-pop ${outcome}` : 'sr-only'}>
                    {t(`match.final.${outcome}`)}
                </h1>
                <div className={`rh-score k-final-score${heading ? '' : ' k-pop k-final-solo'}`}>
                    <div className="rh-team home">
                        <span>{names[0]}</span>
                    </div>
                    <b className={score[0] > score[1] ? 'lead' : ''}>{score[0]}</b>
                    <span className="rh-x">x</span>
                    <b className={score[1] > score[0] ? 'lead' : ''}>{score[1]}</b>
                    <div className="rh-team away">
                        <span>{names[1]}</span>
                    </div>
                </div>
                {shootout && <div className="rh-pens">{t('match.penalties', { a: shootout[0], b: shootout[1] })}</div>}
                {star && (
                    <Beat on={c.step > 1} className="k-final-star">
                        <img className="pixel" src={cardSprite(star)} alt="" width={64} height={64} />
                        <span className="k-seal">
                            <HudIcon kind="max" />
                            {t('match.finalCard.star')}: {star.name}
                        </span>
                    </Beat>
                )}
            </div>
            <div className="k-final-actions">
                <button type="button" className="btn ghost" onClick={() => setOpen(false)}>
                    {t('match.finalCard.court')}
                </button>
                <button type="button" className="btn confirm big" onClick={onGo} data-autofocus>
                    {duel?.label ?? t('match.seeResult')}
                    <HudIcon kind="next" />
                </button>
            </div>
        </MomentStage>
    );
}
