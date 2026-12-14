import { computeAttributes, eligiblePositions } from '../../engine/attributes';
import { ENGINE_VERSION } from '../../engine/config';
import { CLUBS, CROWD, clubLeader, cupRival } from '../../engine/cup';
import { SPECIES, species } from '../../engine/data';
import { aiDraftTeam, bestLineup, rootOf } from '../../engine/draft';
import { DEFAULT_FORMATION, FORMATIONS, type FormationId } from '../../engine/formations';
import { createInstance, DEFAULT_LEVEL, type PokemonInstance, slotRating, viewInstance } from '../../engine/instance';
import { mvpScore } from '../../engine/mvp';
import { Rng } from '../../engine/rng';
import type { MatchResult } from '../../engine/runners/batch-runner';
import { editionOf, ICONS, NATAL_EVENT } from '../../engine/specials';
import type { CornerPlan, MatchOrder, Tactic, TeamSetup } from '../../engine/state';
import { type Metal, metalOf } from '../../ui/rarity';
import { lineupAverage } from '../../ui/rating';
import { dailyDay } from '../daily';
import type { RunState } from '../game-store';
import { newSbc, sbcOf, sbcPlaced, type UtSbc } from './challenges';
import { chemistry } from './chemistry';
import { draftFinish, draftOf, newDraft, type UtDraft } from './draft';
import { countEvos, evoCost, evoPaths, evoReady, evoStep, evoSteps, evosOf, newEvo, type UtEvo } from './evolutions';
import {
    countObjectives,
    eventAt,
    newObjectives,
    type ObjectiveState,
    objectiveById,
    objectivesAt,
    objectivesNow,
    objectivesOf,
} from './objectives';
import {
    BIG_FLOOR_N,
    BIG_PACK_SIZE,
    CUP_BRIDGE_DAY_MAX,
    EVENTS,
    EVO_ACTIVE_MAX,
    FICHAS,
    FICHAS_OVER_CAP,
    FICHAS_PACK_PRICE,
    FIRST_PICK,
    FIRST_STEPS,
    type FirstStepId,
    FLOOR_METAL,
    GYM_FICHAS_MULT,
    GYM_LEVEL,
    GYMS,
    gymPick,
    ICON_ODDS,
    LEVEL_GAP,
    LEVELS,
    type Level,
    MATCH_FICHAS_DAY_MAX,
    METAL_ODDS,
    NOT_BUYABLE,
    type Objective,
    OPEN_FICHAS,
    type Outcome,
    PACK_INTERVAL_MS,
    PACK_MAX,
    PACK_SIZE,
    PACK_START,
    PASS_CARD,
    PASS_MARKS,
    PENDING_MAX,
    PICK_BUY_N,
    PICK_FICHAS,
    PICK_PRICE,
    type PickSpec,
    POINTS_TO_FICHAS,
    PRICE_STEP,
    passReward,
    REPEAT_FICHAS,
    RESET_PACKS,
    RIVAL_TOLERANCE,
    SHINY_ODDS,
    STARTERS,
    TEAM_SIZE,
    UT_EPOCH,
    UT_NO_SPECIES,
    type UtEvent,
} from './rules';
import { gymOk, newPass, type PassState, passGain, passMarksOf, passPrizeUid, seasonN } from './season';

/**
 * Time Ultimate (docs/planos/ultimate-team.md, 0.9.31): a fatia do save e as regras puras (pacote, relógio de 12 h,
 * Fichas, rival). O store só chama estas funções; os números ficam em `rules.ts`. A partida é a do motor, sem mudar
 * nada (`ENGINE_VERSION` igual).
 */

export interface UltimateTeam {
    formation: FormationId;
    /** uids da coleção: os 5 primeiros são os titulares (na ordem das vagas), os 2 seguintes o banco. */
    order: string[];
    tactic: Tactic;
    captainUid: string | null;
    corner: CornerPlan;
    cornerTakerUid: string | null;
}

/** Partida em andamento: os dois times prontos, pra recarregar e voltar na mesma partida (mesma seed e ordens). */
export interface UltimateLive {
    n: number;
    level: Level;
    home: TeamSetup;
    rival: TeamSetup;
    orders: MatchOrder[];
    tick: number;
    /** `ENGINE_VERSION` de quando começou: motor novo no meio, a partida recomeça do 0 a 0. */
    engine: number;
    /** Desafio de líder (GYMS): o id dele. */
    gym?: string;
    /** Partida do Draft (`draft.ts`): o apito final vai pra campanha, não pras Batalhas. */
    draft?: boolean;
}

/** A última partida, pro painel do prêmio (some no "Continuar"). */
export interface UltimateLast {
    score: [number, number];
    shootout: [number, number] | null;
    outcome: Outcome;
    level: Level;
    fichas: number;
    rival: string;
    seen: boolean;
    /** Objetivos que completaram nesta partida (o prêmio de cada um está em OBJECTIVES). */
    objectives?: string[];
    /** Desafio de líder; `badge` = a 1ª vitória contra ele nesta temporada (insígnia + Pacote Grande). */
    gym?: string;
    badge?: boolean;
    /** Pontos do passe que a partida deu e os marcos que ela alcançou. */
    pass?: number;
    marks?: number[];
    /** Enfeite do evento ganho nesta partida (todos os objetivos do evento). */
    ornament?: string;
    /** Primeiros passos cumpridos nesta partida (a 1ª partida, a 1ª vitória). */
    firsts?: FirstStepId[];
    /** O craque do seu time na partida (o sprite grande do prêmio). Save de antes da 0.9.53 não tem. */
    star?: { speciesId: number; shiny: boolean; name: string };
    /** A cor do rival (a faixa dele no placar do prêmio). */
    rivalColor?: number;
}

/** O que fica de uma temporada que acabou (no Perfil, nunca zera). */
export interface UtSeasonRecord {
    season: number;
    played: number;
    wins: number;
    /** Marcos do passe alcançados; todos = o título de campeão da temporada. */
    marks: number;
    champion: boolean;
    /** A carta que mais jogou: a Lenda da temporada (só enfeite). */
    legend: PokemonInstance | null;
}
export interface UtLegacy {
    seasons: UtSeasonRecord[];
    /** Enfeites dos eventos completos (id do evento). */
    ornaments: string[];
}

/**
 * Pendente (os "Itens não atribuídos" do FC; ut-menus-e-pendentes.md, opção B): a repetida do pacote (o Clube guarda
 * uma de cada) ou um prêmio de objetivo, passe ou líder que espera o Resgatar.
 */
export type UtPending =
    | { kind: 'card'; card: PokemonInstance }
    | {
          kind: 'prize';
          uid: string;
          from: 'objective' | 'pass' | 'gym' | 'event';
          /** id do objetivo, número do marco, id do líder ou do evento. */
          ref: string;
          fichas: number;
          packs: number;
          big: number;
          /** Pokémon Pick (vai pra Meus pacotes no Resgatar). */
          pick?: PickSpec;
      };
export type UtPrize = Extract<UtPending, { kind: 'prize' }>;
export const pendingUid = (p: UtPending) => (p.kind === 'card' ? p.card.uid : p.uid);

/** Pokémon Pick guardado em Meus pacotes (ultimate-fc.md): de onde veio e o que oferece. */
export interface UtPick extends PickSpec {
    /** Único na temporada (semeia as opções: `ut-pick-${uid}`). */
    uid: string;
    from: 'start' | 'gym' | 'pass' | 'shop' | 'event';
    /** id do líder, número do marco, id do evento ('' no primeiro craque e no comprado). */
    ref: string;
}

/** A última venda rápida (uma carta, ou as repetidas de uma vez): o Desfazer devolve e cobra as Fichas de volta. */
export interface UtSold {
    card: PokemonInstance;
    fichas: number;
}

export interface UltimateSave {
    /** A temporada deste save (SEASONS); 0 = a prévia antes da Temporada 1. Virou a temporada, zera (`rollSeason`). */
    season: number;
    /** Semente dos pacotes e dos rivais deste save. */
    salt: string;
    /** A coleção da temporada. */
    cards: PokemonInstance[];
    /** A moeda do modo (partidas, objetivos, passe, pacote aberto, venda rápida): compra pacote, Pick e carta. */
    fichas: number;
    /** Pacotes grátis guardados pelo relógio (0..PACK_MAX), em Meus pacotes junto dos ganhos. */
    packs: number;
    /** Pacotes ganhos (objetivos, título da Copa, Fichas): sem teto e sem relógio. */
    extraPacks: number;
    /** Pacotes Grandes ganhos (objetivos da semana, passe, líderes). */
    bigPacks: number;
    /** Pacotes de Evento (Mini e Grande) do Desafio de Natal: toda carta sai Evento (desafio-natal.ts). */
    evMini: number;
    evBig: number;
    /** Cartas e Picks comprados com Fichas (numera a semente da próxima). */
    bought: number;
    /** De quando conta o relógio do próximo pacote (ms). Cheio, não conta. */
    packAt: number;
    /** Pacotes abertos (também numera a semente do próximo). */
    opened: number;
    team: UltimateTeam;
    played: number;
    wins: number;
    draws: number;
    losses: number;
    live: UltimateLive | null;
    last: UltimateLast | null;
    objectives: ObjectiveState;
    /** Evoluções e Treinos em andamento (até EVO_ACTIVE_MAX). */
    evos: UtEvo[];
    /** Cartas que já fizeram a Evolução ou o Treino até o fim (não começam outro). */
    evoDone: string[];
    /** Ponte da Copa: quantos títulos já pagaram pacote no dia `day`. */
    bridge: { day: string; n: number };
    /** Passe grátis da temporada. */
    pass: PassState;
    /** Partidas de cada carta nesta temporada (a mais jogada vira a Lenda). */
    plays: Record<string, number>;
    /** Líderes vencidos nesta temporada (as insígnias). */
    gyms: string[];
    /** O que fica das temporadas passadas: nunca zera. */
    legacy: UtLegacy;
    /** Primeiros passos já cumpridos (e pagos) nesta temporada. */
    firsts: FirstStepId[];
    /** Repetidas e prêmios esperando você (até PENDING_MAX antes de abrir pacote). */
    pending: UtPending[];
    /** Cartas trancadas: não saem na venda rápida. */
    locked: string[];
    /** A última venda rápida, pro Desfazer. */
    sold: UtSold[];
    /** Pokémon Picks guardados em Meus pacotes (escolha 1 de N). */
    picks: UtPick[];
    /** Picks escolhidos (conta no progresso da nuvem x aparelho). */
    picked: number;
    /** Desafios de Montagem: o que já foi posto em cada um e os entregues. */
    sbc: UtSbc;
    /** Draft: a campanha em andamento, a entrada grátis da semana e o recorde. */
    draft: UtDraft;
    /** Presentes de data já dados nesta temporada (ex.: 'natal-2026'), um por save. */
    gifts: string[];
    /** Fichas de partida já pagas no dia `day` (Brasília), pro teto MATCH_FICHAS_DAY_MAX. */
    matchFichas: { day: string; n: number };
    /** Recomeço da economia (UT_EPOCH): o save que é de antes dele recomeça uma vez ao carregar. */
    epoch: number;
    /** O aviso do recomeço ainda não foi visto. */
    resetNotice: boolean;
    /** O maior relógio que este save já viu (`clock.ts`): voltar o relógio do aparelho não volta o modo. */
    seen: number;
}

export const newUltimate = (salt = Math.floor(Math.random() * 1e9).toString(36), now = Date.now()): UltimateSave => ({
    season: 0,
    salt,
    cards: [],
    fichas: 0,
    packs: PACK_START,
    packAt: now,
    extraPacks: 0,
    bigPacks: 0,
    evMini: 0,
    evBig: 0,
    bought: 0,
    opened: 0,
    team: {
        formation: DEFAULT_FORMATION,
        order: [],
        tactic: 'balanced',
        captainUid: null,
        corner: 'mixed',
        cornerTakerUid: null,
    },
    played: 0,
    wins: 0,
    draws: 0,
    losses: 0,
    live: null,
    last: null,
    objectives: newObjectives(now),
    evos: [],
    evoDone: [],
    bridge: { day: '', n: 0 },
    pass: newPass(),
    plays: {},
    gyms: [],
    legacy: { seasons: [], ornaments: [] },
    firsts: [],
    pending: [],
    locked: [],
    sold: [],
    // o dia 1 termina num Pick 1 de 5, como no FC ("Seu primeiro craque")
    picks: [{ ...FIRST_PICK, uid: 'start', from: 'start', ref: '' }],
    picked: 0,
    sbc: newSbc(),
    draft: newDraft(),
    gifts: [],
    matchFichas: { day: '', n: 0 },
    epoch: UT_EPOCH,
    resetNotice: false,
    seen: 0,
});

const num = (v: unknown, max = Number.MAX_SAFE_INTEGER) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.min(max, Math.max(0, Math.floor(v))) : 0;
const isObj = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v);
export const cardOk = (c: unknown): c is PokemonInstance =>
    isObj(c) &&
    typeof c.uid === 'string' &&
    typeof c.speciesId === 'number' &&
    SPECIES.some((s) => s.id === c.speciesId) &&
    Array.isArray(c.moves);
const teamSetupOk = (t: unknown): t is TeamSetup =>
    isObj(t) && Array.isArray(t.lineup) && t.lineup.every(cardOk) && Array.isArray(t.bench);

/**
 * A fatia como ela chega do save (antigo, da nuvem, de um backup): sem a fatia nasce uma nova; campo estragado volta
 * pro padrão sem derrubar o resto.
 */
export function ultimateOf(raw: unknown): UltimateSave {
    if (!isObj(raw)) return newUltimate();
    const base = newUltimate(typeof raw.salt === 'string' && raw.salt ? raw.salt : undefined);
    // recomeço da economia (27/11/2026): quem jogou antes dele volta pro começo uma vez, com os pacotes do pedido de
    // desculpas e o aviso; a temporada e o legado (Perfil) ficam
    if (
        num(raw.epoch) < UT_EPOCH &&
        (Array.isArray(raw.cards) ? raw.cards.filter(cardOk).length : 0) + num(raw.played) > 0
    )
        return {
            ...newUltimate(),
            season: num(raw.season),
            legacy: legacyOf(raw.legacy),
            extraPacks: RESET_PACKS,
            resetNotice: true,
            // presente dado (Natal, degraus do Desafio) não abre de novo, e o relógio não volta, nem num recomeço
            gifts: [...new Set(strs(raw.gifts))],
            seen: num(raw.seen),
        };
    const cards = Array.isArray(raw.cards) ? raw.cards.filter(cardOk) : [];
    const uids = new Set(cards.map((c) => c.uid));
    const t = isObj(raw.team) ? raw.team : {};
    const order = Array.isArray(t.order)
        ? [...new Set(t.order.filter((u): u is string => typeof u === 'string' && uids.has(u)))].slice(0, TEAM_SIZE)
        : [];
    const live = isObj(raw.live) ? raw.live : null;
    const last = isObj(raw.last) ? raw.last : null;
    return {
        ...base,
        season: num(raw.season),
        cards,
        // moeda única (09/11): os pontos de pacote de um save de prévia viram Fichas
        fichas: num(raw.fichas) + num(raw.packPoints) * POINTS_TO_FICHAS,
        packs: typeof raw.packs === 'number' ? num(raw.packs, PACK_MAX) : base.packs,
        packAt: typeof raw.packAt === 'number' && Number.isFinite(raw.packAt) ? raw.packAt : base.packAt,
        extraPacks: num(raw.extraPacks),
        bigPacks: num(raw.bigPacks),
        evMini: num(raw.evMini),
        evBig: num(raw.evBig),
        bought: num(raw.bought),
        opened: num(raw.opened),
        team: {
            formation:
                typeof t.formation === 'string' && t.formation in FORMATIONS
                    ? (t.formation as FormationId)
                    : DEFAULT_FORMATION,
            order,
            tactic: (['balanced', 'offensive', 'defensive', 'counter'] as const).includes(t.tactic as Tactic)
                ? (t.tactic as Tactic)
                : 'balanced',
            captainUid: typeof t.captainUid === 'string' && order.includes(t.captainUid) ? t.captainUid : null,
            corner: (['area', 'short', 'mixed'] as const).includes(t.corner as CornerPlan)
                ? (t.corner as CornerPlan)
                : 'mixed',
            cornerTakerUid:
                typeof t.cornerTakerUid === 'string' && order.includes(t.cornerTakerUid) ? t.cornerTakerUid : null,
        },
        played: num(raw.played),
        wins: num(raw.wins),
        draws: num(raw.draws),
        losses: num(raw.losses),
        live:
            live &&
            live.engine === ENGINE_VERSION &&
            teamSetupOk(live.home) &&
            teamSetupOk(live.rival) &&
            LEVELS.includes(live.level as Level)
                ? {
                      n: num(live.n),
                      level: live.level as Level,
                      home: live.home,
                      rival: live.rival,
                      orders: Array.isArray(live.orders) ? (live.orders as MatchOrder[]) : [],
                      tick: num(live.tick),
                      engine: ENGINE_VERSION,
                      ...(typeof live.gym === 'string' && GYMS.some((g) => g.id === live.gym) && { gym: live.gym }),
                      ...(live.draft === true && { draft: true }),
                  }
                : null,
        last:
            last && Array.isArray(last.score) && LEVELS.includes(last.level as Level)
                ? (last as unknown as UltimateLast)
                : null,
        objectives: objectivesOf(raw.objectives, Date.now()),
        evos: evosOf(raw.evos, cards),
        evoDone: Array.isArray(raw.evoDone)
            ? raw.evoDone.filter((x): x is string => typeof x === 'string' && uids.has(x))
            : [],
        bridge:
            isObj(raw.bridge) && typeof raw.bridge.day === 'string'
                ? { day: raw.bridge.day, n: num(raw.bridge.n) }
                : base.bridge,
        pass:
            isObj(raw.pass) && typeof raw.pass.day === 'string'
                ? { day: raw.pass.day, today: num(raw.pass.today), pts: num(raw.pass.pts), marks: num(raw.pass.marks) }
                : base.pass,
        plays: isObj(raw.plays)
            ? Object.fromEntries(Object.entries(raw.plays).flatMap(([k, v]) => (uids.has(k) ? [[k, num(v)]] : [])))
            : {},
        gyms: Array.isArray(raw.gyms)
            ? raw.gyms.filter((g): g is string => typeof g === 'string' && GYMS.some((x) => x.id === g))
            : [],
        legacy: legacyOf(raw.legacy),
        firsts: FIRST_STEPS.map((f) => f.id).filter((id) => strs(raw.firsts).includes(id)),
        pending: pendingOf(raw.pending, uids),
        locked: [...new Set(strs(raw.locked).filter((x) => uids.has(x)))],
        sold: Array.isArray(raw.sold)
            ? raw.sold.flatMap((x) =>
                  isObj(x) && cardOk(x.card)
                      ? [{ card: x.card, fichas: 'fichas' in x ? num(x.fichas) : num(x.points) * POINTS_TO_FICHAS }]
                      : [],
              )
            : [],
        // campo novo (09/11): sem ele (fatia da 0.9.43) nasce com o "Seu primeiro craque", como o save novo
        picks: Array.isArray(raw.picks) ? picksOf(raw.picks) : base.picks,
        picked: num(raw.picked),
        // campo novo (0.9.54): a carta posta precisa existir no Clube ou nos Pendentes
        sbc: sbcOf(raw.sbc, new Set([...uids, ...pendingUids(raw.pending)])),
        // campo novo (0.9.54): sem ele, nasce sem campanha
        draft: draftOf(raw.draft),
        // campo novo (0.10.0)
        // todo id fica (presente de Natal, degraus do Desafio, o que vier): apagar um aqui paga o presente de novo
        gifts: [...new Set(strs(raw.gifts))],
        matchFichas:
            isObj(raw.matchFichas) && typeof raw.matchFichas.day === 'string'
                ? { day: raw.matchFichas.day, n: num(raw.matchFichas.n) }
                : base.matchFichas,
        epoch: UT_EPOCH,
        resetNotice: raw.resetNotice === true,
        seen: num(raw.seen),
    };
}

/** Uids das repetidas pendentes do save bruto. */
const pendingUids = (raw: unknown) =>
    Array.isArray(raw) ? raw.flatMap((p) => (isObj(p) && p.kind === 'card' && cardOk(p.card) ? [p.card.uid] : [])) : [];

const PICK_FROM = ['start', 'gym', 'pass', 'shop', 'event'] as const;
const METAL_IDS: readonly string[] = ['bronze', 'prata', 'ouro'];
/** O que o Pick oferece, do save: `n` de 1 a 10, metal de verdade; o resto opcional. null = estragado. */
function pickSpecOf(p: Record<string, unknown>): PickSpec | null {
    if (!METAL_IDS.includes(p.min as string)) return null;
    const n = num(p.n, 10);
    if (n < 1) return null;
    return {
        n,
        min: p.min as Metal,
        ...(p.exact === true && { exact: true }),
        ...(typeof p.type === 'string' && { type: p.type }),
        ...(typeof p.event === 'string' && { event: p.event }),
    };
}
/** Picks do save: uid único, origem conhecida. */
function picksOf(raw: unknown[]): UtPick[] {
    const seen = new Set<string>();
    return raw.flatMap((p): UtPick[] => {
        if (!isObj(p) || typeof p.uid !== 'string' || seen.has(p.uid)) return [];
        const spec = pickSpecOf(p);
        if (!spec || !PICK_FROM.includes(p.from as UtPick['from'])) return [];
        seen.add(p.uid);
        return [{ ...spec, uid: p.uid, from: p.from as UtPick['from'], ref: typeof p.ref === 'string' ? p.ref : '' }];
    });
}

const PRIZE_FROM = ['objective', 'pass', 'gym', 'event'] as const;
/** Pendentes do save: carta de verdade (que não está no Clube) e prêmio com número; uid repetido entra uma vez. */
function pendingOf(raw: unknown, clubUids: Set<string>): UtPending[] {
    if (!Array.isArray(raw)) return [];
    const seen = new Set(clubUids);
    return raw.flatMap((p): UtPending[] => {
        if (!isObj(p)) return [];
        if (p.kind === 'card' && cardOk(p.card) && !seen.has(p.card.uid)) {
            seen.add(p.card.uid);
            return [{ kind: 'card', card: p.card }];
        }
        if (
            p.kind === 'prize' &&
            typeof p.uid === 'string' &&
            !seen.has(p.uid) &&
            PRIZE_FROM.includes(p.from as UtPrize['from'])
        ) {
            seen.add(p.uid);
            const pick = isObj(p.pick) ? pickSpecOf(p.pick) : null;
            return [
                {
                    kind: 'prize',
                    uid: p.uid,
                    from: p.from as UtPrize['from'],
                    ref: typeof p.ref === 'string' ? p.ref : '',
                    fichas: num(p.fichas),
                    packs: num(p.packs),
                    big: num(p.big),
                    ...(pick && { pick }),
                },
            ];
        }
        return [];
    });
}

const strs = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
/** O legado do save: só as temporadas com número e a Lenda que for uma carta de verdade. */
function legacyOf(raw: unknown): UtLegacy {
    if (!isObj(raw)) return { seasons: [], ornaments: [] };
    const seasons = Array.isArray(raw.seasons)
        ? raw.seasons.flatMap((r): UtSeasonRecord[] =>
              isObj(r) && typeof r.season === 'number'
                  ? [
                        {
                            season: num(r.season),
                            played: num(r.played),
                            wins: num(r.wins),
                            marks: num(r.marks),
                            champion: r.champion === true,
                            legend: cardOk(r.legend) ? r.legend : null,
                        },
                    ]
                  : [],
          )
        : [];
    return { seasons, ornaments: [...new Set(strs(raw.ornaments))] };
}

/**
 * Legado dos dois lados junto: uma temporada por número (a dos dois que jogou mais; empate, a de `a`) e o enfeite não
 * se perde.
 */
function mergeLegacy(a: UtLegacy, b: UtLegacy): UtLegacy {
    const by = new Map<number, UtSeasonRecord>();
    for (const r of [...a.seasons, ...b.seasons]) {
        const cur = by.get(r.season);
        if (!cur || r.played > cur.played) by.set(r.season, r);
    }
    return {
        seasons: [...by.values()].sort((x, y) => x.season - y.season),
        ornaments: [...new Set([...a.ornaments, ...b.ornaments])],
    };
}

/** Quanto o save andou: pacotes, partidas, compras, Picks, Drafts, Desafios entregues e passos de Evolução e Treino. */
const progress = (u: UltimateSave) =>
    u.opened +
    u.played +
    u.bought +
    u.picked +
    u.draft.runs +
    u.sbc.n +
    u.evoDone.length +
    u.evos.reduce((n, e) => n + e.step, 0);
/**
 * Nuvem x aparelho: fica o lado da temporada mais nova e, na mesma, o que andou mais (`progress`); empate (venda,
 * trancar, resgatar não contam), o de relógio mais novo (`seen`, achado A3 da revisão do UT: o aparelho que vendeu
 * as repetidas perdia as Fichas pra nuvem); empate de novo, o que vale (`keep`). O legado (Perfil) dos dois fica junto.
 */
export function mergeUltimate(keep: unknown, other: unknown): UltimateSave {
    const k = ultimateOf(keep);
    const o = ultimateOf(other);
    const ahead = o.season - k.season || progress(o) - progress(k) || o.seen - k.seen;
    const win = ahead > 0 ? o : k;
    const lose = win === o ? k : o;
    // o lado de uma temporada mais velha ainda não virou: a temporada que ele jogou entra no legado (senão sumia)
    const lost = lose.season < win.season ? seasonRecord(lose) : null;
    return {
        ...win,
        legacy: mergeLegacy(win.legacy, { ...lose.legacy, seasons: [...lose.legacy.seasons, ...(lost ? [lost] : [])] }),
        // os presentes do lado que fica: o lado que perde leva junto as Fichas e os pacotes que eles deram, então o
        // degrau do Desafio (e o presente de 25/12) abre de novo aqui, uma vez (juntar os dois apagava o prêmio)
        gifts: win.gifts,
        // o relógio mais adiantado dos dois: juntar com o aparelho de relógio atrasado não volta o tempo
        seen: Math.max(win.seen, lose.seen),
    };
}

// ------------------------------------------------------------------------------------------- relógio dos pacotes

/**
 * Pacotes grátis até `now`: um a cada PACK_INTERVAL_MS, até PACK_MAX. Cheio, o relógio fica parado (recomeça quando
 * abrir um). Relógio do aparelho que voltou no tempo não tira pacote: só reinicia a contagem.
 */
export function refill(u: Pick<UltimateSave, 'packs' | 'packAt'>, now: number): { packs: number; packAt: number } {
    if (u.packs >= PACK_MAX || now < u.packAt) return { packs: Math.min(u.packs, PACK_MAX), packAt: now };
    const n = Math.floor((now - u.packAt) / PACK_INTERVAL_MS);
    const packs = Math.min(PACK_MAX, u.packs + n);
    return { packs, packAt: packs >= PACK_MAX ? now : u.packAt + n * PACK_INTERVAL_MS };
}

/** Quanto falta pro próximo pacote (ms); null = cheio. */
export function nextPackIn(u: Pick<UltimateSave, 'packs' | 'packAt'>, now: number): number | null {
    const r = refill(u, now);
    return r.packs >= PACK_MAX ? null : r.packAt + PACK_INTERVAL_MS - now;
}

// ------------------------------------------------------------------------------------------------------ pacote

const METALS: Metal[] = ['bronze', 'prata', 'ouro'];
const rank = (m: Metal) => METALS.indexOf(m);

/** Nota da espécie como ela sai no pacote (nível 50, sem edição). */
const speciesOverall = (id: number): number =>
    viewInstance({
        uid: '',
        speciesId: id,
        level: DEFAULT_LEVEL,
        xp: 0,
        moves: [],
        ability: '',
        shiny: false,
        nickname: null,
        condition: 1,
    }).overall;
/** Metal da espécie como ela sai no pacote. */
const speciesMetal = (id: number): Metal => metalOf(speciesOverall(id));
let pools: Record<Metal, number[]> | null = null;
/** As espécies de cada metal (calculado uma vez). */
export function metalPools(): Record<Metal, number[]> {
    if (!pools) {
        const p: Record<Metal, number[]> = { bronze: [], prata: [], ouro: [] };
        for (const sp of SPECIES) if (!UT_NO_SPECIES.includes(sp.id)) p[speciesMetal(sp.id)].push(sp.id);
        pools = p;
    }
    return pools;
}

const rollMetal = (rng: Rng): Metal => {
    let r = rng.next();
    for (const m of METALS) {
        r -= METAL_ODDS[m];
        if (r < 0) return m;
    }
    return 'bronze';
};

/** `evmini`/`evbig`: os pacotes de Evento do Desafio de Natal (o tamanho do Mini e do Grande, toda carta Evento). */
export type PackKind = 'mini' | 'big' | 'evmini' | 'evbig';
const isBig = (k: PackKind) => k === 'big' || k === 'evbig';
/** O evento das cartas dos pacotes de Evento (só o do Natal, por enquanto). */
const EV_PACK_EVENT = 'natal-2026';

/**
 * Os metais do pacote: cada carta pela chance; com menos de `floorN` do piso (Mini 1, Grande BIG_FLOOR_N), as últimas
 * abaixo dele viram o piso.
 */
export function packMetals(rng: Rng, kind: PackKind = 'mini'): Metal[] {
    const [size, floorN] = isBig(kind) ? [BIG_PACK_SIZE, BIG_FLOOR_N] : [PACK_SIZE, 1];
    const metals = Array.from({ length: size }, () => rollMetal(rng));
    let short = floorN - metals.filter((m) => rank(m) >= rank(FLOOR_METAL)).length;
    for (let i = metals.length - 1; i >= 0 && short > 0; i--)
        if (rank(metals[i]) < rank(FLOOR_METAL)) {
            metals[i] = FLOOR_METAL;
            short--;
        }
    return metals;
}

/** A espécie joga no gol (o goleiro está entre as posições dela no nível 50). */
export const isKeeperSpecies = (id: number) =>
    eligiblePositions(computeAttributes(species(id), DEFAULT_LEVEL), id).includes('GK');
const isKeeper = (c: PokemonInstance) => viewInstance(c).positions.includes('GK');

/**
 * As cartas de um pacote (Mini ou Grande). Sem espécie repetida dentro do pacote; até o time ficar cheio (TEAM_SIZE
 * cartas), nem espécie que você já tem (os 2 primeiros pacotes sempre montam um time) e, sem goleiro na coleção, a 1ª
 * carta é um goleiro do metal sorteado (o time nunca começa com alguém de linha no gol). Durante um evento (`now`),
 * cada carta que não saiu Ícone pode sair Evento (pintada do tipo do evento).
 */
export function rollPack(
    u: Pick<UltimateSave, 'salt' | 'opened' | 'cards'>,
    kind: PackKind = 'mini',
    now?: number,
): PokemonInstance[] {
    const rng = new Rng(u.salt, `ut-${kind === 'mini' ? 'pack' : kind}-${u.opened}`);
    const forced = kind === 'evmini' || kind === 'evbig';
    const event = forced
        ? (EVENTS.find((e) => e.id === EV_PACK_EVENT) ?? null)
        : now === undefined
          ? null
          : eventAt(now);
    const owned = new Set(u.cards.map((c) => c.speciesId));
    const avoidOwned = u.cards.length < TEAM_SIZE;
    const needKeeper = avoidOwned && !u.cards.some(isKeeper);
    const taken = new Set<number>();
    return packMetals(rng, kind).map((metal, i) => {
        const free = (id: number) => !taken.has(id) && !(avoidOwned && owned.has(id));
        const open = metalPools()[metal].filter(free);
        const keepers = i === 0 && needKeeper ? open.filter(isKeeperSpecies) : [];
        const pool = keepers.length ? keepers : open;
        const card = drawCard(
            rng,
            pool,
            metalPools()[metal].filter((id) => !taken.has(id)),
            event,
            (id) => `ut${u.opened}-${i}-${id}`,
            forced,
        );
        taken.add(card.speciesId);
        return card;
    });
}

const ICON_IDS = Object.keys(ICONS).map(Number);
/**
 * Uma carta sorteada de `pool` (vazio: de `fallback`), com as edições de sempre: Ícone (1%, só os da lista), Shiny e,
 * no evento, a chance de Evento (`forceEvent`: sempre Evento, o Pick do Natal). A ordem dos sorteios é a do pacote de
 * sempre (mudar muda todos os pacotes já sorteados).
 */
function drawCard(
    rng: Rng,
    pool: number[],
    fallback: number[],
    event: UtEvent | null,
    uid: (id: number) => string,
    forceEvent = false,
    /** Quem escolhe a espécie de `from` (o Pick: a primeira da fila fixa dele); sem, sorteia. */
    choose?: (from: number[]) => number,
): PokemonInstance {
    const icon = rng.chance(ICON_ODDS);
    const iconPool = icon ? ICON_IDS.filter((id) => pool.includes(id)) : [];
    const from = iconPool.length ? iconPool : pool.length ? pool : fallback;
    const id = choose ? choose(from) : rng.pick(from);
    const inst = createInstance(id, rng);
    const shiny = rng.chance(SHINY_ODDS);
    // o sorteio do Evento só existe no evento (fora dele, o pacote é o mesmo de antes)
    const evento = !iconPool.length && !!event && (forceEvent || rng.chance(event.cardOdds));
    return {
        ...inst,
        uid: uid(id),
        shiny,
        ...(iconPool.length && { special: { kind: 'icone' as const, title: ICONS[id] } }),
        // a carta Evento do Natal leva a chave do evento: é ela que desenha a edição de Natal (o tipo segue o Gelo)
        ...(evento && {
            special: {
                kind: 'evento' as const,
                type: event.type,
                ...(event.id === NATAL_EVENT && { event: NATAL_EVENT }),
            },
        }),
    };
}

// ------------------------------------------------------------------------------------------------ Pokémon Pick

/**
 * As opções do Pick (ultimate-fc.md): `n` espécies diferentes que você ainda não tem, cada uma no metal sorteado pela
 * chance de sempre com o piso `min` (ou só `min`, se `exact`), do tipo `type` se tiver; edições com as chances de sempre
 * (o do evento sai sempre Evento). Semente `ut-pick-${uid}-${i}` por opção: fechar e voltar mostra as mesmas opções (sem rerrolar
 * recarregando). Sem espécie nova que caiba, abre pros outros metais acima do piso e, no fim, pra repetida. O `exact`
 * (comprado e Ouro do passe) nunca sobe de metal: sem espécie nova nele, sai repetida dele mesmo (Miguel, 10/11).
 */
export function pickOptions(u: Pick<UltimateSave, 'salt' | 'cards'>, p: UtPick, now?: number): PokemonInstance[] {
    const forced = p.event ? (EVENTS.find((e) => e.id === p.event) ?? null) : null;
    const event = forced ?? (now === undefined ? null : eventAt(now));
    const owned = linesOf(u.cards);
    const taken = new Set<number>();
    const above = p.exact ? [p.min] : METALS.filter((m) => rank(m) >= rank(p.min));
    const typed = (id: number) => !p.type || species(id).types.includes(p.type as never);
    return Array.from({ length: p.n }, (_, i) => {
        // cada opção tem a semente dela e uma fila fixa de espécies (cada metal embaralhado), e fica com a 1ª da fila que
        // cabe: as cartas que você tem só pulam a vez delas. Com o sorteio direto do que sobrava, vender uma carta e
        // desfazer a venda sorteava o Pick de novo de graça (auditoria de 27/11/2026)
        const rng = new Rng(u.salt, `ut-pick-${p.uid}-${i}`);
        const rolled = rollMetal(rng);
        const metal = p.exact || rank(rolled) < rank(p.min) ? p.min : rolled;
        const order = [metal, ...above.filter((m) => m !== metal)];
        const queue = order.flatMap((m) => rng.shuffle([...metalPools()[m]]));
        const first = (ok: (id: number) => boolean) =>
            order.map((m) => metalPools()[m].filter(ok)).find((x) => x.length) ?? [];
        const fresh = (id: number) => !taken.has(id) && typed(id);
        const pool = first((id) => fresh(id) && !owned.has(rootOf(id)));
        const card = drawCard(
            rng,
            pool,
            first(fresh).length ? first(fresh) : first((id) => !taken.has(id)),
            event,
            (id) => `utk-${p.uid}-${i}-${id}`,
            !!forced,
            (from) => queue.find((id) => from.includes(id)) ?? from[0],
        );
        taken.add(card.speciesId);
        // Pick pago (Comprar): a carta sai marcada como comprada com Fichas (PAID_EVO_MAX)
        return p.uid.startsWith('shop-') ? { ...card, paid: true } : card;
    });
}

/**
 * Fica com a opção `cardUid` do Pick `uid`: ela entra no Clube (enche vaga vazia como o pacote; repetida, que só sai
 * quando não sobra espécie nova, vai pros Pendentes) e as outras somem. Vale o Primeiro passo do 1º pacote.
 */
export function choosePick(
    u: UltimateSave,
    uid: string,
    cardUid: string,
    now?: number,
): { u: UltimateSave; card: PokemonInstance; repeat: boolean } | null {
    const p = u.picks.find((x) => x.uid === uid);
    const card = p && pickOptions(u, p, now).find((c) => c.uid === cardUid);
    if (!p || !card) return null;
    const repeat = isRepeat(u.cards, card);
    const base = { ...u, picks: u.picks.filter((x) => x !== p), picked: u.picked + 1 };
    const added = repeat
        ? { ...base, pending: [...base.pending, { kind: 'card' as const, card }] }
        : addCards(base, [card]);
    // escalação inicial (U-20, aprovado pelo Miguel): enquanto o jogador não mexeu no time, o craque do Pick não fica no
    // banco; depois que ele mexe, nada automático
    const next =
        repeat || u.firsts.includes('lineup') ? added : { ...added, team: seatPick(added.team, card, added.cards) };
    return { u: firstStep(next, 'pack'), card, repeat };
}

/**
 * Escalação inicial com o melhor encaixe e o craque `card` em quadra (U-20): os 7 do time vão pras 5 vagas com a maior
 * soma de nota na vaga (`bestLineup`, o mesmo do "Monta pra mim" da Copa), com o craque garantido; o resto vai pro banco.
 * O capitão, se saiu de quadra, passa pro melhor titular (a braçadeira ainda é a automática do 1º time).
 */
export function seatPick(team: UltimateTeam, card: PokemonInstance, cards: readonly PokemonInstance[]): UltimateTeam {
    const byUid = new Map(cards.map((c) => [c.uid, c]));
    const players = team.order.flatMap((uid) => byUid.get(uid) ?? []);
    const keep = players.findIndex((c) => c.uid === card.uid);
    if (keep < 0 || players.length < STARTERS) return team;
    const pick = bestLineup(players, FORMATIONS[team.formation].slots, keep);
    const starters = pick.map((i) => players[i]);
    const bench = players.filter((_, i) => !pick.includes(i));
    const order = [...starters, ...bench].map((c) => c.uid);
    const top = starters.reduce((b, c) => (viewInstance(c).overall > viewInstance(b).overall ? c : b), starters[0]);
    const captainUid =
        team.captainUid && order.slice(0, STARTERS).includes(team.captainUid) ? team.captainUid : top.uid;
    return { ...team, order, captainUid };
}

/** Quantas espécies do metal você ainda não tem: menos que as opções do Pick `exact` e sai repetida (aviso na tela). */
export const newInMetal = (u: Pick<UltimateSave, 'cards'>, metal: Metal) =>
    metalPools()[metal].filter((id) => !u.cards.some((c) => c.speciesId === id)).length;

/** Pick com Fichas (Comprar): 1 de 3 daquele metal, guardado em Meus pacotes. null = Fichas não bastam. */
export function buyPick(u: UltimateSave, metal: Metal): UltimateSave | null {
    if (u.fichas < PICK_FICHAS[metal]) return null;
    return {
        ...u,
        fichas: u.fichas - PICK_FICHAS[metal],
        bought: u.bought + 1,
        picks: [...u.picks, { n: PICK_BUY_N, min: metal, exact: true, uid: `shop-${u.bought}`, from: 'shop', ref: '' }],
    };
}

/** Mesma espécie e mesma edição que uma carta da coleção. */
export const isRepeat = (cards: readonly PokemonInstance[], c: PokemonInstance) =>
    cards.some((o) => o.speciesId === c.speciesId && editionOf(o) === editionOf(c));

export interface PackOpen {
    cards: PokemonInstance[];
    /** Repetida: foi pros Pendentes (as outras entraram no Clube). */
    repeat: boolean[];
}

/** Pendentes cheio: o pacote não abre até você resolver. */
export const pendingFull = (u: Pick<UltimateSave, 'pending'>) => u.pending.length >= PENDING_MAX;

/** Pacotes Mini pra abrir agora: os grátis do relógio + os ganhos. */
export const packsReady = (u: Pick<UltimateSave, 'packs' | 'packAt' | 'extraPacks'>, now: number) =>
    refill(u, now).packs + u.extraPacks;

/**
 * Abre um pacote. Mini: o grátis primeiro, pra o relógio voltar a contar; depois os ganhos. Grande: só os ganhos. As
 * novas entram na coleção e enchem as vagas vazias do time, cada uma na vaga da posição dela (nunca tiram ninguém);
 * repetida vai pros Pendentes (nada vira Ficha sozinho), e todo pacote aberto dá OPEN_FICHAS. null = sem pacote, ou
 * Pendentes cheio.
 */
export function openPack(
    u: UltimateSave,
    now: number,
    kind: PackKind = 'mini',
): { u: UltimateSave; pack: PackOpen } | null {
    const clock = refill(u, now);
    const free = kind === 'mini' && clock.packs >= 1;
    if (packsOf(u, now, kind) < 1 || pendingFull(u)) return null;
    const cards = rollPack(u, kind, now);
    const repeat = cards.map((c) => isRepeat(u.cards, c));
    const fresh = cards.filter((_, i) => !repeat[i]);
    return {
        u: firstStep(
            {
                ...addCards(u, fresh),
                pending: [
                    ...u.pending,
                    ...cards.filter((_, i) => repeat[i]).map((card): UtPending => ({ kind: 'card', card })),
                ],
                fichas: u.fichas + OPEN_FICHAS,
                packs: free ? clock.packs - 1 : clock.packs,
                packAt: clock.packAt,
                extraPacks: kind === 'mini' && !free ? u.extraPacks - 1 : u.extraPacks,
                bigPacks: kind === 'big' ? u.bigPacks - 1 : u.bigPacks,
                evMini: kind === 'evmini' ? u.evMini - 1 : u.evMini,
                evBig: kind === 'evbig' ? u.evBig - 1 : u.evBig,
                opened: u.opened + 1,
            },
            'pack',
        ),
        pack: { cards, repeat },
    };
}

/** Tudo em Meus pacotes (Mini do relógio e ganhos, Grandes): o número da aba Loja e do bloco do Início. */
export const stackCount = (u: UltimateSave, now: number) =>
    packsReady(u, now) + u.bigPacks + u.evMini + u.evBig + u.picks.length;

/** Pacotes de um tipo guardados agora (Mini: os do relógio + os ganhos). */
export const packsOf = (
    u: Pick<UltimateSave, 'packs' | 'packAt' | 'extraPacks' | 'bigPacks' | 'evMini' | 'evBig'>,
    now: number,
    kind: PackKind,
) => (kind === 'big' ? u.bigPacks : kind === 'evmini' ? u.evMini : kind === 'evbig' ? u.evBig : packsReady(u, now));

/**
 * Abrir todos (ultimate-fc.md): `openPack` em laço, até `n` pacotes do tipo. Mesma semente por `opened`, então abrir 4 de
 * uma vez dá as mesmas cartas que abrir 4 um por um. Para no meio se os Pendentes encherem (`full`).
 */
export function openMany(
    u: UltimateSave,
    now: number,
    kind: PackKind,
    n = Number.POSITIVE_INFINITY,
): { u: UltimateSave; packs: PackOpen[]; full: boolean } {
    const packs: PackOpen[] = [];
    let cur = u;
    while (packs.length < n) {
        const r = openPack(cur, now, kind);
        if (!r) break;
        cur = r.u;
        packs.push(r.pack);
    }
    return { u: cur, packs, full: packs.length < n && packsOf(cur, now, kind) > 0 && pendingFull(cur) };
}

/** Cartas novas na coleção, enchendo as vagas vazias do time pela posição. */
function addCards(u: UltimateSave, fresh: PokemonInstance[]): UltimateSave {
    const team = fillTeam(u.team, fresh);
    const all = [...u.cards, ...fresh];
    const best = (uids: string[]) =>
        uids.reduce<PokemonInstance | null>((b, uid) => {
            const c = all.find((x) => x.uid === uid);
            return c && (!b || viewInstance(c).overall > viewInstance(b).overall) ? c : b;
        }, null);
    const captainUid = team.captainUid ?? best(team.order.slice(0, STARTERS))?.uid ?? null;
    return { ...u, cards: [...u.cards, ...fresh], team: { ...team, captainUid } };
}

/**
 * Enche as vagas vazias do time com as cartas `fresh` (quem já está fica onde está): as vagas de titular abertas
 * recebem a distribuição de maior soma de notas na vaga (o gol só com quem joga no gol, se tiver um), e o banco as
 * melhores notas do que sobrar. Busca completa: chegam no máximo 3 cartas por vez (5 vagas, 3 cartas = 60 jeitos).
 */
export function fillTeam(team: UltimateTeam, fresh: readonly PokemonInstance[]): UltimateTeam {
    const have = team.order.length;
    if (have >= TEAM_SIZE || !fresh.length) return team;
    const slots = FORMATIONS[team.formation].slots;
    const open = Array.from(
        { length: Math.max(0, Math.min(STARTERS, have + fresh.length) - have) },
        (_, k) => have + k,
    );
    const keeperOnly = fresh.some(isKeeper);
    let best: PokemonInstance[] = [];
    let bestScore = -1;
    const walk = (used: PokemonInstance[], score: number) => {
        if (used.length === open.length) {
            if (score > bestScore) [best, bestScore] = [used, score];
            return;
        }
        const role = slots[open[used.length]];
        for (const c of fresh)
            if (!used.includes(c) && !(role === 'GK' && keeperOnly && !isKeeper(c)))
                walk([...used, c], score + slotRating(c, role));
    };
    walk([], 0);
    const bench = fresh
        .filter((c) => !best.includes(c))
        .sort((a, b) => viewInstance(b).overall - viewInstance(a).overall);
    return { ...team, order: [...team.order, ...[...best, ...bench].map((c) => c.uid)].slice(0, TEAM_SIZE) };
}

// --------------------------------------------------------------------------------------------- loja

/** As linhas evolutivas (forma-base) das cartas: o Clube guarda uma de cada (Miguel, 27/11/2026). */
const linesOf = (cards: readonly PokemonInstance[]) => new Set(cards.map((c) => rootOf(c.speciesId)));

/**
 * As espécies que dá pra escolher com Fichas naquele metal: só de linha evolutiva que você ainda não tem (com o Machamp
 * no Clube, o Machop não volta pra loja).
 */
export const pickable = (u: Pick<UltimateSave, 'cards'>, metal: Metal) => {
    const owned = linesOf(u.cards);
    return metalPools()[metal].filter((id) => !NOT_BUYABLE.includes(id) && !owned.has(rootOf(id)));
};

/** Preço pra escolher a espécie: o do metal, mais PRICE_STEP por ponto de nota acima do começo dele. */
export function cardPrice(speciesId: number): number {
    const overall = speciesOverall(speciesId);
    const metal = metalOf(overall);
    const { from, step } = PRICE_STEP[metal];
    return PICK_PRICE[metal] + step * Math.max(0, overall - from);
}

/**
 * Compra com Fichas a carta da espécie escolhida: Normal (sem Shiny, sem Ícone e sem Evento), no metal
 * dela, com o preço do metal. null = sem Fichas, espécie que você já tem ou que não existe.
 */
export function buyCard(u: UltimateSave, speciesId: number): { u: UltimateSave; card: PokemonInstance } | null {
    const metal = METALS.find((m) => metalPools()[m].includes(speciesId));
    const price = cardPrice(speciesId);
    if (!metal || u.fichas < price || !pickable(u, metal).includes(speciesId)) return null;
    const inst = createInstance(speciesId, new Rng(u.salt, `ut-buy-${u.bought}`));
    const card: PokemonInstance = { ...inst, uid: `utb${u.bought}-${speciesId}`, shiny: false, paid: true };
    return {
        u: { ...addCards(u, [card]), fichas: u.fichas - price, bought: u.bought + 1 },
        card,
    };
}

/** Pacote Mini extra com Fichas. null = Fichas não bastam. */
export function buyPack(u: UltimateSave): UltimateSave | null {
    if (u.fichas < FICHAS_PACK_PRICE) return null;
    return { ...u, fichas: u.fichas - FICHAS_PACK_PRICE, extraPacks: u.extraPacks + 1 };
}

/**
 * Ponte da Copa: título da Copa = 1 Pacote Mini aqui, até CUP_BRIDGE_DAY_MAX por dia (Brasília). A temporada vira
 * antes de pagar: o pacote ganho no dia da temporada nova não pode ir pra save velho (a virada o apagaria).
 */
export function cupBridge(save: UltimateSave, now: number): UltimateSave {
    const u = rollSeason(save, now).u;
    const day = dailyDay(new Date(now));
    const n = u.bridge.day === day ? u.bridge.n : 0;
    if (n >= CUP_BRIDGE_DAY_MAX) return u;
    return { ...u, extraPacks: u.extraPacks + 1, bridge: { day, n: n + 1 } };
}

/** O próximo título da Copa paga a ponte (o teto do dia não chegou): o resultado da Copa avisa. */
export const bridgePays = (save: UltimateSave, now: number) =>
    cupBridge(save, now).extraPacks > rollSeason(save, now).u.extraPacks;

// ------------------------------------------------------------------------------------------------------- time

/** Posição na ordem do time de uma vaga da escalação (titular 0..4, banco 5..6). */
export const orderIndex = (zone: 'lineup' | 'bench', index: number) => (zone === 'lineup' ? index : STARTERS + index);

/** O capitão só vale em quadra: no banco (ou fora do time) a braçadeira não conta, e a tela pede outro. */
export function fieldCaptain(team: UltimateTeam): string | null {
    const i = team.captainUid ? team.order.indexOf(team.captainUid) : -1;
    return i >= 0 && i < STARTERS ? team.captainUid : null;
}

/**
 * Põe a carta `uid` na posição `i` do time. Se ela já está no time, as duas trocam de lugar; se vem da coleção, quem
 * estava ali volta pra coleção (e deixa de ser capitão/cobrador).
 */
export function setMember(team: UltimateTeam, i: number, uid: string): UltimateTeam {
    const order = [...team.order];
    const j = order.indexOf(uid);
    const out = order[i];
    if (j >= 0) [order[i], order[j]] = [order[j], order[i]];
    else if (i < order.length) order[i] = uid;
    else order.push(uid);
    const gone = j < 0 ? out : undefined;
    return {
        ...team,
        order: order.filter(Boolean),
        captainUid: team.captainUid === gone ? null : team.captainUid,
        cornerTakerUid: team.cornerTakerUid === gone ? null : team.cornerTakerUid,
    };
}

export const canPlay = (u: Pick<UltimateSave, 'team'>) => u.team.order.length >= STARTERS;

/**
 * Barra de evolução da partida no Time Ultimate: começa tão no negativo que nunca enche, então ninguém evolui no meio
 * da partida (evoluía e voltava à forma de antes no apito final: aqui quem evolui é a Evolução, com a carta). É só um
 * dado da carta na partida (`PokemonInstance.evo`): o motor e as outras partidas não mudam.
 */
export const NO_MID_EVO = -1e6;
const noMidEvo = (ps: PokemonInstance[]) => ps.map((p) => ({ ...p, evo: NO_MID_EVO }));

/** O seu time pra partida (as substituições são só suas; ninguém evolui no meio dela). */
export function homeTeam(u: UltimateSave, name: string, color: number): TeamSetup {
    const by = new Map(u.cards.map((c) => [c.uid, c]));
    const pick = (uids: string[]) => noMidEvo(uids.flatMap((x) => by.get(x) ?? []));
    return {
        name,
        lineup: pick(u.team.order.slice(0, STARTERS)),
        bench: pick(u.team.order.slice(STARTERS, TEAM_SIZE)),
        tactic: u.team.tactic,
        color,
        formation: u.team.formation,
        captainUid: u.team.captainUid,
        manualSubs: true,
        corner: u.team.corner,
        cornerTakerUid: u.team.cornerTakerUid,
    };
}

/** Média dos titulares na vaga (a mesma conta do "vs." da Escalação). */
export const teamAverage = (t: Pick<TeamSetup, 'lineup' | 'formation'>) => lineupAverage(t.lineup, t.formation);

/** Força do time em campo: a média na vaga vezes a química (a mesma regra da partida, com o banco no monotipo). */
export const teamStrength = (t: Pick<TeamSetup, 'lineup' | 'bench' | 'formation'>) =>
    teamAverage(t) * chemistry(t.lineup, FORMATIONS[t.formation ?? DEFAULT_FORMATION].slots, [], t.bench).avg;

/** Os 12 times que o clube pode montar na partida (dificuldade da IA −2 a 3, duas sementes); a tela pede os 4 níveis. */
const clubTeams = new Map<string, { team: ReturnType<typeof aiDraftTeam>; strength: number }[]>();
function teamsOf(salt: string, n: number, club: (typeof CLUBS)[number]) {
    const key = `${salt}-${n}-${club.name}`;
    let teams = clubTeams.get(key);
    if (!teams) {
        if (clubTeams.size >= CLUBS.length) clubTeams.clear();
        teams = [-2, -1, 0, 1, 2, 3].flatMap((d) =>
            [0, 1].map((k) => {
                const team = aiDraftTeam(new Rng(salt, `ut-rival-${n}-${d}-${k}`), d, club.types, club.formation);
                return { team, strength: teamStrength({ ...team, formation: club.formation }) };
            }),
        );
        clubTeams.set(key, teams);
    }
    return teams;
}

/** O time do clube cuja força chega mais perto do alvo. */
function closestTeam(salt: string, n: number, club: (typeof CLUBS)[number], target: number) {
    let best: ReturnType<typeof aiDraftTeam> | null = null;
    let gap = Infinity;
    for (const { team, strength } of teamsOf(salt, n, club)) {
        const g = Math.abs(strength - target);
        if (g < gap) [best, gap] = [team, g];
    }
    return { team: best!, gap };
}

/**
 * Rival da IA da partida `n`: um clube de ginásio (a mesma quadra, líder e uniforme da Copa) com o time cuja força
 * (`teamStrength`) chega mais perto da sua + LEVEL_GAP do nível. O clube é sorteado (pela semente e `n`) só entre os que montam um
 * time a até RIVAL_TOLERANCE do alvo: tem clube sem time fraco o bastante pro Fácil de quem começa (02/11/2026).
 * Nenhum chega? Fica o mais perto. No desafio `gym` o clube é sempre o do líder.
 */
export function ultimateRival(salt: string, n: number, level: Level, myStrength: number, gym?: string): TeamSetup {
    const gymClub = gym && CLUBS.find((c) => c.name === GYMS.find((g) => g.id === gym)?.club);
    const target = myStrength + LEVEL_GAP[level];
    let pick: { club: (typeof CLUBS)[number]; team: ReturnType<typeof aiDraftTeam>; gap: number } | null = null;
    // a ordem embaralhada e o primeiro que chega: o mesmo que sortear entre os que chegam
    for (const club of gymClub ? [gymClub] : new Rng(salt, `ut-club-${n}`).shuffle([...CLUBS])) {
        const c = { club, ...closestTeam(salt, n, club, target) };
        if (!pick || c.gap < pick.gap) pick = c;
        if (c.gap <= RIVAL_TOLERANCE) break;
    }
    const { club, team: t } = pick!;
    return {
        name: club.name,
        lineup: noMidEvo(t.lineup),
        bench: noMidEvo(t.bench),
        tactic: club.tactic,
        color: club.color,
        formation: club.formation,
        captainUid: t.captainUid,
        // Miguel, 01/12/2026 (opção 1, `docs/planos/balanceamento-geral.md`): nas Batalhas e no Draft o rival joga sem o técnico
        // IA e com a torcida a favor da Copa; o líder do desafio segue reagindo. Gravado aqui, no `live.rival`, pra a
        // partida aberta não mudar no meio quando a regra muda (`matchRival`).
        ...(gymClub ? { coach: clubLeader(club.name) } : { crowd: CROWD }),
    };
}

/**
 * O rival como entra em campo (o chute e as ordens ao vivo). Partida aberta salva antes de 01/12/2026, sem técnico
 * nem torcida gravados: segue com o técnico da Copa, como começou.
 */
export const matchRival = (rival: TeamSetup): TeamSetup => (rival.coach || rival.crowd ? rival : cupRival(rival, true));

/**
 * O nível que a partida vale: o escolhido, ou o que o rival alcançou, se nenhum clube chega à altura (time muito forte
 * no Mestre). Fichas e objetivos seguem este nível, nunca acima do escolhido.
 */
export function paidLevel(
    level: Level,
    home: Pick<TeamSetup, 'lineup' | 'bench' | 'formation'>,
    rival: Pick<TeamSetup, 'lineup' | 'bench' | 'formation'>,
): Level {
    const gap = teamStrength(rival) - teamStrength(home);
    const reached = LEVELS.filter((lv) => LEVEL_GAP[lv] <= gap + RIVAL_TOLERANCE).length - 1;
    return LEVELS[Math.max(0, Math.min(LEVELS.indexOf(level), reached))];
}

// ------------------------------------------------------------------------------------------------- resultado

/** Vitória, empate ou derrota pelo placar do tempo normal (os pênaltis são só a festa). */
export const outcomeOf = (score: readonly [number, number]): Outcome =>
    score[0] > score[1] ? 'win' : score[0] < score[1] ? 'loss' : 'draw';

/** Fichas da partida: as do nível, ou as do desafio de líder (GYM_FICHAS_MULT vezes as do Difícil). */
export const fichasFor = (level: Level, outcome: Outcome, gym = false) =>
    gym ? FICHAS[GYM_LEVEL][outcome] * GYM_FICHAS_MULT : FICHAS[level][outcome];

/** As Fichas da partida com o teto do dia: até completar MATCH_FICHAS_DAY_MAX, depois FICHAS_OVER_CAP (ou menos). */
export const cappedFichas = (paidToday: number, fichas: number) =>
    paidToday + fichas <= MATCH_FICHAS_DAY_MAX
        ? fichas
        : Math.max(MATCH_FICHAS_DAY_MAX - paidToday, Math.min(fichas, FICHAS_OVER_CAP));

/** Fichas de partida já pagas hoje (Brasília), pro teto do dia: o apito final e as telas leem a mesma conta. */
export const fichasToday = (u: Pick<UltimateSave, 'matchFichas'>, now: number) =>
    u.matchFichas.day === dailyDay(new Date(now)) ? u.matchFichas.n : 0;

/** O desafio do líder `id` pode começar com o seu time titular de agora (a regra dele). */
export function gymReady(u: UltimateSave, id: string): boolean {
    const gym = GYMS.find((g) => g.id === id);
    if (!gym || !canPlay(u)) return false;
    const by = new Map(u.cards.map((c) => [c.uid, c]));
    return gymOk(
        gym.rule,
        u.team.order.slice(0, STARTERS).flatMap((x) => by.get(x) ?? []),
    );
}

/** O que o apito final lê da partida (a MatchResult inteira serve). */
export type UltimateMatch = { score: readonly [number, number]; shootout: [number, number] | null } & Partial<
    Pick<MatchResult, 'finalRoster' | 'subbedOut'>
>;

/**
 * Apito final: paga as Fichas do nível, conta os objetivos (que pagam Fichas e pacotes na hora) e as Evoluções, e
 * guarda o resultado pro painel do prêmio. Sem partida aberta, nada muda. `now` = relógio dos objetivos.
 */
export function finishMatch(u: UltimateSave, m: UltimateMatch, now: number): UltimateSave {
    if (!u.live) return u;
    if (u.live.draft) return draftFinish(u, m);
    const outcome = outcomeOf(m.score);
    const gym = u.live.gym;
    // teto do dia (Brasília): passou dele, a partida paga FICHAS_OVER_CAP (com o Pular, era Ficha sem fim)
    const day = dailyDay(new Date(now));
    const paidToday = fichasToday(u, now);
    const fichas = cappedFichas(paidToday, fichasFor(u.live.level, outcome, !!gym));
    const noGold = u.live.home.lineup.every((p) => metalOf(viewInstance(p).overall) !== 'ouro');
    const obj = countObjectives(u.objectives, { outcome, level: u.live.level, goals: m.score[0], noGold }, now);
    const players = [...(m.finalRoster ?? []), ...(m.subbedOut ?? [])];
    // craque do seu time (a mesma nota do MVP da partida)
    const mvp = players
        .filter((p) => p.team === 0)
        .reduce<(typeof players)[number] | null>((b, p) => (!b || mvpScore(p) > mvpScore(b) ? p : b), null);
    const plays = { ...u.plays };
    for (const p of players)
        if (p.team === 0 && u.cards.some((c) => c.uid === p.uid)) plays[p.uid] = (plays[p.uid] ?? 0) + 1;
    const badge = !!gym && outcome === 'win' && !u.gyms.includes(gym);
    // enfeite do evento: todos os objetivos dele cumpridos
    const event = eventAt(now);
    const ornament =
        event && !u.legacy.ornaments.includes(event.id) && event.objectives.every((o) => obj.g.done.includes(o.id))
            ? event.id
            : undefined;
    // prêmios (objetivos e a insígnia) esperam o Resgatar; as Fichas da partida pagam na hora
    const prizes = [
        ...obj.completed.map((o) => prizeOf('objective', o.id, o, `obj-${o.id}-${u.played}`)),
        ...(badge && gymOf(gym)
            ? [prizeOf('gym', gym, { fichas: 0, packs: 0, big: 0, pick: gymPick(gymOf(gym)!) }, `gym-${gym}`)]
            : []),
        // o enfeite do evento vem com o Pick de Evento
        ...(ornament && event?.pick
            ? [prizeOf('event', ornament, { fichas: 0, packs: 0, big: 0, pick: event.pick }, `event-${ornament}`)]
            : []),
    ].filter((p): p is UtPrize => !!p);
    const paid: UltimateSave = {
        ...u,
        fichas: u.fichas + fichas,
        matchFichas: { day, n: paidToday + fichas },
        pending: [...u.pending, ...prizes],
        objectives: obj.g,
        evos: countEvos(u.evos, players, mvp?.uid ?? null),
        plays,
        gyms: badge ? [...u.gyms, gym] : u.gyms,
        legacy: ornament ? { ...u.legacy, ornaments: [...u.legacy.ornaments, ornament] } : u.legacy,
        played: u.played + 1,
        wins: u.wins + (outcome === 'win' ? 1 : 0),
        draws: u.draws + (outcome === 'draw' ? 1 : 0),
        losses: u.losses + (outcome === 'loss' ? 1 : 0),
        live: null,
    };
    const firsts = (['play', ...(outcome === 'win' ? ['win'] : [])] as FirstStepId[]).filter(
        (id) => !u.firsts.includes(id),
    );
    const { pass, gained } = passGain(u.pass, outcome, !!gym, now);
    const before = u.pass.marks;
    const out = payPass(firsts.reduce(firstStep, { ...paid, pass }));
    return {
        ...out,
        last: {
            score: [m.score[0], m.score[1]],
            shootout: m.shootout,
            outcome,
            level: u.live.level,
            fichas,
            rival: u.live.rival.name,
            rivalColor: u.live.rival.color,
            ...(mvp && { star: { speciesId: mvp.speciesId, shiny: mvp.shiny, name: mvp.name } }),
            seen: false,
            objectives: obj.completed.map((o) => o.id),
            ...(gym && { gym, badge }),
            pass: gained,
            marks: Array.from({ length: out.pass.marks - before }, (_, i) => before + i + 1),
            ...(ornament && { ornament }),
            ...(firsts.length && { firsts }),
        },
    };
}

const gymOf = (id: string) => GYMS.find((g) => g.id === id);

/**
 * Presente de Natal (de 25/12 a 05/01, Brasília; era só o dia 25, Miguel aprovou a janela em 04/12): na primeira vez que
 * abre o Time Ultimate nesses dias, um Pick de Natal em Meus pacotes. Um por save.
 */
export const NATAL_GIFT = 'natal-2026';
const giftDay = (now: number) => dailyDay(new Date(now));
const NATAL_GIFT_FROM = '2026-12-25';
const NATAL_GIFT_TO = '2027-01-05';
export function natalGift(u: UltimateSave, now: number): UltimateSave | null {
    const pick = EVENTS.find((e) => e.id === NATAL_GIFT)?.pick;
    const day = giftDay(now);
    if (!pick || day < NATAL_GIFT_FROM || day > NATAL_GIFT_TO || u.gifts.includes(NATAL_GIFT)) return null;
    return {
        ...u,
        gifts: [...u.gifts, NATAL_GIFT],
        picks: [...u.picks, { ...pick, uid: `gift-${NATAL_GIFT}`, from: 'event', ref: NATAL_GIFT }],
    };
}

/**
 * O presente do Ditto no Início e nos Objetivos (aprovado pelo Miguel na 0.10.1): do começo do evento de Natal até
 * 24/12, quantos dias faltam pro dia 25 (Brasília); de 25/12 a 05/01, 0 (chegou, toque pra abrir); null fora disso ou
 * depois de aberto.
 */
export function natalGiftDays(u: Pick<UltimateSave, 'gifts'>, now: number): number | null {
    const ev = EVENTS.find((e) => e.id === NATAL_GIFT);
    const day = giftDay(now);
    if (!ev || now < ev.start || day > NATAL_GIFT_TO || u.gifts.includes(NATAL_GIFT)) return null;
    return Math.max(0, Math.round((Date.parse(NATAL_GIFT_FROM) - Date.parse(day)) / 86_400_000));
}

/** Prêmio pendente (null = não paga nada). */
function prizeOf(
    from: UtPrize['from'],
    ref: string,
    r: { fichas: number; packs: number; big: number; pick?: PickSpec },
    uid: string,
): UtPrize | null {
    return r.fichas + r.packs + r.big > 0 || r.pick
        ? {
              kind: 'prize',
              uid,
              from,
              ref,
              fichas: r.fichas,
              packs: r.packs,
              big: r.big,
              ...(r.pick && { pick: r.pick }),
          }
        : null;
}

/** Quantos itens o prêmio põe em Meus pacotes ("+2 em Meus pacotes"). */
export const prizePacks = (p: Pick<UtPrize, 'packs' | 'big' | 'pick'>) => p.packs + p.big + (p.pick ? 1 : 0);

/** Resgata o prêmio `uid` (sem `uid`, todos): as Fichas vão pra carteira e os pacotes pra Loja. */
export function redeem(u: UltimateSave, uid?: string): UltimateSave {
    const take = u.pending.filter((p): p is UtPrize => p.kind === 'prize' && (uid === undefined || p.uid === uid));
    if (!take.length) return u;
    const sum = (k: 'fichas' | 'packs' | 'big') => take.reduce((s, p) => s + p[k], 0);
    return {
        ...u,
        fichas: u.fichas + sum('fichas'),
        extraPacks: u.extraPacks + sum('packs'),
        bigPacks: u.bigPacks + sum('big'),
        // o Pick leva o uid do prêmio (único na temporada: semeia as opções)
        picks: [
            ...u.picks,
            ...take.flatMap((p): UtPick[] =>
                p.pick && !u.picks.some((x) => x.uid === p.uid)
                    ? [{ ...p.pick, uid: p.uid, from: p.from === 'objective' ? 'event' : p.from, ref: p.ref }]
                    : [],
            ),
        ],
        pending: u.pending.filter((p) => !take.includes(p as UtPrize)),
    };
}

/** Fichas da venda rápida da carta (pelo metal). */
export const sellFichas = (c: PokemonInstance) => REPEAT_FICHAS[metalOf(viewInstance(c).overall)];

/** A carta `uid` pode ir na venda rápida: repetida dos Pendentes, ou do Clube fora do time, destrancada e sem Evolução. */
export function canSell(u: UltimateSave, uid: string): boolean {
    if (sbcPlaced(u).has(uid)) return false;
    if (u.pending.some((p) => p.kind === 'card' && p.card.uid === uid)) return true;
    return (
        u.cards.some((c) => c.uid === uid) &&
        !u.team.order.includes(uid) &&
        !u.locked.includes(uid) &&
        !u.evos.some((e) => e.uid === uid)
    );
}

/**
 * Venda rápida das cartas `uids` (as que podem; as outras ficam): somem e pagam as Fichas. Fica guardada
 * pro Desfazer (troca a venda anterior).
 */
export function quickSell(u: UltimateSave, uids: readonly string[]): UltimateSave {
    const ok = new Set(uids.filter((x) => canSell(u, x)));
    if (!ok.size) return u;
    const all = [...u.pending.flatMap((p) => (p.kind === 'card' ? [p.card] : [])), ...u.cards];
    const sold = all.filter((c) => ok.has(c.uid)).map((card) => ({ card, fichas: sellFichas(card) }));
    return {
        ...u,
        cards: u.cards.filter((c) => !ok.has(c.uid)),
        pending: u.pending.filter((p) => p.kind !== 'card' || !ok.has(p.card.uid)),
        fichas: u.fichas + sold.reduce((s, x) => s + x.fichas, 0),
        sold,
    };
}

/** Vende todas as repetidas dos Pendentes (os prêmios ficam). */
export const sellRepeats = (u: UltimateSave) =>
    quickSell(
        u,
        u.pending.flatMap((p) => (p.kind === 'card' ? [p.card.uid] : [])),
    );

/** Dá pra desfazer a última venda: tem venda e as Fichas dela ainda estão na carteira. */
export const canUndoSell = (u: Pick<UltimateSave, 'sold' | 'fichas'>) =>
    u.sold.length > 0 && u.fichas >= u.sold.reduce((s, x) => s + x.fichas, 0);

/**
 * Desfaz a última venda rápida: as Fichas voltam e as cartas também, pro Clube (fora do time) ou, se o Clube já tem
 * uma igual, pros Pendentes.
 */
export function undoSell(u: UltimateSave): UltimateSave {
    if (!canUndoSell(u)) return u;
    let cards = u.cards;
    const pending = [...u.pending];
    for (const { card } of u.sold) {
        if (isRepeat(cards, card)) pending.push({ kind: 'card', card });
        else cards = [...cards, card];
    }
    return { ...u, cards, pending, fichas: u.fichas - u.sold.reduce((s, x) => s + x.fichas, 0), sold: [] };
}

/** A carta do Clube igual à repetida (mesma espécie e edição). */
export const twinOf = (u: Pick<UltimateSave, 'cards'>, c: PokemonInstance) =>
    u.cards.find((o) => o.speciesId === c.speciesId && editionOf(o) === editionOf(c));

/** A troca da repetida pela do Clube trava: a do Clube está trancada, em Evolução ou jogando a partida aberta. */
export function swapBlock(u: UltimateSave, c: PokemonInstance): 'locked' | 'evo' | 'live' | null {
    const twin = twinOf(u, c);
    if (!twin) return null;
    if (u.locked.includes(twin.uid)) return 'locked';
    if (u.evos.some((e) => e.uid === twin.uid)) return 'evo';
    if (u.live && u.team.order.includes(twin.uid)) return 'live';
    return null;
}

/**
 * Troca a repetida `uid` pela do Clube (as habilidades podem ser outras): ela entra no lugar da outra, no Clube e no
 * time (capitão e cobrador junto), e a do Clube vira a pendente. Sem a do Clube (vendida), a repetida só entra.
 */
export function swapPending(u: UltimateSave, uid: string): UltimateSave {
    const entry = u.pending.find((p) => p.kind === 'card' && p.card.uid === uid);
    if (entry?.kind !== 'card' || swapBlock(u, entry.card)) return u;
    const card = entry.card;
    const twin = twinOf(u, card);
    const rest = u.pending.filter((p) => p !== entry);
    if (!twin) return addCards({ ...u, pending: rest }, [card]);
    const swap = (x: string | null) => (x === twin.uid ? card.uid : x);
    return {
        ...u,
        cards: u.cards.map((c) => (c.uid === twin.uid ? card : c)),
        team: {
            ...u.team,
            order: u.team.order.map((x) => swap(x) as string),
            captainUid: swap(u.team.captainUid),
            cornerTakerUid: swap(u.team.cornerTakerUid),
        },
        pending: u.pending.map((p): UtPending => (p === entry ? { kind: 'card', card: twin } : p)),
    };
}

/** Tranca ou destranca a carta do Clube. */
export const toggleLock = (u: UltimateSave, uid: string): UltimateSave =>
    u.cards.some((c) => c.uid === uid)
        ? { ...u, locked: u.locked.includes(uid) ? u.locked.filter((x) => x !== uid) : [...u.locked, uid] }
        : u;

/** Pacotes que a partida deu (objetivos, insígnia e marcos do passe): o pós-jogo oferece "Abrir agora". */
export function lastPacks(last: UltimateLast): { mini: number; big: number; picks: number } {
    let mini = 0;
    let big = 0;
    let picks = (last.badge ? 1 : 0) + (last.ornament && EVENTS.find((e) => e.id === last.ornament)?.pick ? 1 : 0);
    for (const id of last.objectives ?? []) {
        const o = objectiveById(id);
        mini += o?.packs ?? 0;
        big += o?.big ?? 0;
    }
    for (const k of last.marks ?? []) {
        mini += passReward(k).packs;
        big += passReward(k).big;
        picks += passReward(k).pick ? 1 : 0;
    }
    return { mini, big, picks };
}

// ------------------------------------------------------------------------------------------- primeiros passos

/** Primeiro passo cumprido: paga as Fichas dele, uma vez só por temporada. */
export function firstStep(u: UltimateSave, id: FirstStepId): UltimateSave {
    const step = FIRST_STEPS.find((f) => f.id === id);
    if (!step || u.firsts.includes(id)) return u;
    return { ...u, firsts: [...u.firsts, id], fichas: u.fichas + step.fichas };
}

/** O objetivo do momento (o que o botão JOGAR mostra): os Primeiros passos até acabarem; depois, o mais perto de fechar. */
export type MomentGoal =
    | { kind: 'first'; n: number; of: number; id: FirstStepId }
    | { kind: 'objective'; o: Objective; n: number };
export function momentGoal(u: Pick<UltimateSave, 'firsts' | 'objectives'>, now: number): MomentGoal | null {
    // o primeiro passo que falta (fora de ordem também: quem joga sem mexer na escalação fica com o "Mexa na escalação")
    const open = FIRST_STEPS.find((f) => !u.firsts.includes(f.id));
    if (open) return { kind: 'first', n: u.firsts.length, of: FIRST_STEPS.length, id: open.id };
    const g = objectivesAt(u.objectives, now);
    let best: MomentGoal | null = null;
    let frac = -1;
    for (const o of objectivesNow(now)) {
        if (g.done.includes(o.id)) continue;
        const n = Math.min(o.goal, g.prog[o.id] ?? 0);
        if (n / o.goal > frac) {
            best = { kind: 'objective', o, n };
            frac = n / o.goal;
        }
    }
    return best;
}

// ----------------------------------------------------------------------------------------------- passe e temporada

/** uid da carta de abertura do passe da temporada. */
export const passCardUid = (season: number) => `utp${season}-${PASS_CARD}`;

/**
 * Paga os marcos do passe que os pontos alcançaram e ainda não pagaram: Fichas e pacotes vão pros Pendentes (esperam o
 * Resgatar); a carta de abertura entra no Clube no marco 1 e sobe +1 em tudo (`trained`) nos marcos de crescer (a mesma conta do
 * Treino), na hora.
 */
export function payPass(u: UltimateSave): UltimateSave {
    const reach = passMarksOf(u.pass.pts);
    let out = u;
    for (let k = u.pass.marks + 1; k <= reach; k++) {
        const r = passReward(k);
        const prize = prizeOf('pass', String(k), r, passPrizeUid(u.season, k));
        if (prize) out = { ...out, pending: [...out.pending, prize] };
        const uid = passCardUid(u.season);
        if (r.card === 'card' && !out.cards.some((c) => c.uid === uid)) {
            const inst = createInstance(PASS_CARD, new Rng(u.salt, `ut-pass-${u.season}`));
            // nasce trancada (revisão do UT, A6): sem ela, os marcos de crescer do passe não têm em quem subir
            const added = addCards(out, [{ ...inst, uid, shiny: false }]);
            out = { ...added, locked: [...added.locked, uid] };
        }
        if (r.card === 'grow')
            out = {
                ...out,
                cards: out.cards.map((c) => (c.uid === uid ? { ...c, trained: (c.trained ?? 0) + 1 } : c)),
            };
    }
    return { ...out, pass: { ...out.pass, marks: Math.max(u.pass.marks, reach) } };
}

/** A carta que mais jogou na temporada (empate: a de nota maior). */
export function mostPlayed(u: Pick<UltimateSave, 'cards' | 'plays'>): PokemonInstance | null {
    let best: PokemonInstance | null = null;
    for (const c of u.cards) {
        const n = u.plays[c.uid] ?? 0;
        if (!n) continue;
        const b = best ? (u.plays[best.uid] ?? 0) : -1;
        if (n > b || (n === b && best && viewInstance(c).overall > viewInstance(best).overall)) best = c;
    }
    return best;
}

/** O que fica da temporada que o save está jogando (null = a prévia, ou nenhuma partida nela). */
export const seasonRecord = (u: UltimateSave): UtSeasonRecord | null =>
    u.season >= 1 && u.played > 0
        ? {
              season: u.season,
              played: u.played,
              wins: u.wins,
              marks: u.pass.marks,
              champion: u.pass.marks >= PASS_MARKS,
              legend: mostPlayed(u),
          }
        : null;

/**
 * Virada da temporada no relógio `now`: o save de uma temporada anterior zera (time, cartas do modo, Fichas,
 * passe, insígnias, objetivos) e começa na temporada nova, com os 2 pacotes de boas-vindas. Fica o legado:
 * da temporada que acabou (se você jogou nela; a prévia não conta), a medalha, os marcos, o título de campeão (passe
 * completo) e a Lenda (a carta que mais jogou). Com partida aberta, espera o apito final. Relógio que voltou no tempo
 * não volta a temporada.
 */
export function rollSeason(u: UltimateSave, now: number): { u: UltimateSave; record: UtSeasonRecord | null } {
    const n = seasonN(now);
    if (n <= u.season || u.live) return { u, record: null };
    // prêmio pendente é resgatado sozinho antes de zerar; a repetida pendente zera com as cartas
    const record = seasonRecord(redeem(u));
    const fresh = newUltimate(`${u.salt}.${n}`, now);
    return {
        u: {
            ...fresh,
            season: n,
            legacy: { ...u.legacy, seasons: record ? [...u.legacy.seasons, record] : u.legacy.seasons },
        },
        record,
    };
}

// ------------------------------------------------------------------------------------------------ evoluções

/** Começa a Evolução (ou o Treino) da carta pelo caminho escolhido. null = não pode (cheio, já fez, caminho errado). */
export function startEvo(u: UltimateSave, uid: string, path: readonly number[]): UltimateSave | null {
    const card = u.cards.find((c) => c.uid === uid);
    if (!card || u.live || u.evos.length >= EVO_ACTIVE_MAX || u.evos.some((e) => e.uid === uid)) return null;
    if (u.evoDone.includes(uid) || !evoPaths(card, u.cards).some((p) => p.join() === path.join())) return null;
    return firstStep({ ...u, evos: [...u.evos, newEvo(card, [...path])] }, 'evo');
}

/**
 * A ação de Evolução na ficha da carta (Clube): Evoluir ou Treinar, Ver se já está em andamento, e o motivo quando não
 * dá pra começar (`block`), com a mesma regra do `startEvo`.
 */
export function evoAction(
    u: UltimateSave,
    card: PokemonInstance,
): { kind: 'evolve' | 'train' | 'view'; block?: 'done' | 'live' | 'full' | 'max' } {
    if (u.evos.some((e) => e.uid === card.uid)) return { kind: 'view' };
    const paths = evoPaths(card);
    // comprada que já está no teto (PAID_EVO_MAX): nem o Treino cabe
    if (!paths.length) return { kind: 'train', block: 'max' };
    const kind = paths[0].length ? 'evolve' : 'train';
    const block = u.evoDone.includes(card.uid)
        ? 'done'
        : u.live
          ? 'live'
          : u.evos.length >= EVO_ACTIVE_MAX
            ? 'full'
            : undefined;
    return block ? { kind, block } : { kind };
}

/** Desiste da Evolução (o que a carta já evoluiu fica). */
export const dropEvo = (u: UltimateSave, uid: string): UltimateSave => ({
    ...u,
    evos: u.evos.filter((e) => e.uid !== uid),
});

/** A espécie do próximo passo, se já está no Clube (chegou por pacote no meio da Evolução): a carta não evolui. */
export const evoClash = (u: UltimateSave, e: UtEvo): number | null => {
    const into = e.path[e.step];
    return into && u.cards.some((c) => c.uid !== e.uid && c.speciesId === into) ? into : null;
};

/**
 * Dá o passo pronto da Evolução: a carta evolui (ou sobe no Treino) no mesmo lugar da coleção e do time, com a mesma
 * edição. O último passo fecha a Evolução. null = nada pronto.
 */
export function evolveCard(
    u: UltimateSave,
    uid: string,
): { u: UltimateSave; from: PokemonInstance; card: PokemonInstance } | null {
    const e = u.evos.find((x) => x.uid === uid);
    const from = u.cards.find((c) => c.uid === uid);
    if (!e || !from || u.live || !evoReady(e)) return null;
    // uma de cada no Clube: a espécie do passo chegou por outro caminho (pacote) no meio da Evolução
    if (evoClash(u, e)) return null;
    // o passo custa Fichas (pelo metal de antes): entrar e jogar sem parar não evolui o Clube todo de graça
    const cost = evoCost(from);
    if (u.fichas < cost) return null;
    const card = evoStep(from, e);
    const next: UtEvo = { ...e, step: e.step + 1, prog: { played: 0, goals: 0, mvp: 0 } };
    const end = next.step >= evoSteps(next);
    return {
        u: {
            ...u,
            fichas: u.fichas - cost,
            cards: u.cards.map((c) => (c.uid === uid ? card : c)),
            evos: end ? u.evos.filter((x) => x.uid !== uid) : u.evos.map((x) => (x.uid === uid ? next : x)),
            evoDone: end ? [...u.evoDone, uid] : u.evoDone,
        },
        from,
        card,
    };
}

/**
 * Partida do Time Ultimate retomada no meio (recarregou, ou saiu e voltou): as ordens ficam travadas, só assistir ou
 * Pular. Recarregar e mudar a tática fazia outra partida até ganhar (auditoria A2; Miguel, 27/11/2026).
 */
export const ordersLocked = (live: { tick: number } | null) => !!live && live.tick > 0;

/** A partida do Time Ultimate no formato de copa de 1 fase: a tela da partida é a mesma da Copa (como a da Liga). */
export function ultimateRun(s: { ultimate: UltimateSave }): RunState | null {
    const live = s.ultimate.live;
    if (!live) return null;
    const home = live.home;
    return {
        schemaVersion: 3,
        seed: ultimateSeed(s.ultimate.salt, live.n),
        teamName: home.name,
        status: 'lineup',
        formation: home.formation ?? DEFAULT_FORMATION,
        draftRound: 7,
        draftSlot: null,
        options: [],
        rerolls: 0,
        rerollsUsed: 0,
        picks: [...home.lineup, ...home.bench],
        lineup: home.lineup.map((p) => p.uid),
        bench: home.bench.map((p) => p.uid),
        captainUid: home.captainUid ?? null,
        tactic: home.tactic,
        cornerPlan: home.corner,
        cornerTakerUid: home.cornerTakerUid,
        opponents: [matchRival(live.rival)],
        stage: 0,
        results: [],
        rewards: [],
        lockedTeam: home,
        live: { stage: 0, orders: live.orders, tick: live.tick, engine: live.engine },
    };
}

/** Seed da partida `n` no motor. */
export const ultimateSeed = (salt: string, n: number) => `ut-${salt}-${n}`;
