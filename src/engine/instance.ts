import {
    type Attributes,
    computeAttributes,
    eligiblePositions,
    type Position,
    positionFactor,
    positionRating,
} from './attributes';
import { type Species, species } from './data';
import { defaultMoveset } from './moves';
import type { Rng } from './rng';
import { type Special, specialBonus } from './specials';

/**
 * Um Pokémon "de verdade" no time — não só a espécie. No MVP todos jogam no nível 50;
 * na carreira entram XP, nível, golpes aprendidos e evolução.
 */
export interface PokemonInstance {
    uid: string;
    speciesId: number;
    level: number;
    xp: number;
    moves: string[];
    ability: string;
    shiny: boolean;
    nickname: string | null;
    /** Condição física entre partidas (0..1). Na copa do MVP sempre volta a 1. */
    condition: number;
    /** Item segurado (src/engine/items.ts), ou null. */
    item?: string | null;
    /** Edição especial da carta (Ícone, Evento, Destaque): +2 em todos os atributos. */
    special?: Special | null;
    /**
     * Golpes ensinados por MT (src/engine/tm.ts), que também estão em `moves`. Sobrevivem à evolução
     * (se a forma nova aprende). Saves antigos não têm o campo.
     */
    taught?: string[];
    /**
     * Golpes escolhidos pelo jogador (src/engine/choose-moves.ts, atrás de `?lab=golpes-escolher`), que também estão
     * em `moves`; não são do moveset padrão nem de MT. Sobrevivem à evolução. Saves antigos não têm o campo.
     */
    picked?: string[];
    /**
     * Barra de evolução acumulada na copa (pontos de `evoScore`): sobe a cada partida e zera quando ele evolui.
     * Só o seu time acumula; o rival começa do zero a cada jogo. Saves antigos não têm o campo.
     */
    evo?: number;
    /**
     * Posições herdadas na evolução: a vaga em que ele jogava quando evoluiu vira secundária da forma nova (o
     * Poliwhirl que evolui na Ala continua Ala). Saves antigos não têm o campo.
     */
    inherited?: Position[];
    /**
     * Quantas vezes esta carta evoluiu (Charmander → Charizard = 2): cada evolução dá +EVOLUTION_BONUS em todos os
     * atributos, pra valer a pena pegar uma carta pra evoluir em vez de uma pronta. Saves antigos não têm o campo.
     */
    evolved?: number;
    /**
     * Espécies que esta carta foi antes de evoluir (Magikarp no Gyarados que evoluiu): cada atributo vale o máximo
     * entre a forma de agora e as de antes, pra carta nunca ficar pior ao evoluir (regra B, Miguel 09/11/2026,
     * docs/planos/evolucao-sem-perda.md). Carta do pacote e saves antigos não têm o campo.
     */
    evolvedFrom?: number[];
    /** Subidas de Treino do Time Ultimate: +TRAIN_BONUS em tudo cada (o Treino antigo, +2, contava em `evolved`). */
    trained?: number;
    /** Time Ultimate: comprada com Fichas (Escolher carta ou Pick pago). Carta antiga sem o campo conta como de pacote. */
    paid?: boolean;
    /**
     * Carga da Pedra Eterna (src/engine/items.ts `EVERSTONE`): partidas em que a barra passou do limite com a pedra
     * segurando a evolução (até `maxCharge`). Ao evoluir vira `heldBonus`. Saves antigos não têm o campo.
     */
    held?: number;
    /** +1 em tudo por carga da Pedra Eterna solta na evolução (soma em `evolutionBonus`). Saves antigos não têm o campo. */
    heldBonus?: number;
}

/** Pontos em todos os atributos por evolução da carta (18/10/2026). */
export const EVOLUTION_BONUS = 2;
export const TRAIN_BONUS = 1;
export const evolutionBonus = (inst: PokemonInstance) =>
    EVOLUTION_BONUS * (inst.evolved ?? 0) + TRAIN_BONUS * (inst.trained ?? 0) + (inst.heldBonus ?? 0);

export const DEFAULT_LEVEL = 50;
const SHINY_CHANCE = 1 / 64; // bem mais generoso que os jogos — é um fan game, deixa a alegria acontecer

export function createInstance(speciesId: number, rng: Rng, level = DEFAULT_LEVEL): PokemonInstance {
    const sp = species(speciesId);
    return {
        uid: `${speciesId}-${Math.floor(rng.next() * 1e9).toString(36)}`,
        speciesId,
        level,
        xp: 0,
        moves: defaultMoveset(sp),
        // habilidade oculta é mais rara (1 em 5); Ditto sempre vem com Imposter (Transformar)
        ability:
            speciesId === 132
                ? 'imposter'
                : sp.abilities.length > 1 && rng.chance(0.2)
                  ? sp.abilities[sp.abilities.length - 1]
                  : rng.pick(sp.abilities.slice(0, Math.max(1, sp.abilities.length - 1))),
        shiny: rng.chance(SHINY_CHANCE),
        nickname: null,
        condition: 1,
    };
}

export interface InstanceView {
    instance: PokemonInstance;
    species: Species;
    attributes: Attributes;
    naturalPosition: Position;
    /** Posições em que joga bem (a principal primeiro). */
    positions: Position[];
    overall: number;
    displayName: string;
}

export function viewInstance(inst: PokemonInstance): InstanceView {
    const sp = species(inst.speciesId);
    const base = instanceBase(inst);
    const positions = instancePositions(inst, base);
    const attributes = withBonus(base, specialBonus(inst) + evolutionBonus(inst));
    return {
        instance: inst,
        species: sp,
        attributes,
        naturalPosition: positions[0],
        positions,
        overall: positionRating(attributes, positions[0]),
        displayName: inst.nickname ?? sp.name,
    };
}

/** Atributos da carta antes dos bônus: os da espécie, sem perder nada das formas de antes (`evolvedFrom`). */
export function instanceBase(inst: PokemonInstance): Attributes {
    const own = computeAttributes(species(inst.speciesId), inst.level);
    if (!inst.evolvedFrom?.length) return own;
    const out = { ...own };
    for (const id of inst.evolvedFrom) {
        const pre = computeAttributes(species(id), inst.level);
        for (const k of Object.keys(out) as (keyof Attributes)[]) out[k] = Math.max(out[k], pre[k]);
    }
    return out;
}

/** Posições em que joga bem: as da espécie (a principal primeiro) + as herdadas na evolução. */
export function instancePositions(inst: PokemonInstance, base: Attributes): Position[] {
    const list = eligiblePositions(base, inst.speciesId);
    for (const p of inst.inherited ?? []) if (!list.includes(p)) list.push(p);
    return list;
}

/** Nota na vaga, a mesma da carta (`ratingAt` na UI): fora da posição principal entra o fator de posição. */
export function slotRating(inst: PokemonInstance, role: Position | 'ANY'): number {
    const view = viewInstance(inst);
    if (role === 'ANY') return view.overall;
    return Math.round(positionRating(view.attributes, role) * positionFactor(view.positions, role, view.attributes));
}

/** Soma `bonus` pontos em todos os atributos (edição especial), sem passar de 99. */
export function withBonus(a: Attributes, bonus: number): Attributes {
    if (!bonus) return a;
    const out = { ...a };
    for (const k of Object.keys(out) as (keyof Attributes)[]) out[k] = Math.min(99, out[k] + bonus);
    return out;
}
