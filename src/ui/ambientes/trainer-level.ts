import { useGame } from '../../store/game-store';
import { totalXp, xpLevel, xpOn } from '../../store/xp';
import { levelOfDone } from './metas';

/**
 * O nível do treinador (barra de cima, Sede, Perfil, cartão): com a bandeira do XP (xp.ts), o do XP, com as missões
 * valendo XP; sem ela, o das missões, como sempre.
 */
export function useTrainerLevel(): { level: number; n: number; goal: number } {
    const done = useGame((s) => s.profile.missionsDone);
    const xp = useGame((s) => (xpOn() ? totalXp(s) : -1));
    return xp < 0 ? levelOfDone(done) : xpLevel(xp);
}
