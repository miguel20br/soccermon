import { abilityEffect } from './abilities';
import { type Attributes, type AttrKey, type Position, positionFactor } from './attributes';
import { ABILITIES, MOVES, species } from './data';
import { evolutionTarget } from './evolution';
import { evolutionBonus, instanceBase, instancePositions, type PokemonInstance } from './instance';
import { EVERSTONE, EVIOLITE, ITEMS } from './items';
import { computeLinks, linkFactor } from './links';
import { moveProfile } from './moves';
import { specialBonus } from './specials';
import { sponsorBonuses } from './sponsors';
import { computeSynergies, synergyFactor } from './synergy';

/**
 * De onde vêm os bônus e penalidades de um Pokémon. É a MESMA regra que o motor usa para montar o jogador
 * (createPlayer em match.ts), então a carta e o painel nunca mostram um número diferente do que vale em campo.
 *
 * - intrínsecos (vão com a carta): edição especial (+2 em tudo), habilidade, item, tipo Fada
 * - do time (dependem da escalação): capitão, sinergia de tipo, sinergia de história, posição em que joga
 * - da copa: Patrocínios de campo (src/engine/sponsors.ts)
 */
export type ModSource =
    | 'edicao'
    | 'evolucao'
    | 'habilidade'
    | 'item'
    | 'tipo'
    | 'capitao'
    | 'sinergia'
    | 'historia'
    | 'posicao'
    | 'patrocinio'
    | 'torcida';

export interface AttrModifier {
    source: ModSource;
    label: string;
    /** Para traduzir o rótulo: id da habilidade, do item, ou 'self' | 'same' | 'aura' no capitão. */
    ref?: string;
    /** Atributos afetados ('all' = todos; 'role' = os que importam para a posição). */
    attrs: AttrKey[] | 'all' | 'role';
    /** Multiplicador (1.05 = +5%). Ausente quando é soma (edição). */
    factor?: number;
    /** Pontos somados (edição especial). */
    add?: number;
}

export interface MoveModifier {
    moveId: string;
    label: string;
    /** Para traduzir o rótulo: id do item ou da habilidade que mexe no golpe. */
    ref?: string;
    /** Multiplicador da força do golpe; 0 = travado. */
    factor: number;
}

export interface TeamContext {
    lineup?: readonly PokemonInstance[];
    /** Resto do elenco (reservas e quem já saiu): só conta pro monotipo. */
    rest?: readonly PokemonInstance[];
    captain?: PokemonInstance | null;
    role?: Position | null;
    /** Patrocínios da copa (ids). Os de campo somam pontos; sem eles a partida é a de sempre. */
    sponsors?: readonly string[];
    /** O time perde no placar agora (Charanga de Pewter). Fora da partida é sempre falso. */
    losing?: boolean;
    /** `TeamSetup.crowd`. */
    crowd?: number;
}

const ALL: AttrKey[] = [
    'pace',
    'dribble',
    'shooting',
    'passing',
    'tackling',
    'strength',
    'positioning',
    'stamina',
    'goalkeeping',
];

/** Nome do atributo na linha do bônus (uma habilidade pode mexer em mais de um: "Sturdy: Força +6%"). */
const ATTR_NAME: Record<AttrKey, string> = {
    pace: 'Velocidade',
    dribble: 'Drible',
    shooting: 'Chute',
    passing: 'Passe',
    tackling: 'Desarme',
    strength: 'Força',
    positioning: 'Leitura',
    stamina: 'Fôlego',
    goalkeeping: 'Goleiro',
};

/** Aura do capitão: +3% para o time, +6% para quem divide tipo com ele. */
export function captainFactor(captain: PokemonInstance | null, types: readonly string[]): number {
    if (!captain) return 1;
    const capTypes = species(captain.speciesId).types;
    return types.some((t) => capTypes.includes(t)) ? 1.06 : 1.03;
}

const pct = (f: number) => `${f >= 1 ? '+' : '−'}${Math.round(Math.abs(f - 1) * 100)}%`;

export function attributeModifiers(inst: PokemonInstance, ctx: TeamContext = {}): AttrModifier[] {
    const sp = species(inst.speciesId);
    const mods: AttrModifier[] = [];
    const bonus = specialBonus(inst);
    if (bonus) mods.push({ source: 'edicao', label: `Edição especial: +${bonus} em tudo`, attrs: 'all', add: bonus });
    const evo = evolutionBonus(inst);
    if (evo) mods.push({ source: 'evolucao', label: `Evoluiu: +${evo} em tudo`, attrs: 'all', add: evo });

    const ability = abilityEffect(inst.ability);
    for (const [k, f] of Object.entries(ability.mods ?? {}) as [AttrKey, number][]) {
        const name = ABILITIES[inst.ability]?.name ?? inst.ability;
        mods.push({
            source: 'habilidade',
            label: `${name}: ${ATTR_NAME[k]} ${pct(f)}`,
            ref: inst.ability,
            attrs: [k],
            factor: f,
        });
    }
    if (inst.item === 'choiceband') {
        mods.push({
            source: 'item',
            label: 'Choice Band: chute +15% (só o 1º golpe)',
            ref: 'choiceband',
            attrs: ['shooting'],
            factor: 1.15,
        });
    }
    if (inst.item === 'eviolite' && evolutionTarget(inst.speciesId, inst.uid) !== null)
        mods.push({
            source: 'item',
            label: `Eviolite: ${pct(EVIOLITE.factor)} em tudo`,
            ref: 'eviolite',
            attrs: 'all',
            factor: EVIOLITE.factor,
        });
    if (inst.item === 'everstone' && evolutionTarget(inst.speciesId, inst.uid) !== null)
        mods.push({
            source: 'item',
            label: `Pedra Eterna: ${pct(EVERSTONE.factor)} em tudo`,
            ref: 'everstone',
            attrs: 'all',
            factor: EVERSTONE.factor,
        });
    // Encanto das fadas: os poucos Fada da Gen 1 são fracos de base
    if (sp.types.includes('Fairy'))
        mods.push({ source: 'tipo', label: 'Encanto (Fada): +8%', attrs: 'all', factor: 1.08 });

    // do time: valem para quem está (ou entra) em campo com essa escalação
    const lineup = ctx.lineup ?? [];
    if (ctx.captain !== undefined) {
        if (ctx.captain?.uid === inst.uid) {
            mods.push({ source: 'capitao', label: 'Capitão: +3%', ref: 'self', attrs: 'all', factor: 1.03 });
        } else if (ctx.captain) {
            const f = captainFactor(ctx.captain, sp.types);
            const why = f > 1.03 ? 'Mesmo tipo do capitão' : 'Aura do capitão';
            mods.push({
                source: 'capitao',
                label: `${why}: ${pct(f)}`,
                ref: f > 1.03 ? 'same' : 'aura',
                attrs: 'all',
                factor: f,
            });
        }
    }
    for (const b of sponsorBonuses(inst, ctx.sponsors, ctx.captain, ctx.role, ctx.losing)) {
        const what = b.attrs === 'all' ? 'em tudo' : ATTR_NAME[b.attrs[0]].toLowerCase();
        mods.push({
            source: 'patrocinio',
            label: `Patrocínio: +${b.add} ${what}`,
            ref: b.id,
            attrs: b.attrs,
            add: b.add,
        });
    }
    if (lineup.length) {
        const all = computeSynergies(lineup, ctx.rest);
        const syn = synergyFactor(all, sp.types);
        const mono = all.find((s) => s.mono && s.bonus === syn && sp.types.includes(s.type));
        if (syn > 1)
            mods.push({
                source: 'sinergia',
                label: `${mono ? 'Monotipo' : 'Sinergia de tipo'}: ${pct(syn)}`,
                ref: mono ? 'mono' : undefined,
                attrs: 'all',
                factor: syn,
            });
        // tipo × história somam sem teto (Miguel, 04/11/2026: o teto de +15% saiu)
        const links = computeLinks(lineup);
        const link = linkFactor(links, inst.uid);
        // a secreta mostra o número, nunca o nome (docs/planos/sinergias-secretas-fase2.md)
        const secret = links.some((l) => l.def.secret && l.bonus === link && l.members.includes(inst.uid));
        if (link > 1)
            mods.push({
                source: 'historia',
                label: `Sinergia ${secret ? 'secreta' : 'de história'}: ${pct(link)}`,
                ref: secret ? 'secret' : undefined,
                attrs: 'all',
                factor: link,
            });
    }
    if (ctx.crowd)
        mods.push({ source: 'torcida', label: `Torcida a favor: ${pct(ctx.crowd)}`, attrs: 'all', factor: ctx.crowd });
    if (ctx.role) {
        const base = instanceBase(inst);
        const f = positionFactor(instancePositions(inst, base), ctx.role, base);
        if (f !== 1) mods.push({ source: 'posicao', label: `Fora da posição: ${pct(f)}`, attrs: 'role', factor: f });
    }
    return mods;
}

const applies = (m: AttrModifier, k: AttrKey, role: Position | null | undefined) =>
    m.attrs === 'all' ||
    (m.attrs === 'role' ? (role === 'GK' ? k === 'goalkeeping' : k !== 'goalkeeping') : m.attrs.includes(k));

/** Atributos com todos os modificadores aplicados (o que vale em campo, antes de fadiga/tática/buffs). */
export function applyModifiers(base: Attributes, mods: readonly AttrModifier[], role?: Position | null): Attributes {
    const out = { ...base };
    for (const k of ALL) {
        let v = base[k];
        for (const m of mods) if (m.add && applies(m, k, role)) v = Math.min(99, v + m.add);
        for (const m of mods) if (m.factor && applies(m, k, role)) v *= m.factor;
        out[k] = v;
    }
    return out;
}

/**
 * Atributos da carta (Miguel, 09/11/2026: o número é o que vale em campo e o ▲ diz quanto disso é bônus).
 * `field` = carta + edição, evolução, habilidade, item e Fada; `bonus` = `field` − carta sem nada, já arredondados.
 * Com `ctx`, entra também o do time (capitão, sinergias, Patrocínios, vaga).
 */
/** Teto do número de atributo na carta (o motor pode passar disso com habilidade). */
export const CARD_MAX = 99;

export function cardAttributes(inst: PokemonInstance, ctx: TeamContext = {}) {
    const base = instanceBase(inst);
    const raw = applyModifiers(base, attributeModifiers(inst, ctx), ctx.role);
    const field = {} as Attributes;
    const bonus = {} as Attributes;
    for (const k of ALL) {
        // a carta para em 99 (Miguel, 09/11); em campo vale o número inteiro (Rapidash Run Away: 101) e o ▲ é o bônus todo
        field[k] = Math.min(CARD_MAX, Math.round(raw[k]));
        bonus[k] = Math.round(raw[k]) - Math.round(base[k]);
    }
    return { field, bonus };
}

/**
 * Golpe treinado (ensinado por MT, `inst.taught`; Miguel, 22/10/2026): +1 uso por partida, força x1,3 e a IA escolhe
 * ele primeiro entre os golpes que servem na hora. Antes a MT saía 0,38 vez por partida e ensinar não mudava nada.
 */
export const TAUGHT_MOVE = { power: 1.3, uses: 1 } as const;

export const isTaught = (inst: PokemonInstance, moveId: string) => inst.taught?.includes(moveId) ?? false;

/** Usos do golpe por partida (sem a trava da Choice Band, que o motor aplica por vaga). */
export const moveUses = (inst: PokemonInstance, moveId: string) =>
    moveProfile(moveId).uses + (isTaught(inst, moveId) ? TAUGHT_MOVE.uses : 0);

/** Golpes fortalecidos ou travados (item de tipo, Technician, golpe treinado, Choice Band). */
export function moveModifiers(inst: PokemonInstance): MoveModifier[] {
    const out: MoveModifier[] = [];
    const ability = abilityEffect(inst.ability);
    const item = inst.item ? ITEMS[inst.item] : null;
    inst.moves.forEach((m, i) => {
        const data = MOVES[m];
        if (!data) return;
        if (item?.type && item.type === data.type)
            out.push({ moveId: m, label: `${item.name}: +20%`, ref: item.id, factor: 1.2 });
        if (ability.weakMoveBoost && data.power > 0 && data.power <= 60 && moveProfile(m).kind !== 'flavor') {
            out.push({
                moveId: m,
                label: `${ABILITIES[inst.ability]?.name ?? 'Habilidade'}: +50%`,
                ref: inst.ability,
                factor: ability.weakMoveBoost,
            });
        }
        if (isTaught(inst, m))
            out.push({ moveId: m, label: 'Golpe treinado (MT): +30%', ref: 'mt', factor: TAUGHT_MOVE.power });
        if (inst.item === 'choiceband' && i > 0)
            out.push({ moveId: m, label: 'Choice Band: travado', ref: 'choiceband', factor: 0 });
    });
    return out;
}
