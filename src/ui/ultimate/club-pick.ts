import type { Position } from '../../engine/attributes';
import { FORMATIONS } from '../../engine/formations';
import { viewInstance } from '../../engine/instance';
import { chemTotal } from '../../store/ultimate/chemistry';
import { STARTERS } from '../../store/ultimate/rules';
import { setMember as teamWith, type UltimateSave } from '../../store/ultimate/ultimate';
import { type Metal, metalOf } from '../rarity';
import { ratingAt } from '../rating';
import { chemOf } from './Chemistry';

/** Na posição (principal ou alternativa) primeiro, fora dela depois. */
const FIT_RANK = { main: 0, alt: 0, off: 1 } as const;

/** Filtro da grade do Clube (a faixa aberta): posição que a carta joga e metal pela nota. */
export interface ClubFilter {
    pos: Position | null;
    metal: Metal | null;
}

/**
 * A faixa do Clube embaixo da quadra (e a grade, quando ela abre): as cartas fora do time. Com uma vaga marcada (`i`,
 * na ordem do time), primeiro quem joga na posição dela (principal ou alternativa, como a lista de Trocar), pela nota
 * na vaga, e `chem` = quanto a química do time muda com ela lá (a mesma troca do store e a mesma conta da quadra). Sem
 * vaga, pela nota da carta. `f` filtra (só a grade usa).
 */
export function stripCards(u: UltimateSave, i: number | null, f?: ClubFilter) {
    const role = i === null || i >= STARTERS ? 'ANY' : FORMATIONS[u.team.formation].slots[i];
    const now = chemTotal(chemOf(u).ch);
    return u.cards
        .filter((c) => {
            if (u.team.order.includes(c.uid)) return false;
            const v = viewInstance(c);
            return (!f?.pos || v.positions.includes(f.pos)) && (!f?.metal || metalOf(v.overall) === f.metal);
        })
        .map((c) => ({
            c,
            r: ratingAt(c, role),
            chem: i === null ? 0 : chemTotal(chemOf({ ...u, team: teamWith(u.team, i, c.uid) }).ch) - now,
        }))
        .sort((a, b) => FIT_RANK[a.r.fit] - FIT_RANK[b.r.fit] || b.r.rating - a.r.rating);
}

export type StripTap = { slot: number } | { uid: string };
/**
 * Toque em dois, como na quadra: vaga marcada + carta da faixa (ou da grade) = a carta entra na vaga; carta primeiro,
 * ela fica marcada e entra na próxima vaga tocada; tocar nela de novo desmarca. `place` = a troca do store (vaga,
 * carta), uma vez.
 */
export function stripTap(
    slot: number | null,
    held: string | null,
    tap: StripTap,
): { place?: [number, string]; held: string | null } {
    if ('uid' in tap)
        return slot === null ? { held: held === tap.uid ? null : tap.uid } : { place: [slot, tap.uid], held: null };
    return held ? { place: [tap.slot, held], held: null } : { held: null };
}
