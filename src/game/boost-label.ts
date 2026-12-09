import { BOOST_TO_ATTR } from '../engine/moves';

/**
 * Estágios da Gen 1 de um golpe (atk, spe…) viram as siglas da carta que mexem em campo, no máximo duas ("CHU FOR"):
 * o rótulo do momento de atributo (status-fx.ts). Subida vence descida quando o golpe faz as duas.
 */
export function boostLabel(
    boosts: Partial<Record<string, number>>,
    short: Record<string, string>,
): { label: string; up: boolean } | null {
    const ups = new Set<string>();
    const downs = new Set<string>();
    for (const [stat, n] of Object.entries(boosts))
        for (const attr of BOOST_TO_ATTR[stat] ?? []) ((n ?? 0) >= 0 ? ups : downs).add(attr);
    const set = ups.size ? ups : downs;
    if (!set.size) return null;
    const label = [...set]
        .slice(0, 2)
        .map((a) => short[a] ?? a)
        .join(' ');
    return { label, up: ups.size > 0 };
}
