import { POSITIONS, type Position } from './attributes';
import { MOVES, SPECIES, SPECIES_BY_ID } from './data';
import { abilityAfterEvolution, EVO_THRESHOLD } from './evolution';
import { FORMATIONS, type FormationId } from './formations';
import { DEFAULT_LEVEL, type PokemonInstance } from './instance';
import { ITEMS } from './items';
import { defaultMoveset } from './moves';
import { CORNER_PLANS } from './runners/live-runner';
import { DESTAQUE_MAX_LEVEL, ESPECIAL_EVENT, EVENT_TYPES, NATAL_EVENT, type Special } from './specials';
import type { CornerPlan, Tactic, TeamSetup } from './state';

/**
 * Time do duelo (modo "Time pronto") como receita: só o que o jogador escolheu ou ganhou na copa. Atributos, nota e
 * tudo mais saem do motor de novo, nunca do save de quem manda (que qualquer um edita no DevTools). Este arquivo não
 * usa DOM: o mesmo código pode rodar na Edge Function do ranqueado (docs/planos/multiplayer-revisao.md, §3.4).
 */
export interface DuelMonRecipe {
    speciesId: number;
    moves: string[];
    ability: string;
    shiny: boolean;
    item?: string | null;
    special?: Special | null;
    taught?: string[];
    /** Golpes escolhidos fora do padrão (`PokemonInstance.picked`): sem isso o golpe sumia quando a carta evoluía. */
    picked?: string[];
    evo?: number;
    inherited?: Position[];
    /** Quantas vezes a carta evoluiu (+2 em tudo por evolução): sem isso o Charizard da copa jogava com 4 a menos. */
    evolved?: number;
    /** Espécies de antes da evolução (`PokemonInstance.evolvedFrom`): a carta não perde atributo nem a habilidade. */
    evolvedFrom?: number[];
    /** Subidas de Treino do Time Ultimate (+1 em tudo cada). */
    trained?: number;
    nickname?: string | null;
    /**
     * Uid da carta (achado M-04): a forma do Eevee sai do hash do uid (`evolutionTarget`). Sem ele o time montado pela
     * receita usava a vaga, e o Eevee virava outra Eeveelution no Duelo e na Liga. Uid estranho = ignorado (vaga).
     */
    uid?: string;
}

export interface DuelTeamRecipe {
    name: string;
    color: number;
    formation: FormationId;
    tactic: Tactic;
    /** 5 titulares na ordem das vagas da formação. */
    lineup: DuelMonRecipe[];
    bench: DuelMonRecipe[];
    /** Índice do capitão em [...lineup, ...bench] (-1 = sem capitão). */
    captain: number;
    /** Instrução de escanteio (padrão: Variar) e o cobrador, índice em [...lineup, ...bench] (-1 = automático). */
    corner?: CornerPlan;
    cornerTaker?: number;
}

/**
 * Limite de cartas especiais no Time pronto, regra da sala escolhida por quem cria: nenhuma, até 3 ou livre (null).
 * Conta como especial toda carta com edição: Shiny, Destaque, Ícone ou Evento.
 */
export type SpecialLimit = 0 | 3 | null;
export const SPECIAL_LIMITS: SpecialLimit[] = [0, 3, null];
export const DEFAULT_SPECIAL_LIMIT: SpecialLimit = 3;

/** Quantas cartas especiais (Shiny, Destaque, Ícone, Evento) o time tem. */
export const countSpecials = (r: Pick<DuelTeamRecipe, 'lineup' | 'bench'>): number =>
    [...r.lineup, ...r.bench].filter((m) => !!m?.special || !!m?.shiny).length;

const TACTICS: Tactic[] = ['balanced', 'offensive', 'defensive', 'counter'];
/**
 * Barra de evolução guardada entre partidas: abaixo do limiar (com a barra cheia ele já teria evoluído). A copa pode
 * guardar um pouco acima quando o limiar passa no fim da partida, sem bola parada: a receita leva no máximo isto.
 */
export const MAX_EVO = EVO_THRESHOLD - 0.1;

export const monRecipe = (p: PokemonInstance): DuelMonRecipe => ({
    speciesId: p.speciesId,
    moves: [...p.moves],
    ability: p.ability,
    shiny: !!p.shiny,
    item: p.item ?? null,
    special: p.special ?? null,
    // só os que a carta ainda tem (save de antes do filtro do tm.ts não fica recusado no Duelo e na Liga)
    taught: p.taught?.some((m) => p.moves.includes(m)) ? p.taught.filter((m) => p.moves.includes(m)) : undefined,
    picked: p.picked?.some((m) => p.moves.includes(m)) ? p.picked.filter((m) => p.moves.includes(m)) : undefined,
    evo: p.evo === undefined ? undefined : Math.min(p.evo, MAX_EVO),
    inherited: p.inherited ? [...p.inherited] : undefined,
    evolved: p.evolved || undefined,
    evolvedFrom: p.evolvedFrom?.length ? [...p.evolvedFrom] : undefined,
    trained: p.trained || undefined,
    nickname: p.nickname ?? null,
    uid: p.uid.replace(/~[hg]$/, ''),
});

/** Receita de um time do save (o que vai pela rede). */
export function teamRecipe(t: TeamSetup): DuelTeamRecipe {
    const all = [...t.lineup, ...t.bench];
    return {
        name: t.name,
        color: t.color,
        formation: t.formation ?? '1-2-1',
        tactic: t.tactic,
        lineup: t.lineup.map(monRecipe),
        bench: t.bench.map(monRecipe),
        captain: all.findIndex((p) => p.uid === t.captainUid),
        corner: t.corner ?? 'mixed',
        cornerTaker: t.cornerTakerUid ? all.findIndex((p) => p.uid === t.cornerTakerUid) : -1,
    };
}

const isStr = (v: unknown, max = 40): v is string => typeof v === 'string' && v.length <= max;

/** Primeira forma da linha evolutiva (Dragonite → Dratini). */
const rootOf = (id: number) => {
    let r = id;
    for (let p = SPECIES_BY_ID.get(r)?.prevo; p; p = SPECIES_BY_ID.get(r)?.prevo) r = p;
    return r;
};
let familySizes: Map<number, number> | null = null;
/** Quantas espécies da Gen 1 a linha tem (Dratini: 3, Eevee: 4): o draft não repete espécie, então é o teto de cópias. */
const familySize = (id: number) => {
    if (!familySizes) {
        familySizes = new Map();
        for (const sp of SPECIES)
            if (sp.id <= 151) familySizes.set(rootOf(sp.id), (familySizes.get(rootOf(sp.id)) ?? 0) + 1);
    }
    return familySizes.get(rootOf(id)) ?? 1;
};
/** Ainda evolui (barra de evolução que vale alguma coisa). */
const canEvolve = (m: DuelMonRecipe) =>
    m.ability !== 'imposter' && !!SPECIES_BY_ID.get(m.speciesId)?.evolvesTo.some((e) => e.id <= 151);
/**
 * Item repetido (achado M-02): a copa não dá item que o time já tem (filtro `owned` em rewards.ts/shop.ts); só o saque
 * da Equipe Rocket na Rota pode repetir um. Mais que isso é save editado (7 Eviolite).
 */
export const MAX_SAME_ITEM = 2;
/**
 * Soma das barras de evolução de quem ainda evolui (achado M-02: 13,9 em todas = 7 evoluções no 1º lance). A copa
 * dá ~1,2 evolução por copa (evolution.ts) e a barra de quem evolui zera: três barras cheias já é muito.
 */
export const MAX_EVO_SUM = 3 * EVO_THRESHOLD;

/**
 * Problemas de uma carta (receita) que veio de fora: vazio = é uma carta que uma copa poderia dar. `extraEvolved`:
 * evoluções a mais que o modo deixa além das da linha (o Treino do Time Ultimate, que evolui sem mudar a espécie).
 */
export function monProblems(m: DuelMonRecipe, where: string, extraEvolved = 0): string[] {
    const out: string[] = [];
    const bad = (what: string) => out.push(`${where}: ${what}`);
    if (!m || typeof m !== 'object') return [`${where}: vazio`];
    const sp = SPECIES_BY_ID.get(m.speciesId);
    if (!sp || m.speciesId > 151) return [`${where}: espécie ${m.speciesId} não existe`];
    if (typeof m.shiny !== 'boolean') bad('shiny');
    // evoluiu de quem? só formas de antes da linha dela (Magikarp no Gyarados), no máximo uma por evolução
    const ancestors: number[] = [];
    for (let id = sp.prevo; id; id = SPECIES_BY_ID.get(id)?.prevo ?? null) ancestors.push(id);
    const from = m.evolvedFrom ?? [];
    const fromOk =
        Array.isArray(from) &&
        from.length <= (Number.isInteger(m.evolved) ? (m.evolved as number) : 0) &&
        new Set(from).size === from.length &&
        from.every((id) => ancestors.includes(id));
    if (!fromOk) bad('evoluiu de');
    // a habilidade é da espécie, ou de uma forma de antes que a evolução deixa ficar (regra C)
    const fromAbility =
        fromOk &&
        from.some(
            (id) =>
                abilityAfterEvolution(m.ability, m.speciesId) === m.ability &&
                SPECIES_BY_ID.get(id)?.abilities.includes(m.ability),
        );
    if (!(m.speciesId === 132 ? m.ability === 'imposter' : sp.abilities.includes(m.ability) || fromAbility))
        bad(`habilidade ${m.ability}`);
    const taught = m.taught ?? [];
    // o golpe ensinado fica entre os golpes da carta (o esquecido sai de `taught`, tm.ts) e a assinatura nunca sai:
    // no máximo 3 (achado M-02: `taught` sem limite dava +1 uso e x1,3 em tudo)
    if (
        !Array.isArray(taught) ||
        taught.length > 3 ||
        new Set(taught).size !== taught.length ||
        !taught.every((x) => isStr(x) && MOVES[x] && sp.learnset.includes(x) && m.moves?.includes?.(x))
    )
        bad('MT');
    const picked = m.picked ?? [];
    if (
        !Array.isArray(picked) ||
        new Set(picked).size !== picked.length ||
        !picked.every((x) => isStr(x) && m.moves?.includes?.(x) && !taught.includes(x))
    )
        bad('golpe escolhido');
    // qualquer golpe do learnset (o `taught` já aceitava todos): carta salva com o moveset padrão de uma versão
    // anterior (Gengar com Confuse Ray de antes da regra do tipo) continua valendo
    const allowed = new Set([...sp.learnset, ...defaultMoveset(sp), ...taught]);
    if (
        !Array.isArray(m.moves) ||
        m.moves.length < 1 ||
        m.moves.length > 4 ||
        new Set(m.moves).size !== m.moves.length ||
        !m.moves.every((x) => isStr(x) && allowed.has(x))
    )
        bad('golpes');
    if (m.item != null && !(isStr(m.item) && ITEMS[m.item])) bad(`item ${m.item}`);
    const s = m.special;
    if (s != null) {
        const ok =
            typeof s === 'object' &&
            ((s.kind === 'icone' &&
                (s.title === undefined || isStr(s.title, 60)) &&
                (s.level === undefined ||
                    (Number.isInteger(s.level) && s.level >= 0 && s.level <= DESTAQUE_MAX_LEVEL))) ||
                (s.kind === 'evento' &&
                    ((isStr(s.type) &&
                        EVENT_TYPES.includes(s.type) &&
                        (s.event === undefined || s.event === NATAL_EVENT)) ||
                        (s.type === undefined && s.event === ESPECIAL_EVENT)) &&
                    (s.level === undefined ||
                        (Number.isInteger(s.level) && s.level >= 0 && s.level <= DESTAQUE_MAX_LEVEL))) ||
                (s.kind === 'destaque' &&
                    (s.level === undefined ||
                        (Number.isInteger(s.level) && s.level >= 1 && s.level <= DESTAQUE_MAX_LEVEL))));
        if (!ok) bad('edição');
    }
    if (m.evo !== undefined && !(typeof m.evo === 'number' && m.evo >= 0 && m.evo <= MAX_EVO)) bad('evolução');
    if (
        m.inherited !== undefined &&
        !(Array.isArray(m.inherited) && m.inherited.length <= 3 && m.inherited.every((x) => POSITIONS.includes(x)))
    )
        bad('posição herdada');
    // evoluiu no máximo quantas vezes a linha dela deixa (Charizard: 2, Charmander: 0), mais o Treino do UT
    const depth = ancestors.length + extraEvolved;
    if (m.evolved !== undefined && !(Number.isInteger(m.evolved) && m.evolved >= 0 && m.evolved <= depth))
        bad('evoluções');
    if (m.trained !== undefined && !(Number.isInteger(m.trained) && m.trained >= 0 && m.trained <= extraEvolved))
        bad('treino');
    if (m.nickname != null && !isStr(m.nickname, 20)) bad('apelido');
    return out;
}

/**
 * Confere se o time é "qualquer time que uma copa poderia dar": 5 titulares e até 2 reservas, espécies da Gen 1 sem
 * repetir, nível padrão, habilidade da espécie, golpes do moveset dela ou de MT que ela aprende, item que existe e
 * edições possíveis, dentro do limite de cartas especiais da sala. Devolve a lista de problemas (vazia = válido).
 */
export function validarTimeDuelo(r: unknown, specialLimit: SpecialLimit = null, extraEvolved = 0): string[] {
    const t = r as DuelTeamRecipe;
    if (!t || typeof t !== 'object') return ['time vazio'];
    const out: string[] = [];
    if (!isStr(t.name, 30)) out.push('nome');
    if (!Number.isInteger(t.color) || t.color < 0 || t.color > 0xffffff) out.push('cor');
    if (!FORMATIONS[t.formation]) out.push('formação');
    if (!TACTICS.includes(t.tactic)) out.push('tática');
    if (!Array.isArray(t.lineup) || t.lineup.length !== 5) return [...out, 'titulares'];
    if (!Array.isArray(t.bench) || t.bench.length > 2) return [...out, 'banco'];
    const all = [...t.lineup, ...t.bench];
    all.forEach((m, i) => {
        out.push(...monProblems(m, `#${i + 1}`, extraEvolved));
    });
    // o draft não repete espécie, mas a evolução repete (Charmander que vira o Charmeleon que já estava no time):
    // a cópia a mais tem que ter evoluído
    const fresh = all.filter((m) => !m?.evolved).map((m) => m?.speciesId);
    if (new Set(fresh).size !== fresh.length) out.push('espécie repetida');
    // e cada cópia veio de uma espécie diferente do draft: no máximo tantas cartas quantas espécies a linha tem (7
    // Dragonite não; uma carta de rival ou do Mercado pode repetir a forma de antes, então não dá pra exigir mais)
    const valid = all.filter((m) => m && typeof m === 'object' && SPECIES_BY_ID.has(m.speciesId));
    const families = new Map<number, number>();
    for (const m of valid) families.set(rootOf(m.speciesId), (families.get(rootOf(m.speciesId)) ?? 0) + 1);
    if ([...families].some(([root, n]) => n > familySize(root))) out.push('cópias da mesma linha');
    const items = new Map<string, number>();
    for (const m of valid) if (m.item) items.set(m.item, (items.get(m.item) ?? 0) + 1);
    if ([...items.values()].some((n) => n > MAX_SAME_ITEM)) out.push('item repetido');
    const evoSum = valid.filter(canEvolve).reduce((n, m) => n + (typeof m.evo === 'number' ? m.evo : 0), 0);
    if (evoSum > MAX_EVO_SUM) out.push('barras de evolução');
    // o capitão pode estar no banco (a copa deixa: ele entra depois)
    if (!Number.isInteger(t.captain) || t.captain < -1 || t.captain >= all.length) out.push('capitão');
    if (t.corner !== undefined && !CORNER_PLANS.includes(t.corner)) out.push('escanteio');
    // o cobrador tem que ser alguém do time (ou o automático do motor)
    if (
        t.cornerTaker !== undefined &&
        !(Number.isInteger(t.cornerTaker) && t.cornerTaker >= -1 && t.cornerTaker < all.length)
    )
        out.push('cobrador do escanteio');
    const specials = countSpecials(t);
    if (specialLimit !== null && specials > specialLimit)
        out.push(`cartas especiais: ${specials} (a sala deixa ${specialLimit})`);
    return out;
}

/** Carta de verdade a partir da receita (nível e condição padrão). */
export function monFromRecipe(m: DuelMonRecipe, uid: string): PokemonInstance {
    const p: PokemonInstance = {
        uid,
        speciesId: m.speciesId,
        level: DEFAULT_LEVEL,
        xp: 0,
        moves: [...m.moves],
        ability: m.ability,
        shiny: m.shiny,
        nickname: m.nickname ?? null,
        condition: 1,
        item: m.item ?? null,
        special: m.special ?? null,
    };
    if (m.taught?.length) p.taught = [...m.taught];
    if (m.picked?.length) p.picked = [...m.picked];
    if (m.evo !== undefined) p.evo = m.evo;
    if (m.inherited?.length) p.inherited = [...m.inherited];
    if (m.evolved) p.evolved = m.evolved;
    if (m.evolvedFrom?.length) p.evolvedFrom = [...m.evolvedFrom];
    if (m.trained) p.trained = m.trained;
    return p;
}

/** Uid que a receita pode levar (o das cartas do jogo: letras, números, `-`, `_`, `.` e `:`). */
const RECIPE_UID = /^[\w.:-]{1,80}$/;

/**
 * Time de verdade a partir da receita (o uid da carta, ou a vaga se não tiver, com o lado no fim; nível e condição
 * padrão). Use `~h`/`~g` como lado: a evolução ignora esse fim (`evolutionTarget`), então o Eevee vira o mesmo que a
 * carta mostra.
 */
export function teamFromRecipe(r: DuelTeamRecipe, suffix: string): TeamSetup {
    const seen = new Set<string>();
    const all = [...r.lineup, ...r.bench].map((m, i) => {
        const own = typeof m.uid === 'string' && RECIPE_UID.test(m.uid) && !seen.has(m.uid) ? m.uid : null;
        if (own) seen.add(own);
        return monFromRecipe(m, `${own ?? `${m.speciesId}-${i}`}${suffix}`);
    });
    return {
        name: r.name,
        lineup: all.slice(0, 5),
        bench: all.slice(5),
        tactic: r.tactic,
        color: r.color,
        formation: r.formation,
        captainUid: all[r.captain]?.uid ?? null,
        manualSubs: true,
        corner: r.corner ?? 'mixed',
        cornerTakerUid: r.cornerTaker !== undefined && r.cornerTaker >= 0 ? (all[r.cornerTaker]?.uid ?? null) : null,
    };
}
