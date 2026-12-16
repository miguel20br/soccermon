import { rivalTrainer } from '../../engine/cup-map';
import { useT } from '../../i18n/react';
import { type TrainerId, trainerSrc } from '../../store/missions';
import { Fala } from './Fala';

/** Fala do treinador do clube rival depois do jogo (Copa): provoca quando ganha, reconhece quando perde. */
export function LeaderQuote({ club, won }: { club: string; won: boolean }) {
    const { d } = useT();
    // líder do ginásio ou o treinador do time da Rota
    const id = rivalTrainer(club);
    const l = id ? d.match.leaders[id as keyof typeof d.match.leaders] : undefined;
    if (!id || !l) return null;
    return (
        <Fala className="leader-quote" face={trainerSrc(id as TrainerId)} who={l.name}>
            {won ? l.lose : l.win}
        </Fala>
    );
}
