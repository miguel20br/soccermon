import { abilityEffect } from './abilities';
import type { Position } from './attributes';
import { SPECIES, species } from './data';
import { type PokemonInstance, slotRating, viewInstance } from './instance';
import { EVERSTONE } from './items';
import { has } from './sponsors';
import type { PlayerStats } from './state';
import { movesAfterEvolution } from './tm';

/**
 * Evolução no meio da partida: o Pokémon que joga muito acima do normal para a posição dele evolui na
 * próxima bola parada ("X está evoluindo!"), e a evolução vale para o resto da copa.
 *
 * Um gol ou uma defesa sozinhos não bastam: a "barra" junta tudo o que ele fez na partida, com peso por
 * posição (o Fixo desarma e distribui, o goleiro defende, o Pivô finaliza), para que todas as posições
 * evoluam com frequência parecida.
 */
const POINTS: Partial<Record<keyof PlayerStats, number>> = {
    goals: 4,
    assists: 3,
    shotsOnTarget: 1,
    saves: 1.5,
    tacklesWon: 1.2,
    interceptions: 0.6,
    passesCompleted: 0.1,
    movesUsed: 0.5,
};

/** Normaliza pelo que cada posição costuma produzir numa partida (scripts/evo-report.ts). */
const ROLE_SCALE: Record<Position, number> = { GK: 1.5, FIXO: 3.5, ALA: 0.7, PIVO: 0.5 };

/**
 * Pontos para evoluir. O seu time acumula a barra entre as partidas da copa (`PokemonInstance.evo`), então o
 * limiar é mais alto (decidido com o Miguel em 16/10/2026: ~1,24 evolução por copa, era ~1; 15 → 14 no Bloco 2 do
 * balanceamento, 17/10, com a promessa no draft: ~1,2 por copa para quem escolhe pela nota evoluída). O rival não acumula:
 * o limiar dele vale pra uma partida só.
 */
export const EVO_THRESHOLD = 14;
/** O rival evolui com a mesma barra que você (Miguel, 05/11/2026: era 10 contra 14, zebra contra o jogador). */
export const RIVAL_EVO_THRESHOLD = EVO_THRESHOLD;
/** Clube Formador de Pallet (Patrocínio): o seu time evolui com 10 em vez de 14 (Miguel, 23/10/2026). */
export const FORMADOR_EVO_THRESHOLD = 10;

/** Limiar do seu time com os Patrocínios da copa (a barra da carta e a partida usam o mesmo). */
export const evoThreshold = (sponsors?: readonly string[]) =>
    has(sponsors, 'formador') ? FORMADOR_EVO_THRESHOLD : EVO_THRESHOLD;

/** Barra de evolução agora: o que ele trouxe das partidas anteriores + o que fez nesta. */
export const evoProgress = (inst: PokemonInstance, stats: PlayerStats, role: Position) =>
    (inst.evo ?? 0) + evoScore(stats, role);
/** Limiar de quem evolui: o seu time e todo time de técnico humano (os dois lados do Duelo, decidido em 18/10) usam o alto. */
export const evoNeeded = (team: 0 | 1, humanCoach = false, sponsors?: readonly string[]) =>
    team === 0 || humanCoach ? evoThreshold(sponsors) : RIVAL_EVO_THRESHOLD;

export function evoScore(stats: PlayerStats, role: Position): number {
    let total = 0;
    for (const [k, w] of Object.entries(POINTS) as [keyof PlayerStats, number][]) total += stats[k] * w;
    return total * ROLE_SCALE[role];
}

const MAX_ID = SPECIES.length;

/** Para quem o Pokémon evolui (só para espécies do jogo); várias opções (Eevee) → fixo pelo uid. */
export function evolutionTarget(speciesId: number, uid: string): number | null {
    const options = species(speciesId).evolvesTo.filter((e) => e.id <= MAX_ID);
    if (!options.length) return null;
    // o lado do duelo (`~h`/`~g` no fim do uid) não entra: a carta do draft e a partida do duelo evoluem pro mesmo
    let h = 0;
    for (const c of uid.replace(/~[hg]$/, '')) h = (h * 31 + c.charCodeAt(0)) >>> 0;
    return options[h % options.length].id;
}

/** Ainda evolui (o Ditto nunca evolui). */
export const evolves = (inst: PokemonInstance) =>
    inst.ability !== 'imposter' && evolutionTarget(inst.speciesId, inst.uid) !== null;

/** A Pedra Eterna está segurando a evolução dele (só vale em quem ainda evolui). */
export const holdsEvolution = (inst: PokemonInstance) => inst.item === 'everstone' && evolves(inst);

/**
 * Barra depois da partida de quem segura a Pedra Eterna: para no limite, e a partida em que ela passou dele vira +1 de
 * carga (até `EVERSTONE.maxCharge`). Abaixo do limite, a barra sobe como a de todo mundo.
 */
export function holdCharge(inst: PokemonInstance, progress: number, needed: number): PokemonInstance {
    if (progress < needed) return { ...inst, evo: progress };
    return { ...inst, evo: needed, held: Math.min(EVERSTONE.maxCharge, (inst.held ?? 0) + 1) };
}

/** Pedras de evolução da Gen 1 (Rota Índigo, docs/planos/rota-indigo-revisao.md, decisão 8). */
export const STONES = ['lua', 'agua', 'trovao', 'folha', 'fogo'] as const;
export type Stone = (typeof STONES)[number];
const STONE_ITEM: Readonly<Record<string, Stone>> = {
    'Moon Stone': 'lua',
    'Water Stone': 'agua',
    'Thunder Stone': 'trovao',
    'Leaf Stone': 'folha',
    'Fire Stone': 'fogo',
};
/**
 * Para quem ele evolui com essa pedra (Eevee: a pedra escolhe a forma). null = a pedra não serve nele. Na Rota a pedra
 * é um atalho: evolui na hora, fora da partida; quem evolui por pedra continua evoluindo jogando, como todo mundo.
 */
export const stoneInto = (speciesId: number, stone: Stone): number | null =>
    species(speciesId).evolvesTo.find((e) => e.id <= MAX_ID && e.item && STONE_ITEM[e.item] === stone)?.id ?? null;
/** Quem evolui com a pedra (Trovão: Pikachu e Eevee), por número da Pokédex. */
export const stoneUsers = (stone: Stone): number[] =>
    SPECIES.filter((sp) => stoneInto(sp.id, stone) !== null).map((sp) => sp.id);

/**
 * Nota na vaga depois de evoluir: o que o selo da carta mostra ("vira 85"). Carta = campo: a forma nova
 * continua na mesma vaga, com a mesma edição especial. null se não evolui (ou é o Ditto).
 */
export function evolvedRating(inst: PokemonInstance, role: Position | 'ANY'): { into: number; rating: number } | null {
    if (inst.ability === 'imposter') return null;
    const into = evolutionTarget(inst.speciesId, inst.uid);
    if (into === null) return null;
    return { into, rating: slotRating(evolveInstance(inst, into, role === 'ANY' ? undefined : role), role) };
}

/**
 * Selo de evolução da carta (selo B, Miguel 09/11/2026): numa vaga, a nota naquela vaga; fora dela (clube, coleção,
 * pacote), a nota na posição principal da forma nova, a mesma que a carta evoluída vai mostrar ("vira 84 PIV").
 */
export function evoPreview(
    inst: PokemonInstance,
    position?: Position,
): { into: number; rating: number; pos: Position } | null {
    const evo = evolvedRating(inst, position ?? 'ANY');
    if (!evo) return null;
    return { ...evo, pos: position ?? viewInstance(evolveInstance(inst, evo.into)).naturalPosition };
}

/**
 * Habilidade da carta depois de evoluir: a mesma se a forma nova tiver, ou se ela mexe em atributo (regra C, Miguel
 * 09/11/2026: o Gyarados que era Magikarp continua Swift Swim, senão ficava mais lento); senão a 1ª da forma nova.
 */
export const abilityAfterEvolution = (ability: string, into: number) =>
    ability === 'imposter' || species(into).abilities.includes(ability) || abilityEffect(ability).mods
        ? ability
        : species(into).abilities[0];

/**
 * A instância depois de evoluir: golpes da nova forma (mantendo os ensinados por MT, se a forma nova aprende),
 * habilidade pela `abilityAfterEvolution`, atributos nunca abaixo da forma de antes (`evolvedFrom`). `role`: a vaga em que ele jogava, que a forma nova herda como
 * secundária (auditoria de posições, 17/10/2026).
 */
export function evolveInstance(inst: PokemonInstance, into: number, role?: Position): PokemonInstance {
    const sp = species(into);
    const ability = abilityAfterEvolution(inst.ability, into);
    const { moves, taught, picked } = movesAfterEvolution(inst, sp);
    const out: PokemonInstance = {
        ...inst,
        speciesId: into,
        moves,
        ability,
        evolved: (inst.evolved ?? 0) + 1,
        evolvedFrom: [...(inst.evolvedFrom ?? []), inst.speciesId],
    };
    // a carga da Pedra Eterna solta na evolução: +1 em tudo por partida guardada, pra sempre
    if (inst.held) {
        out.heldBonus = (inst.heldBonus ?? 0) + inst.held;
        delete out.held;
    }
    if (taught.length) out.taught = taught;
    else delete out.taught;
    if (picked.length) out.picked = picked;
    else delete out.picked;
    if (role && !inst.inherited?.includes(role)) out.inherited = [...(inst.inherited ?? []), role];
    return out;
}
