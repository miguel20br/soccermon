import type { Position } from '../engine/attributes';
import { captainOptions, DRAFT_PICKS, draftOptions, playerDraftOptions } from '../engine/draft';
import {
    DEFAULT_SPECIAL_LIMIT,
    type DuelMonRecipe,
    type DuelTeamRecipe,
    SPECIAL_LIMITS,
    type SpecialLimit,
    teamFromRecipe,
    teamRecipe,
    validarTimeDuelo,
} from '../engine/duel-validate';
import { DEFAULT_FORMATION, FORMATIONS, type FormationId, formationOf } from '../engine/formations';
import { type PokemonInstance, slotRating } from '../engine/instance';
import { Rng } from '../engine/rng';
import { CORNER_PLANS, validOrder } from '../engine/runners/live-runner';
import { type ShopOffer, shopOffers } from '../engine/shop';
import {
    type CornerOrder,
    type CornerPlan,
    isCornerOrder,
    isSubOrder,
    isTacticOrder,
    type MatchOrder,
    type MaxGrade,
    type SubOrder,
    type Tactic,
    type TacticChange,
    type TeamSetup,
} from '../engine/state';
import { dict } from '../i18n';
import type { PlaybackSpeed } from '../store/game-store';
import { tagFromName } from '../store/profile';
import { TRAIN_STEPS } from '../store/ultimate/rules';
import { NO_MID_EVO } from '../store/ultimate/ultimate';
import { openedSegments } from './seal';

/**
 * Estado compartilhado do duelo e as regras dele, sem rede nem tela (dá pra testar tudo aqui). Um lado só aplica as
 * intenções (o host; se ele sumir, o convidado) e manda o estado inteiro pros dois, com `rev` subindo. Quem recebe um
 * estado de `rev` maior fica com ele. Prazos (draft, intervalo, pedido de velocidade, espera) estão no relógio da
 * sala: o `Date.now()` do host, que o convidado acompanha pela diferença (`offset`).
 *
 * Regra de segurança (docs/planos/multiplayer-revisao.md): intenção inválida devolve o mesmo estado e não acusa
 * ninguém. O Broadcast não autentica quem mandou; só o tempo esgotado (com o botão de quem ficou) dá W.O.
 */

export type Role = 'host' | 'guest';
export const ROLES: Role[] = ['host', 'guest'];
export const SIDE: Record<Role, 0 | 1> = { host: 0, guest: 1 };
export const other = (r: Role): Role => (r === 'host' ? 'guest' : 'host');

/** Os 3 modos (o host escolhe ao criar a sala). */
export type DuelMode = 'ready' | 'disputa' | 'pacotes';
export const DUEL_MODES: DuelMode[] = ['ready', 'disputa', 'pacotes'];
export const DUEL_SPEEDS: PlaybackSpeed[] = [1, 2, 4, 8, 'highlights'];

/**
 * Duração da partida (o host escolhe ao criar a sala): normal ou curta. As duas são a MESMA partida (`FUTSAL_5`, mesmos
 * gols, golpes e evolução; decisão do Miguel): a curta só toca 2x mais rápido no tempo real (`duelPace`).
 */
export type DuelDuration = 'normal' | 'short';
export const DUEL_DURATIONS: DuelDuration[] = ['normal', 'short'];
/** Sala de antes da opção existir é normal. */
export const durationOf = (s: Pick<Shared, 'duration'>): DuelDuration => (s.duration === 'short' ? 'short' : 'normal');
/** Quantas vezes a sala toca mais rápido que a velocidade escolhida (a cena e as contas em ticks por segundo real). */
export const duelPace = (s: Pick<Shared, 'duration'>): number => (durationOf(s) === 'short' ? 2 : 1);

/** Série (o host escolhe ao criar a sala): 1 jogo ou melhor de 3 com o mesmo time (docs/planos/duelo-md3.md). */
export type DuelBestOf = 1 | 3;
export const DUEL_BEST_OF: DuelBestOf[] = [1, 3];
/** Sala sem o campo (a de 1 jogo e as de antes da opção) é de 1 jogo. */
export const bestOfOf = (s: Pick<Shared, 'bestOf'>): DuelBestOf => (s.bestOf === 3 ? 3 : 1);

export const PICK_MS = 20_000;
export const CAPTAIN_PICK_MS = 30_000;
export const PREVIEW_MS = 30_000;
/** Entre um jogo e outro do melhor de 3: a Escalação e o Mercado (Miguel, 07/12/2026). */
export const INTERVAL_MS = 45_000;
export const HALFTIME_MS = 20_000;
export const SPEED_ASK_MS = 5_000;
/** Folga pra mensagem chegar antes de a sala considerar que alguém está travando o jogo. */
export const GRACE_MS = 5_000;
/** Quanto quem ficou espera antes de poder encerrar por W.O. (o botão; nunca automático no amistoso). */
export const WO_WAIT_MS = 60_000;
/** A tela do VERSUS fica esse tempo antes do apito (igual pros dois). */
export const KICKOFF_MS = 7_000;
/** Limite de trocas (tática e, à parte, escanteio): o mesmo do motor. */
/** Igual à partida da copa: a ordem vale ~2 s de jogo à frente, mais em velocidade alta. */
export const CHANGE_LEAD_TICKS = 40;
export const speedMult = (s: PlaybackSpeed) => (typeof s === 'number' ? s : 4);
export const leadTicks = (s: PlaybackSpeed, pace = 1) => CHANGE_LEAD_TICKS * speedMult(s) * pace;

/** Rodadas dos drafts do duelo: capitão (qualquer posição) e as vagas do losango, mais 1 reserva = 7 escolhas. */
export const DUEL_ROUNDS: (Position | 'ANY')[] = ['ANY', 'GK', 'FIXO', 'ALA', 'ALA', 'PIVO', 'ANY'];

export interface Peer {
    id: string;
    name: string;
    avatar: string;
    avatarGoogle: boolean;
    trainer: string;
    title: string;
    /** Id do título: o rival mostra no idioma dele e com o visual do título (dourado, holográfico). Sala antiga manda só o nome. */
    titleId?: string;
    clubName: string;
    clubTag: string;
    clubColor: number;
    engine: number;
    app: string;
    /** Frase da faixa da torcida (`bannerOf`; peer de antes da faixa não tem = a 1ª). */
    banner?: number;
    /** Escudo (club-kit.ts: `lookOfPeer` valida; peer antigo não tem = o padrão). `kitPattern`: peer antigo, ignorado. */
    color2?: number;
    kitPattern?: string;
    crestShape?: string;
    crestSymbol?: string;
    /** Vitrine já com o degrau (medals.ts: `parseShowcase` valida), no máximo 3. */
    showcase?: string[];
    /** Vitrine de cartas (receitas, como o Time pronto; binder.ts: `parseCardShowcase` valida), no máximo 3. */
    cards?: DuelMonRecipe[];
    /** Entrou sem conta ("Jogar agora", login anônimo): o lobby mostra o selo "Convidado". */
    anon?: boolean;
    /** Código de amigo (`isFriendCode` valida): o histórico do Duelo acha o retrospecto com o amigo por ele. */
    code?: string;
    /** Taças da Copa por metal [bronze, prata, ouro]: o pedaço da sala de troféus que o cartão mostra. */
    cups?: number[];
    /** Nível do treinador e enfeites do Time Ultimate (cartão; `parseOrnaments` valida, peer antigo não tem). */
    level?: number;
    ornaments?: string[];
}

/** Ordem do duelo: a de sempre + `seq` do time (quem deu a ordem numera; o host só põe o tick). */
export type StampedOrder = MatchOrder & { seq: number };
export const isSubStamped = (o: StampedOrder): o is StampedOrder & SubOrder => isSubOrder(o);

export interface DraftState {
    /** Rodada dos dois (andam juntos); 7 = abrindo as escolhas lacradas de "cada um com seus pacotes". */
    round: number;
    /** Desde quando a rodada está aberta (pra saber quem trava). */
    since: number;
    /** Seed de cada rodada, quando os dois já abriram o segredo dela. */
    seeds: string[];
    /** Disputa: de quem é a vez, as 4 cartas abertas e as que queimaram. */
    turn: Role | null;
    options: PokemonInstance[];
    burned: number[];
    /** Disputa: aberto a cada escolha. Pacotes: vazio até abrir tudo no fim. */
    picks: Record<Role, PokemonInstance[]>;
    /** Pacotes: lacre da escolha de cada rodada. */
    seals: Record<Role, string[]>;
    /** Prazo de cada um na rodada (0 = a rodada ainda não abriu). */
    deadline: Record<Role, number>;
}

/** Escolha lacrada dos dois (time pronto e prévia): cada um lacra, e só abrem quando os dois lacraram. */
export interface ChoiceState {
    /** Lacre de cada um; '-' = ficou com o padrão (o tempo da prévia acabou sem lacre). */
    seal: Record<Role, string | null>;
    opened: Record<Role, boolean>;
    until?: number;
}

export interface DuelResult {
    score: [number, number];
    shootout: [number, number] | null;
    winner: Role | null;
    /** Vitória por W.O. (quem ficou apertou o botão depois da espera). */
    wo?: boolean;
    /** As duas telas se separaram (hash de trecho diferente): partida anulada. */
    desync?: boolean;
}

export interface Shared {
    rev: number;
    room: string;
    /** Partida nº (revanche soma 1). */
    game: number;
    mode: DuelMode;
    speed: PlaybackSpeed;
    /** Time pronto: limite de cartas especiais (0, 3 ou null = livre). Nos drafts não vale. */
    specialLimit: SpecialLimit;
    /** Duração da partida (sem = normal: sala guardada antes da opção). */
    duration?: DuelDuration;
    /** Melhor de 3 (sem o campo = 1 jogo, como a sala de antes da opção). */
    bestOf?: 3;
    /** Jogos que já acabaram nesta série (o atual fica em `result`); sem o campo = jogo 1. */
    series?: DuelResult[];
    /** Beira da quadra (agência do técnico, experimento): a do host, pros dois. Sem o campo = desligado. */
    agency?: boolean;
    /**
     * Com o time do Time Ultimate (`mode: 'ready'` + este campo): cada um leva o time do UT do próprio save, sem limite
     * de especiais e sem evolução no meio da partida. Fica no 'ready' pra versão antiga ver um Time pronto com o aviso
     * de versão (um modo novo quebrava o lobby dela). Sem servidor conferindo as cartas nesta fase (só a receita).
     */
    ut?: true;
    /** Seed pública da sala (só decide quem abre a Disputa); os pacotes saem das seeds das rodadas. */
    seed: string;
    phase: 'lobby' | 'team' | 'draft' | 'preview' | 'match' | 'done';
    peers: Partial<Record<Role, Peer>>;
    ready: Record<Role, boolean>;
    /** Lacre (x[0] da corrente) de cada um, mandado junto com o "pronto". */
    commits: Partial<Record<Role, string>>;
    /** Segredos abertos das rodadas do draft (índice = rodada). */
    roundReveals: Record<Role, (string | null)[]>;
    /** Segredos abertos dos trechos da partida (índice = trecho, a partir de 1). */
    reveals: Record<Role, (string | null)[]>;
    teams: Partial<Record<Role, TeamSetup>>;
    draft?: DraftState;
    choice?: ChoiceState;
    /** Hora do apito inicial (relógio da sala). */
    kickoffAt?: number;
    log: StampedOrder[];
    speedAsk?: { by: Role; speed: PlaybackSpeed; until: number };
    halftime?: { until: number; ready: Record<Role, boolean> };
    secondHalf: boolean;
    /** Trocas do intervalo desfeitas (seq de cada um): saem do log e o mesmo seq não entra de novo. */
    voided?: Partial<Record<Role, number[]>>;
    /** Quem está travando a sala e desde quando (a espera do W.O.). */
    waitFor?: Role;
    waitSince?: number;
    segHash: Record<Role, Record<number, string>>;
    result?: DuelResult;
    rematch: Record<Role, boolean>;
    /** Lacre (x[0]) da partida seguinte, mandado junto com o pedido de revanche (a revanche pula o lobby). */
    rematchCommits?: Partial<Record<Role, string>>;
    /** Mercado entre os jogos do melhor de 3 de draft (`duelShop`): a mesma vitrine pros dois e o ₽ de cada um. */
    shop?: DuelShop;
}

const both = <T>(v: T): Record<Role, T> => ({ host: v, guest: v });

export function newShared(
    room: string,
    host: Peer,
    mode: DuelMode,
    speed: PlaybackSpeed,
    seed: string,
    specialLimit: SpecialLimit = DEFAULT_SPECIAL_LIMIT,
    duration: DuelDuration = 'normal',
    agency = false,
    bestOf: DuelBestOf = 1,
    ut = false,
): Shared {
    return {
        rev: 1,
        room,
        game: 1,
        mode,
        speed,
        specialLimit: SPECIAL_LIMITS.includes(specialLimit) ? specialLimit : DEFAULT_SPECIAL_LIMIT,
        duration: durationOf({ duration }),
        ...(bestOf === 3 ? { bestOf: 3 as const } : {}),
        ...(agency ? { agency: true } : {}),
        ...(ut ? { ut: true as const } : {}),
        seed,
        phase: 'lobby',
        peers: { host },
        ready: both(false),
        commits: {},
        roundReveals: { host: [], guest: [] },
        reveals: { host: [], guest: [] },
        teams: {},
        log: [],
        secondHalf: false,
        segHash: { host: {}, guest: {} },
        rematch: both(false),
    };
}

/** Configuração da prévia (o que vai lacrado): formação, tática e a ordem do elenco (5 titulares, depois o banco). */
export interface PreviewCfg {
    formation: FormationId;
    tactic: Tactic;
    order: string[];
    /** Instrução de escanteio e cobrador (null = o automático do motor). */
    corner?: CornerPlan;
    cornerTaker?: string | null;
    /** Capitão novo: só do 2º jogo em diante do melhor de 3 (`captainSwapOk`); sem o campo fica o do draft. */
    captain?: string | null;
    /** Compras no Mercado entre os jogos (`Shared.shop`), na ordem: a oferta e quem sai (Pokémon) ou quem segura (item). */
    buys?: DuelBuy[];
}

export type OrderBody =
    | { kind: 'tactic'; tactic: Tactic }
    | { kind: 'sub'; outUid: string; inUid: string }
    | { kind: 'corner'; corner: CornerPlan }
    | { kind: 'lineup'; formation: FormationId; order: string[] }
    // beira da quadra (só com `Shared.agency`)
    | { kind: 'timeout' }
    | { kind: 'flyGk'; on: boolean }
    | { kind: 'max'; q?: MaxGrade }
    | { kind: 'penalties'; order: string[] };

export type Intent =
    | { k: 'join'; peer: Peer }
    /** O "pronto" leva a regra de cartas especiais que a pessoa viu no lobby (o aperto de mão da regra). */
    | { k: 'ready'; ready: boolean; commit?: string; specialLimit?: SpecialLimit }
    | { k: 'roundReveal'; round: number; x: string }
    | { k: 'pick'; uid: string }
    | { k: 'seal'; round: number; seal: string }
    | { k: 'choiceSeal'; seal: string }
    /** Desfaz o "pronto" da escolha (time pronto e escalação): só o lacre que está lá e só antes de o outro lacrar. */
    | { k: 'choiceUnseal'; seal: string }
    | { k: 'choiceOpen'; value: unknown; salt: string }
    | { k: 'reveal'; seg: number; x: string; hash?: string }
    | { k: 'order'; order: OrderBody; tick: number; seq: number; ht?: boolean }
    /** Desfaz uma troca minha que ainda não entrou (a do intervalo, com o 2º tempo parado). */
    | { k: 'unorder'; seq: number }
    | { k: 'speed'; speed: PlaybackSpeed }
    | { k: 'speedAnswer'; yes: boolean }
    | { k: 'atHalftime' }
    /** Pronto do intervalo; `ready: false` desfaz (só enquanto o outro não deu pronto). Sem o campo = pronto. */
    | { k: 'htReady'; ready?: boolean }
    /** Apito final na tela de quem manda (o placar sai da partida que quem aplica simulou, nunca da mensagem). */
    | { k: 'ended' }
    | { k: 'claimWO' }
    | { k: 'rematch'; commit?: string }
    // só locais (quem aplica gera depois de conferir; nunca aceitas da rede)
    | { k: 'roundSeed'; round: number; seed: string }
    | { k: 'picksOpened'; cards: PokemonInstance[] };

/** Intenções que só quem aplica gera (depois de conferir os lacres): da rede, são ignoradas. */
export const LOCAL_ONLY = new Set<Intent['k']>(['roundSeed', 'picksOpened']);

/** O que quem aplica sabe na hora (relógio, presença e a partida que está rodando na tela dele). */
export interface Ctx {
    now: number;
    present: Record<Role, boolean>;
    /** Tick da partida na tela de quem aplica. */
    tick: number;
    /** Tick do intervalo na partida atual (troca no intervalo vale no tick seguinte). */
    htTick?: number;
    /** Seed nova pra revanche. */
    newSeed?: string;
    /** A tela de quem aplica parou no fim do último trecho aberto pelos dois (`holdTick` em seal.ts). */
    atHold?: boolean;
    /** Placar da partida que quem aplica simulou, só depois do apito final na tela dele (null = ainda não acabou). */
    final?: FinalScore | null;
}

export interface FinalScore {
    score: [number, number];
    shootout: [number, number] | null;
    winner: 0 | 1 | null;
}

/** Limite de cartas especiais da sala (sala guardada antes da regra existir fica no padrão). */
export const specialLimitOf = (s: Pick<Shared, 'specialLimit'>): SpecialLimit =>
    s.specialLimit === undefined ? DEFAULT_SPECIAL_LIMIT : s.specialLimit;

/**
 * Nomes do placar, da narração e do resultado: o clube de cada um; se os dois clubes têm o mesmo nome ("Pallet FC" x
 * "Pallet FC"), o nome do treinador (e, se até ele repete, o do convidado ganha um "2").
 */
export function duelNames(s: Pick<Shared, 'teams' | 'peers'>): [string, string] {
    const club = ROLES.map((r) => s.teams[r]?.name ?? s.peers[r]?.clubName ?? '');
    return sameName(club[0], club[1]) ? trainerNames(s) : [club[0], club[1]];
}

/**
 * Siglas do placar (no celular ele só mostra a sigla): a do clube de cada um; se repetem (dois "PAL" do clube
 * padrão), as dos nomes do placar e, se até elas repetem, a do convidado ganha um "2".
 */
export function duelTags(s: Pick<Shared, 'teams' | 'peers'>): [string, string] {
    const names = duelNames(s);
    const [a, b] = ROLES.map((r, i) => s.peers[r]?.clubTag || tagFromName(names[i]));
    if (a !== b) return [a, b];
    const [na, nb] = names.map(tagFromName);
    return na !== nb ? [na, nb] : [a, `${b.slice(0, 2)}2`];
}

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** Nome padrão de quem não escolheu nome (em qualquer idioma: o rival pode jogar em outro). */
const DEFAULT_TRAINER = (['pt', 'en'] as const).map((l) => dict(l).profile.trainer);
const isDefaultTrainer = (name: string) => !name.trim() || DEFAULT_TRAINER.some((d) => sameName(d, name));

/**
 * Nome de cada treinador nos textos ("Fulano venceu"). Quem ficou com o nome padrão ("Treinador") aparece pelo
 * nome do clube (dois "Treinador" viravam "Treinador" x "Treinador 2"); se ainda assim os dois repetem, o do
 * convidado ganha um "2".
 */
export function trainerNames(s: Pick<Shared, 'peers'>): [string, string] {
    const [host, guest] = ROLES.map((r) => {
        const p = s.peers[r];
        if (!p) return '';
        return isDefaultTrainer(p.name) && p.clubName.trim() ? p.clubName : p.name;
    });
    return [host, guest && sameName(host, guest) ? `${guest} 2` : guest];
}

export const versionsOk = (s: Shared) =>
    !!s.peers.host &&
    !!s.peers.guest &&
    s.peers.host.engine === s.peers.guest.engine &&
    s.peers.host.app === s.peers.guest.app;

// ------------------------------------------------------------------ draft

/** As 4 cartas da rodada da Disputa: função só da seed da rodada e do que já saiu. */
export function disputaOptions(roundSeed: string, round: number, taken: ReadonlySet<number>): PokemonInstance[] {
    const rng = new Rng(roundSeed, 'disputa');
    return round === 0 ? captainOptions(rng, taken, 4) : draftOptions(rng, round, taken, 4, [], DUEL_ROUNDS[round]);
}

/** As 3 cartas de "cada um com seus pacotes": seed da rodada + quem abre (cada um recebe um pacote diferente). */
export function packOptions(roundSeed: string, round: number, picks: PokemonInstance[], role: Role): PokemonInstance[] {
    const taken = new Set(picks.map((p) => p.speciesId));
    const rng = new Rng(roundSeed, `pacotes-${role}`);
    return round === 0 ? captainOptions(rng, taken, 3) : playerDraftOptions(rng, round, taken, DUEL_ROUNDS[round]);
}

/** Acabou o tempo: a carta de maior nota pra vaga. */
export function bestFor(options: PokemonInstance[], round: number): PokemonInstance {
    const need = DUEL_ROUNDS[round] ?? 'ANY';
    return options.reduce((b, o) => (slotRating(o, need) > slotRating(b, need) ? o : b));
}

export const pickMs = (round: number) => (round === 0 ? CAPTAIN_PICK_MS : PICK_MS);
/** Quem abre a Disputa sai da seed da sala; depois alterna a cada rodada. */
export const disputaFirst = (seed: string, round: number): Role =>
    (new Rng(seed, 'disputa-first').chance(0.5) ? 0 : 1) === round % 2 ? 'host' : 'guest';

/** O que vai lacrado em cada escolha de pacote (rodada + carta). */
export const packSealValue = (round: number, uid: string) => ({ round, uid });

/**
 * Escalação automática do fim do draft: os 5 que mais rendem nas vagas da formação (o capitão sempre começa) e o
 * resto no banco. O jogador ajusta na prévia de 30 s.
 */
export function autoLineup(picks: PokemonInstance[], formation: FormationId, captainUid: string | null) {
    const slots = formationOf(formation).slots;
    const r = picks.map((p) => slots.map((role) => slotRating(p, role)));
    let best: number[] = [];
    let bestSum = -1;
    const used = new Set<number>();
    const cur: number[] = [];
    const walk = (slot: number, sum: number) => {
        if (slot === slots.length) {
            const hasCaptain = !captainUid || cur.some((i) => picks[i].uid === captainUid);
            if (hasCaptain && sum > bestSum) {
                bestSum = sum;
                best = [...cur];
            }
            return;
        }
        for (let i = 0; i < picks.length; i++) {
            if (used.has(i)) continue;
            used.add(i);
            cur.push(i);
            walk(slot + 1, sum + r[i][slot]);
            cur.pop();
            used.delete(i);
        }
    };
    walk(0, 0);
    const lineup = best.map((i) => picks[i]);
    return { lineup, bench: picks.filter((_, i) => !best.includes(i)) };
}

function draftTeam(s: Shared, role: Role, picks: PokemonInstance[], formation = DEFAULT_FORMATION): TeamSetup {
    const peer = s.peers[role];
    const captainUid = picks[0]?.uid ?? null;
    return {
        name: peer?.clubName ?? role,
        ...autoLineup(picks, formation, captainUid),
        tactic: 'balanced',
        color: peer?.clubColor ?? 0x3a7bd5,
        formation,
        captainUid,
        manualSubs: true,
        corner: 'mixed',
        cornerTakerUid: null,
    };
}

/** Uids com o lado no fim: os dois times podem ter o mesmo Pokémon (mesmo pacote). */
export function tagTeam(team: TeamSetup, role: Role): TeamSetup {
    const suf = role === 'host' ? '~h' : '~g';
    const base = (uid: string) => uid.replace(/~[hg]$/, '');
    const tag = (p: PokemonInstance) => (p.uid.endsWith(suf) ? p : { ...p, uid: `${base(p.uid)}${suf}` });
    const lineup = team.lineup.map(tag);
    const bench = team.bench.map(tag);
    const find = (uid: string | null | undefined) =>
        uid ? ([...lineup, ...bench].find((p) => base(p.uid) === base(uid))?.uid ?? null) : null;
    return {
        ...team,
        lineup,
        bench,
        captainUid: find(team.captainUid),
        cornerTakerUid: find(team.cornerTakerUid),
        manualSubs: true,
    };
}

const TACTICS: Tactic[] = ['balanced', 'offensive', 'defensive', 'counter'];

/**
 * Melhor de 3, do 2º jogo em diante: a Escalação entre os jogos também troca o capitão (pedido do Davi, 20/11). No 1º
 * jogo e no duelo de 1 jogo o capitão é o do draft (ou do Meu time).
 */
export const captainSwapOk = (s: Pick<Shared, 'bestOf' | 'series'>) => bestOfOf(s) === 3 && (s.series?.length ?? 0) > 0;

// ------------------------------------------------------------------ Mercado entre os jogos

export interface DuelShop {
    offers: ShopOffer[];
    money: Record<Role, number>;
}
export interface DuelBuy {
    offer: number;
    uid: string;
}
/** ₽ de cada um por intervalo e o a mais de quem perdeu o jogo anterior. O que sobra não passa pro jogo seguinte. */
export const DUEL_SHOP_MONEY = 10;
export const DUEL_SHOP_LOSER = 3;

/**
 * Mercado do intervalo do melhor de 3 (Miguel, 07/12/2026): a vitrine do Mercado da Copa (2 Pokémon e 1 item; pacote e
 * Patrocínio não cabem num intervalo de 45 s), sorteada da seed da sala e do jogo: os dois veem as mesmas ofertas, sem
 * Pokémon que algum dos dois já tem. Só no Duelo de draft: o Time pronto e o do Time Ultimate jogam com o time do save.
 */
export function duelShop(s: Shared, game: number, last: DuelResult): DuelShop | undefined {
    if (bestOfOf(s) !== 3 || s.mode === 'ready' || s.ut || !s.teams.host || !s.teams.guest || last.desync) return;
    const team = ROLES.flatMap((r) => [...s.teams[r]!.lineup, ...s.teams[r]!.bench]);
    const offers = shopOffers({
        seed: `${s.seed}-duelo-${game}`,
        stage: Math.max(0, game - 2),
        reroll: 0,
        team,
        sponsors: [],
        eventType: null,
        captain: null,
    }).filter((o) => o.kind === 'pokemon' || o.kind === 'item');
    const money = (r: Role) => DUEL_SHOP_MONEY + (last.winner === other(r) ? DUEL_SHOP_LOSER : 0);
    return { offers, money: { host: money('host'), guest: money('guest') } };
}

/** A vitrine e o ₽ de um dos lados (nada = sem Mercado neste intervalo). */
export const shopOf = (s: Pick<Shared, 'shop'>, role: Role) =>
    s.shop ? { offers: s.shop.offers, money: s.shop.money[role] } : null;

/**
 * As compras no time, na ordem: Pokémon entra no lugar de quem sai (não o capitão nem uma espécie que já está no time),
 * item vai pra quem segura (troca o que ele tinha). Cada oferta uma vez, dentro do ₽. O time que sai passa pela mesma
 * conferência do Time pronto (`validarTimeDuelo`). `null` = compra que não vale.
 */
export function applyBuys(
    team: TeamSetup,
    shop: { offers: ShopOffer[]; money: number } | null,
    buys: unknown,
): TeamSetup | null {
    if (buys === undefined || (Array.isArray(buys) && !buys.length)) return team;
    if (!shop || !Array.isArray(buys) || buys.length > shop.offers.length) return null;
    let t = team;
    let spent = 0;
    const seen = new Set<number>();
    for (const b of buys as DuelBuy[]) {
        const o = Number.isInteger(b?.offer) ? shop.offers[b.offer] : undefined;
        const all = [...t.lineup, ...t.bench];
        if (!o || seen.has(b.offer) || !all.some((p) => p.uid === b.uid)) return null;
        seen.add(b.offer);
        spent += o.price;
        const put = (fn: (p: PokemonInstance) => PokemonInstance) => ({
            ...t,
            lineup: t.lineup.map((p) => (p.uid === b.uid ? fn(p) : p)),
            bench: t.bench.map((p) => (p.uid === b.uid ? fn(p) : p)),
        });
        if (o.kind === 'pokemon') {
            if (b.uid === t.captainUid || all.some((p) => p.speciesId === o.inst.speciesId)) return null;
            t = put(() => o.inst);
            if (t.cornerTakerUid === b.uid) t = { ...t, cornerTakerUid: null };
        } else if (o.kind === 'item') t = put((p) => ({ ...p, item: o.item }));
        else return null;
    }
    if (spent > shop.money || validarTimeDuelo(teamRecipe(t)).length) return null;
    return t;
}

/**
 * Aplica a prévia aberta (mesmo elenco, formação e tática válidas; o capitão pode começar no banco, como na copa). Com
 * o Mercado do intervalo (`shop`), as compras entram antes e o elenco já é o de depois delas.
 */
export function applyPreview(
    team0: TeamSetup,
    cfg: PreviewCfg,
    captainOk = false,
    shop: { offers: ShopOffer[]; money: number } | null = null,
): TeamSetup | null {
    if (!cfg || !FORMATIONS[cfg.formation] || !TACTICS.includes(cfg.tactic)) return null;
    const team = applyBuys(team0, shop, cfg.buys);
    if (!team) return null;
    const all = [...team.lineup, ...team.bench];
    if (!Array.isArray(cfg.order) || cfg.order.length !== all.length || new Set(cfg.order).size !== all.length)
        return null;
    const byUid = new Map(all.map((p) => [p.uid, p]));
    const order = cfg.order.map((u) => byUid.get(u));
    if (order.some((p) => !p)) return null;
    const lineup = order.slice(0, 5) as PokemonInstance[];
    if (cfg.corner !== undefined && !CORNER_PLANS.includes(cfg.corner)) return null;
    if (cfg.cornerTaker != null && !byUid.has(cfg.cornerTaker)) return null;
    if (cfg.captain != null && (!captainOk || !byUid.has(cfg.captain))) return null;
    return {
        ...team,
        formation: cfg.formation,
        tactic: cfg.tactic,
        lineup,
        bench: order.slice(5) as PokemonInstance[],
        corner: cfg.corner ?? team.corner ?? 'mixed',
        cornerTakerUid: cfg.cornerTaker ?? null,
        captainUid: cfg.captain ?? team.captainUid,
    };
}

// ------------------------------------------------------------------ ordens

/** Quem do time está em quadra depois das trocas do log. */
export function onFieldAfter(team: TeamSetup, log: StampedOrder[], side: 0 | 1): string[] {
    const field = team.lineup.map((p) => p.uid);
    for (const o of log) {
        if (o.team !== side || !isSubOrder(o)) continue;
        const i = field.indexOf(o.outUid);
        if (i >= 0) field[i] = o.inUid;
    }
    return field;
}

/** Os dois hashes do trecho saíram do mesmo número de ordens (o prefixo antes do ":"). */
const sameInputs = (a: string, b: string) => a.slice(0, a.indexOf(':') + 1) === b.slice(0, b.indexOf(':') + 1);

/** As duas telas mandaram hashes diferentes do trecho k, feitos com as mesmas ordens. */
const segMismatch = (h: Shared['segHash'], k: number) => {
    const a = h.host[k];
    const b = h.guest[k];
    return !!a && !!b && a !== b && sameInputs(a, b);
};

/**
 * Carimba a ordem com o tick: `max(tick dos dois) + leadTicks` (no intervalo, o tick seguinte a ele), sempre depois
 * da última do log. O número (`seq`) é de quem deu a ordem: repetida não entra de novo. Tática, escanteio e prancheta
 * sem limite; as trocas, até acabar o banco.
 */
export function stampOrder(
    s: Shared,
    by: Role,
    i: Extract<Intent, { k: 'order' }>,
    ctx: Pick<Ctx, 'tick' | 'htTick'>,
): StampedOrder | null {
    const side = SIDE[by];
    const team = s.teams[by];
    if (!team || !Number.isInteger(i.seq) || i.seq < 1 || !i.order) return null;
    const mine = s.log.filter((o) => o.team === side);
    if (mine.some((o) => o.seq >= i.seq) || s.voided?.[by]?.includes(i.seq)) return null;
    if (i.order.kind === 'tactic') {
        const tactics = mine.filter((o) => isTacticOrder(o)) as TacticChange[];
        const current = tactics.at(-1)?.tactic ?? team.tactic;
        if (current === i.order.tactic) return null;
    } else if (i.order.kind === 'corner') {
        const corners = mine.filter((o) => isCornerOrder(o)) as CornerOrder[];
        const current = corners.at(-1)?.corner ?? team.corner ?? 'mixed';
        if (current === i.order.corner) return null;
    } else if (i.order.kind === 'sub') {
        const subs = mine.filter(isSubStamped);
        const field = onFieldAfter(team, s.log, side);
        const usedIn = new Set(subs.map((o) => o.inUid));
        const { outUid, inUid } = i.order;
        if (subs.length >= team.bench.length) return null;
        if (!field.includes(outUid) || usedIn.has(inUid) || !team.bench.some((p) => p.uid === inUid)) return null;
    } else if (i.order.kind === 'lineup') {
        // prancheta sem limite: só quem está em quadra (quem sai numa troca do log vale como quem entra)
        const order: unknown = i.order.order;
        if (!Array.isArray(order) || !order.every((u) => typeof u === 'string')) return null;
        const field = onFieldAfter(team, s.log, side);
        const resolved = order.map((u: string) => {
            for (const o of s.log) if (o.team === side && isSubOrder(o) && o.outUid === u) u = o.inUid;
            return u;
        });
        if (resolved.length !== field.length || !field.every((u) => resolved.includes(u))) return null;
    } else if (!stampAgency(s, team, i.order)) return null;
    // "do intervalo" só até o 2º tempo começar: a que chega depois do apito vale como ordem ao vivo (no tick do
    // intervalo ela ficaria no passado das duas telas)
    const base =
        i.ht && ctx.htTick !== undefined && !s.secondHalf
            ? ctx.htTick + 1
            : Math.ceil(Math.max(ctx.tick, Number(i.tick) || 0)) + leadTicks(s.speed, duelPace(s));
    const tick = Math.max(base, (s.log.at(-1)?.tick ?? 0) + 1);
    const o = i.order;
    const agency = agencyStamp(o, tick, side, i.seq);
    const out: StampedOrder = agency
        ? agency
        : o.kind === 'tactic'
          ? { tick, team: side, tactic: o.tactic, seq: i.seq }
          : o.kind === 'corner'
            ? { tick, team: side, kind: 'corner', corner: o.corner, seq: i.seq }
            : o.kind === 'lineup'
              ? { tick, team: side, kind: 'lineup', formation: o.formation, order: [...o.order], seq: i.seq }
              : {
                    tick,
                    team: side,
                    kind: 'sub',
                    outUid: (o as SubOrder).outUid,
                    inUid: (o as SubOrder).inUid,
                    seq: i.seq,
                };
    // a mesma regra que o motor usa pra aceitar a ordem na agenda
    return validOrder(out) ? out : null;
}

/**
 * Ordem da beira da quadra: só com o experimento ligado na sala, e com o que dá pra conferir pelo log (pênaltis só com
 * quem é do time). O resto (barra cheia, tempo já pedido) o motor confere nos dois lados. O grito saiu (21/10/2026):
 * pedido de grito de uma tela antiga cai no `default` e não entra.
 */
function stampAgency(s: Shared, team: TeamSetup, o: OrderBody): boolean {
    if (!s.agency) return false;
    switch (o.kind) {
        case 'flyGk':
            return typeof o.on === 'boolean';
        case 'timeout':
        case 'max':
            return true;
        case 'penalties': {
            const uids = new Set([...team.lineup, ...team.bench].map((p) => p.uid));
            return Array.isArray(o.order) && o.order.length <= 12 && o.order.every((u) => uids.has(u));
        }
        default:
            return false;
    }
}

function agencyStamp(o: OrderBody, tick: number, team: 0 | 1, seq: number): StampedOrder | null {
    switch (o.kind) {
        case 'timeout':
            return { tick, team, seq, kind: 'timeout' };
        case 'flyGk':
            return { tick, team, seq, kind: 'flyGk', on: o.on };
        case 'max':
            return o.q === undefined ? { tick, team, seq, kind: 'max' } : { tick, team, seq, kind: 'max', q: o.q };
        case 'penalties':
            return { tick, team, seq, kind: 'penalties', order: [...o.order] };
        default:
            return null;
    }
}

/** Intervalo parado esperando os dois (ainda dá pra trocar, desfazer troca e tirar o pronto). */
export const htOpen = (s: Shared) => s.phase === 'match' && !s.result && !!s.halftime && !s.secondHalf;

/**
 * Troca minha que dá pra desfazer: ainda não aconteceu na tela (marcada depois do apito do intervalo, com a partida
 * parada nele) e eu ainda não dei pronto.
 */
export function canUnorder(s: Shared, by: Role, seq: number, htTick: number | undefined): boolean {
    if (!htOpen(s) || htTick === undefined || s.halftime!.ready[by]) return false;
    const o = s.log.find((x) => x.team === SIDE[by] && x.seq === seq);
    return !!o && isSubOrder(o) && o.tick > htTick;
}

/**
 * Quantas mudanças o log já teve (só sobe): cada ordem nova soma 1 e cada troca desfeita também (sai do log, -1, e
 * entra nas desfeitas, +2). A tela resimula quando ele muda.
 */
export const logVersion = (s: Pick<Shared, 'log' | 'voided'>) =>
    s.log.length + 2 * ((s.voided?.host?.length ?? 0) + (s.voided?.guest?.length ?? 0));

/** As ordens na ordem do motor: (tick, time, seq). */
export const ordersOf = (log: StampedOrder[]): MatchOrder[] =>
    [...log].sort((a, b) => a.tick - b.tick || a.team - b.team || a.seq - b.seq);

// ------------------------------------------------------------------ reducer

function startPlay(s: Shared, now: number): Shared {
    return {
        ...s,
        phase: 'match',
        choice: undefined,
        teams: { host: tagTeam(s.teams.host!, 'host'), guest: tagTeam(s.teams.guest!, 'guest') },
        kickoffAt: now + KICKOFF_MS,
        log: [],
        reveals: { host: [], guest: [] },
        segHash: { host: {}, guest: {} },
        halftime: undefined,
        secondHalf: false,
        voided: undefined,
        shop: undefined,
        speedAsk: undefined,
        waitFor: undefined,
        waitSince: undefined,
        result: undefined,
    };
}

export interface SeriesView {
    bestOf: DuelBestOf;
    /** Jogo da série (1, 2, 3). */
    game: number;
    /** Jogos que acabaram (o atual entra quando a fase é `done`), com os anulados. */
    games: DuelResult[];
    /** Os que valem (sem os anulados, que são jogados de novo). */
    played: DuelResult[];
    wins: Record<Role, number>;
    over: boolean;
    /** Quem levou a série (null = ainda não acabou, anulada ou empate). */
    winner: Role | null;
}

/**
 * Placar da série. Acaba com 2 vitórias ou W.O. (vale pra quem ficou, inclusive quem não volta pro próximo jogo).
 * Partida anulada não conta: o mesmo jogo é jogado de novo (lacres novos). Empate não acontece (mata-mata), mas se
 * acontecer o jogo não conta pra ninguém e a série para no 3º.
 */
export function seriesOf(s: Pick<Shared, 'bestOf' | 'series' | 'result' | 'phase'>): SeriesView {
    const bestOf = bestOfOf(s);
    const past = s.series ?? [];
    const games = [...past, ...(s.phase === 'done' && s.result ? [s.result] : [])];
    // jogo anulado não conta: é jogado de novo (Miguel, 21/10/2026)
    const played = games.filter((g) => !g.desync);
    const wins = both(0);
    for (const g of played) if (g.winner) wins[g.winner]++;
    const last = games.at(-1);
    const need = Math.ceil(bestOf / 2);
    const over =
        !!last &&
        (bestOf === 1 ||
            (!last.desync && (!!last.wo || played.length >= bestOf || ROLES.some((r) => wins[r] >= need))));
    const lead: Role | null = wins.host > wins.guest ? 'host' : wins.guest > wins.host ? 'guest' : null;
    const winner = !over || !last || last.desync ? null : last.wo ? last.winner : lead;
    return { bestOf, game: past.filter((g) => !g.desync).length + 1, games, played, wins, over, winner };
}

/** O que entra no histórico de quem é `role` (o seu lado primeiro): o jogo, ou a série inteira no melhor de 3. */
export function duelOutcome(s: Pick<Shared, 'bestOf' | 'series' | 'result' | 'phase'>, role: Role) {
    const r = s.result!;
    const mine = <T>(p: [T, T]): [T, T] => (role === 'host' ? [p[0], p[1]] : [p[1], p[0]]);
    const series = seriesOf(s);
    // na série, o anulado é jogado de novo: só a sala de 1 jogo termina anulada
    const void_ = !!r.desync;
    const winner = series.bestOf === 3 ? series.winner : r.winner;
    const result: 'win' | 'loss' | 'draw' | 'void' = void_
        ? 'void'
        : winner === role
          ? 'win'
          : winner
            ? 'loss'
            : 'draw';
    if (series.bestOf === 1)
        return { score: mine(r.score), shootout: r.shootout ? mine(r.shootout) : null, result, wo: r.wo };
    return {
        score: [series.wins[role], series.wins[other(role)]] as [number, number],
        shootout: null,
        result,
        wo: r.wo,
        bestOf: 3 as const,
        games: series.played.map((g) => mine(g.score)),
    };
}

/** Próximo jogo da série: partida nova (lacres novos), os mesmos times e direto pra escalação lacrada. */
function nextSeriesGame(s: Shared, commits: Record<Role, string>, now: number): Shared {
    return {
        ...newShared(
            s.room,
            s.peers.host!,
            s.mode,
            s.speed,
            s.seed,
            specialLimitOf(s),
            durationOf(s),
            !!s.agency,
            3,
            !!s.ut,
        ),
        peers: s.peers,
        game: s.game + 1,
        series: [...(s.series ?? []), s.result!],
        ready: both(true),
        commits,
        phase: 'preview',
        teams: { host: s.teams.host, guest: s.teams.guest },
        shop: duelShop(s, (s.series?.length ?? 0) + 2, s.result!),
        choice: emptyChoice(now + INTERVAL_MS),
    };
}

/** Problemas do time que chegou na escolha (vazio = vale): o do UT tem o Treino e não tem limite de especiais. */
export const teamProblems = (s: Pick<Shared, 'ut' | 'specialLimit'>, value: unknown) =>
    s.ut ? validarTimeDuelo(value, null, TRAIN_STEPS) : validarTimeDuelo(value, specialLimitOf(s));

/** Receita do time do UT pro Duelo: a barra de evolução fica de fora (quem recebe zera, como no UT). */
export const utRecipe = (t: TeamSetup): DuelTeamRecipe => {
    const r = teamRecipe(t);
    const strip = (m: DuelMonRecipe): DuelMonRecipe => ({ ...m, evo: undefined });
    return { ...r, lineup: r.lineup.map(strip), bench: r.bench.map(strip) };
};

const noMidEvo = (ps: PokemonInstance[]) => ps.map((p) => ({ ...p, evo: NO_MID_EVO }));

/** Os dois deram pronto na escolha (time pronto / escalação): a fase já vai andar, não dá mais pra desfazer. */
export const bothSealed = (s: Pick<Shared, 'choice'>) => !!s.choice && ROLES.every((r) => s.choice!.seal[r]);

const emptyChoice = (until?: number): ChoiceState => ({ seal: both(null), opened: both(false), until });

function startDraftOrTeam(s: Shared, now: number): Shared {
    if (s.mode === 'ready') return { ...s, phase: 'team', teams: {}, choice: emptyChoice() };
    return {
        ...s,
        phase: 'draft',
        teams: {},
        roundReveals: { host: [], guest: [] },
        draft: {
            round: 0,
            since: now,
            seeds: [],
            turn: null,
            options: [],
            burned: [],
            picks: { host: [], guest: [] },
            seals: { host: [], guest: [] },
            deadline: both(0),
        },
    };
}

function toPreview(s: Shared, now: number): Shared {
    const d = s.draft!;
    return {
        ...s,
        phase: 'preview',
        teams: { host: draftTeam(s, 'host', d.picks.host), guest: draftTeam(s, 'guest', d.picks.guest) },
        choice: emptyChoice(now + PREVIEW_MS),
    };
}

/** Rodada nova: espera os dois abrirem o segredo dela (a seed sai disso). */
function nextRound(s: Shared, d: DraftState, now: number): Shared {
    const round = d.round + 1;
    const draft: DraftState = { ...d, round, since: now, turn: null, options: [], deadline: both(0) };
    if (round < DRAFT_PICKS || s.mode === 'pacotes') return { ...s, draft };
    return toPreview({ ...s, draft }, now);
}

function applyPick(s: Shared, by: Role, uid: string, now: number): Shared {
    const d = s.draft;
    if (!d || s.phase !== 'draft' || s.mode !== 'disputa' || d.turn !== by) return s;
    const card = d.options.find((o) => o.uid === uid);
    if (!card) return s;
    const picks = { ...d.picks, [by]: [...d.picks[by], card] };
    const rest = d.options.filter((o) => o.uid !== uid);
    if (by === disputaFirst(s.seed, d.round))
        return {
            ...s,
            draft: { ...d, picks, options: rest, turn: other(by), deadline: both(now + pickMs(d.round)) },
        };
    // as 2 que sobram queimam
    return nextRound(s, { ...d, picks, burned: [...d.burned, ...rest.map((o) => o.speciesId)] }, now);
}

function applyChoice(s: Shared, by: Role, value: unknown, now: number): Shared {
    const c = s.choice;
    if (!c || c.opened[by] || !c.seal[by] || c.seal[by] === '-' || !ROLES.every((r) => c.seal[r])) return s;
    let team: TeamSetup | null = null;
    if (s.phase === 'team') {
        if (teamProblems(s, value).length) return s;
        team = teamFromRecipe(value as DuelTeamRecipe, '');
        if (s.ut) team = { ...team, lineup: noMidEvo(team.lineup), bench: noMidEvo(team.bench) };
    } else if (s.phase === 'preview' && s.teams[by])
        team = applyPreview(s.teams[by]!, value as PreviewCfg, captainSwapOk(s), shopOf(s, by));
    if (!team) return s;
    const choice = { ...c, opened: { ...c.opened, [by]: true } };
    const next = { ...s, choice, teams: { ...s.teams, [by]: team } };
    if (!ROLES.every((r) => choice.opened[r] || choice.seal[r] === '-')) return next;
    // time pronto: os dois times abertos vão pra mesma escalação lacrada dos drafts (30 s vendo o rival)
    return s.phase === 'team'
        ? { ...next, phase: 'preview', choice: emptyChoice(now + PREVIEW_MS) }
        : startPlay(next, now);
}

/** Aplica uma intenção de `by`. Devolve o mesmo objeto quando não vale (sem subir `rev`). */
export function reduce(s: Shared, i: Intent, by: Role, ctx: Ctx): Shared {
    const next = apply(s, i, by, ctx);
    return next === s ? s : { ...next, rev: s.rev + 1 };
}

const isHex64 = (v: unknown) => typeof v === 'string' && /^[0-9a-f]{64}$/.test(v);

function apply(s: Shared, i: Intent, by: Role, ctx: Ctx): Shared {
    const { now } = ctx;
    if (!i || typeof i !== 'object') return s;
    switch (i.k) {
        case 'join': {
            const cur = s.peers[by];
            if (!i.peer || (cur && cur.id !== i.peer.id)) return s;
            // o mesmo perfil de novo (hello repetido) não é estado novo: o jogo antigo, que não entende o patch, pede
            // hello a cada relógio com rev maior e ficaria num vaivém de rev sem nunca ver o aviso de versão
            if (cur && JSON.stringify(cur) === JSON.stringify(i.peer)) return s;
            return { ...s, peers: { ...s.peers, [by]: i.peer } };
        }
        case 'ready': {
            if (s.phase !== 'lobby') return s;
            if (i.ready && !isHex64(i.commit)) return s;
            // pronto com outra regra na tela (a sala mudou ou o jogo é outro): não vale
            if (i.ready && (i.specialLimit ?? null) !== specialLimitOf(s)) return s;
            const ready = { ...s.ready, [by]: !!i.ready };
            const commits = { ...s.commits, [by]: i.ready ? i.commit : undefined };
            const next = { ...s, ready, commits };
            return ready.host && ready.guest && versionsOk(next) ? startDraftOrTeam(next, now) : next;
        }
        case 'roundReveal': {
            const d = s.draft;
            if (s.phase !== 'draft' || !d || i.round !== d.round || s.roundReveals[by][i.round] || !isHex64(i.x))
                return s;
            const mine = [...s.roundReveals[by]];
            mine[i.round] = i.x;
            return { ...s, roundReveals: { ...s.roundReveals, [by]: mine } };
        }
        case 'roundSeed': {
            const d = s.draft;
            if (s.phase !== 'draft' || !d || i.round !== d.round || d.seeds[i.round]) return s;
            const seeds = [...d.seeds];
            seeds[i.round] = i.seed;
            const deadline = both(now + pickMs(d.round));
            if (s.mode === 'pacotes') return { ...s, draft: { ...d, seeds, deadline } };
            const taken = new Set([...d.burned, ...[...d.picks.host, ...d.picks.guest].map((p) => p.speciesId)]);
            return {
                ...s,
                draft: {
                    ...d,
                    seeds,
                    deadline,
                    options: disputaOptions(i.seed, d.round, taken),
                    turn: disputaFirst(s.seed, d.round),
                },
            };
        }
        case 'pick':
            return applyPick(s, by, i.uid, now);
        case 'seal': {
            const d = s.draft;
            if (s.mode !== 'pacotes' || s.phase !== 'draft' || !d || i.round !== d.round || !d.seeds[d.round]) return s;
            if (d.seals[by][d.round] || !isHex64(i.seal)) return s;
            const seals = { ...d.seals, [by]: [...d.seals[by]] };
            seals[by][d.round] = i.seal;
            const draft = { ...d, seals };
            return ROLES.every((r) => seals[r][d.round]) ? nextRound(s, draft, now) : { ...s, draft };
        }
        case 'picksOpened': {
            const d = s.draft;
            if (s.mode !== 'pacotes' || !d || d.round < DRAFT_PICKS || d.picks[by].length) return s;
            if (!Array.isArray(i.cards) || i.cards.length !== DRAFT_PICKS) return s;
            const draft = { ...d, picks: { ...d.picks, [by]: i.cards } };
            const next = { ...s, draft };
            return ROLES.every((r) => draft.picks[r].length) ? toPreview(next, now) : next;
        }
        case 'choiceSeal': {
            const c = s.choice;
            if (!c || (s.phase !== 'team' && s.phase !== 'preview') || c.seal[by] || !isHex64(i.seal)) return s;
            return { ...s, choice: { ...c, seal: { ...c.seal, [by]: i.seal } } };
        }
        case 'choiceUnseal': {
            const c = s.choice;
            if (!c || (s.phase !== 'team' && s.phase !== 'preview') || c.opened[by]) return s;
            // só o lacre que está lá (reenvio velho não tira um lacre novo) e só antes de o outro lacrar: com os
            // dois lacrados a fase já andou. Na escalação, depois do tempo acabar também não (vale o que está lá)
            if (!isHex64(i.seal) || c.seal[by] !== i.seal || c.seal[other(by)]) return s;
            if (s.phase === 'preview' && c.until !== undefined && now >= c.until) return s;
            return { ...s, choice: { ...c, seal: { ...c.seal, [by]: null } } };
        }
        case 'choiceOpen':
            return applyChoice(s, by, i.value, now);
        case 'reveal': {
            if (s.phase !== 'match' || !Number.isInteger(i.seg) || i.seg < 0 || !isHex64(i.x)) return s;
            const mine = [...s.reveals[by]];
            if (mine[i.seg] === i.x && (!i.hash || s.segHash[by][i.seg] === i.hash)) return s;
            mine[i.seg] = i.x;
            const segHash = i.hash ? { ...s.segHash, [by]: { ...s.segHash[by], [i.seg]: i.hash } } : s.segHash;
            const next = { ...s, reveals: { ...s.reveals, [by]: mine }, segHash };
            // as duas telas se separaram: anula em vez de seguir com placares diferentes. O hash vem como
            // "<ordens antes da divisa>:<hash>": com números diferentes uma das telas ainda não tem a ordem (ela
            // refaz). Só anula com 2 trechos SEGUIDOS diferentes: um hash errado sozinho (ou inventado) não anula
            const k = i.seg;
            if (i.hash && segMismatch(segHash, k) && (segMismatch(segHash, k - 1) || segMismatch(segHash, k + 1)))
                return {
                    ...next,
                    phase: 'done',
                    result: { score: [0, 0], shootout: null, winner: null, desync: true },
                };
            return next;
        }
        case 'order': {
            if (s.phase !== 'match' || s.result) return s;
            const o = stampOrder(s, by, i, ctx);
            return o ? { ...s, log: [...s.log, o] } : s;
        }
        case 'unorder': {
            if (!Number.isInteger(i.seq) || !canUnorder(s, by, i.seq, ctx.htTick)) return s;
            const side = SIDE[by];
            return {
                ...s,
                log: s.log.filter((o) => !(o.team === side && o.seq === i.seq)),
                voided: { ...s.voided, [by]: [...(s.voided?.[by] ?? []), i.seq] },
            };
        }
        case 'speed': {
            if (s.phase !== 'match' || s.speedAsk || i.speed === s.speed || !DUEL_SPEEDS.includes(i.speed)) return s;
            // o outro fora da sala não tem como aceitar: fica como está
            if (!ctx.present[other(by)]) return s;
            return { ...s, speedAsk: { by, speed: i.speed, until: now + SPEED_ASK_MS } };
        }
        case 'speedAnswer': {
            if (!s.speedAsk || s.speedAsk.by === by) return s;
            return { ...s, speed: i.yes ? s.speedAsk.speed : s.speed, speedAsk: undefined };
        }
        case 'atHalftime': {
            if (s.phase !== 'match' || s.halftime) return s;
            return { ...s, halftime: { until: now + HALFTIME_MS, ready: both(false) } };
        }
        case 'htReady': {
            if (!htOpen(s)) return s;
            const ht = s.halftime!;
            const ready = i.ready !== false;
            if (ht.ready[by] === ready) return s;
            // desfazer só enquanto o outro não deu pronto (com os dois prontos o 2º tempo já vai começar)
            if (!ready && ht.ready[other(by)]) return s;
            return { ...s, halftime: { ...ht, ready: { ...ht.ready, [by]: ready } } };
        }
        case 'ended': {
            // o placar é o da partida que quem aplica simulou, e só depois do apito final na tela dele
            const f = ctx.final;
            if (s.phase !== 'match' || s.result || !f) return s;
            const winner = f.winner === null ? null : f.winner === 0 ? 'host' : 'guest';
            return {
                ...s,
                phase: 'done',
                result: { score: [f.score[0], f.score[1]], shootout: f.shootout, winner },
            };
        }
        case 'claimWO': {
            if (!canClaimWO(s, by, now)) return s;
            const wo: DuelResult = { score: [0, 0], shootout: null, winner: by, wo: true };
            // entre um jogo e outro: o jogo que acabou vai pra série e o W.O. fecha a série pra quem ficou
            if (s.phase === 'done')
                return { ...s, series: [...(s.series ?? []), s.result!], result: wo, waitFor: undefined };
            return { ...s, phase: 'done', result: wo };
        }
        case 'rematch': {
            if (s.phase !== 'done') return s;
            const rematch = { ...s.rematch, [by]: true };
            const commits = { ...s.rematchCommits, [by]: isHex64(i.commit) ? i.commit : undefined };
            if (!(rematch.host && rematch.guest)) return { ...s, rematch, rematchCommits: commits };
            // série aberta: o "de novo" é o próximo jogo, com o mesmo time (sem lacre ou com versões diferentes cai
            // na revanche de sempre: volta pro lobby e a série recomeça)
            if (
                !seriesOf(s).over &&
                isHex64(commits.host) &&
                isHex64(commits.guest) &&
                versionsOk(s) &&
                s.teams.host &&
                s.teams.guest
            )
                return nextSeriesGame(s, { host: commits.host!, guest: commits.guest! }, now);
            const fresh: Shared = {
                ...newShared(
                    s.room,
                    s.peers.host!,
                    s.mode,
                    s.speed,
                    ctx.newSeed ?? `${s.seed}-r`,
                    specialLimitOf(s),
                    durationOf(s),
                    !!s.agency,
                    bestOfOf(s),
                    !!s.ut,
                ),
                peers: s.peers,
                game: s.game + 1,
            };
            // revanche de um toque: mesmo modo, os dois já mandaram o lacre da partida nova, direto pro draft/time.
            // Sem lacre (versão antiga) ou com versões diferentes: volta pro lobby, como antes
            if (!isHex64(commits.host) || !isHex64(commits.guest) || !versionsOk(fresh)) return fresh;
            return startDraftOrTeam(
                { ...fresh, ready: both(true), commits: { host: commits.host, guest: commits.guest } },
                now,
            );
        }
    }
    return s;
}

/** O que identifica um time (uid sem o lado, espécie, golpes, item, formação, tática e capitão). */
function teamKey(t: TeamSetup | undefined): string {
    if (!t) return '';
    const base = (uid: string | null | undefined) => (uid ?? '').replace(/~[hg]$/, '');
    const mon = (p: PokemonInstance) => [base(p.uid), p.speciesId, p.moves.join('/'), p.item ?? ''].join(':');
    return JSON.stringify([t.lineup.map(mon), t.bench.map(mon), t.formation ?? '', t.tactic, base(t.captainUid)]);
}

/**
 * O host volta (recarregou a página, ficou em segundo plano, caiu) e o convidado, que aplicou as regras enquanto ele
 * estava fora, manda o estado. O host só fica com ele se nada do que é do host mudou: lacre, segredos abertos,
 * hashes, ordens e time do host. Resultado novo só se for W.O. do convidado depois de o host ficar fora o tempo da
 * espera (`awayMs`, medido pelo próprio host). Fora disso o host segue com o dele, e o convidado manda de novo o que
 * fez (as intenções se repetem sozinhas).
 */
export function acceptTakeover(cur: Shared, next: Shared, awayMs: number): boolean {
    if (!next?.peers || !next.reveals || !next.roundReveals || !next.segHash || !Array.isArray(next.log)) return false;
    if (next.room !== cur.room || next.rev <= cur.rev || next.peers.host?.id !== cur.peers.host?.id) return false;
    const same = next.game === cur.game;
    // próximo jogo da série: o time do host vem junto, e tem que ser o mesmo
    const seriesNext =
        bestOfOf(cur) === 3 &&
        bestOfOf(next) === 3 &&
        !seriesOf(cur).over &&
        JSON.stringify(next.series ?? []) === JSON.stringify([...(cur.series ?? []), cur.result]);
    // revanche sem o host: só se ele já tinha pedido (e com o lacre que ele mandou)
    const rematchOk =
        next.game === cur.game + 1 &&
        cur.phase === 'done' &&
        cur.rematch.host &&
        next.commits?.host === cur.rematchCommits?.host;
    if (!same && !rematchOk) return false;
    const hostOrders = (s: Shared) => JSON.stringify(s.log.filter((o) => o.team === 0));
    const hostHashes = (s: Shared) => JSON.stringify(s.segHash.host ?? {});
    if (same) {
        if (next.commits?.host !== cur.commits.host) return false;
        // as regras da sala são do host: o convidado não liga nem desliga o experimento nem troca a duração
        if (!!next.agency !== !!cur.agency || durationOf(next) !== durationOf(cur)) return false;
        // W.O. da série entre um jogo e outro (o host não voltou pro próximo jogo): o jogo que acabou vai pra série
        const seriesWo =
            cur.phase === 'done' &&
            !!cur.result &&
            !seriesOf(cur).over &&
            !!next.result?.wo &&
            JSON.stringify(next.series) === JSON.stringify([...(cur.series ?? []), cur.result]);
        if (bestOfOf(next) !== bestOfOf(cur)) return false;
        if (!seriesWo && JSON.stringify(next.series) !== JSON.stringify(cur.series)) return false;
        if (next.reveals.host.some((x, k) => x && x !== cur.reveals.host[k])) return false;
        if (next.roundReveals.host.some((x, r) => x && x !== cur.roundReveals.host[r])) return false;
        if (hostOrders(next) !== hostOrders(cur) || hostHashes(next) !== hostHashes(cur)) return false;
        if (JSON.stringify(next.voided?.host ?? []) !== JSON.stringify(cur.voided?.host ?? [])) return false;
        // o time do host só muda pelas escolhas dele: não pode mudar nem aparecer enquanto ele estava fora
        if (teamKey(next.teams.host) !== teamKey(cur.teams.host)) return false;
        // no lobby a partida só começa com o "pronto" do host
        if (cur.phase === 'lobby' && next.phase !== 'lobby' && !cur.ready.host) return false;
        if (cur.result && !seriesWo) return JSON.stringify(next.result) === JSON.stringify(cur.result);
    } else if (
        (next.teams.host && !(seriesNext && teamKey(next.teams.host) === teamKey(cur.teams.host))) ||
        next.log.some((o) => o.team === 0) ||
        Object.keys(next.segHash.host ?? {}).length
    )
        return false;
    const r = next.result;
    return !r || (!!r.wo && r.winner === 'guest' && awayMs >= WO_WAIT_MS - GRACE_MS);
}

/** Quem ficou pode encerrar por W.O.: o outro está travando a sala há pelo menos `WO_WAIT_MS`. */
/** Resultado de um jogo da série que não decide (o próximo jogo ainda vem). */
export const betweenGames = (s: Shared) => s.phase === 'done' && !!s.result && !seriesOf(s).over;

export const canClaimWO = (s: Shared, by: Role, now: number) =>
    s.phase !== 'lobby' &&
    (s.phase !== 'done' || betweenGames(s)) &&
    s.waitFor === other(by) &&
    s.waitSince !== undefined &&
    now - s.waitSince >= WO_WAIT_MS;

/**
 * Quem está travando a sala agora (null = ninguém): não abriu o segredo da rodada ou do trecho, não lacrou a escolha
 * no prazo ou não abriu o lacre depois que os dois lacraram. Só tempo esgotado conta: mensagem estranha não.
 */
export function blocker(s: Shared, ctx: Pick<Ctx, 'now' | 'atHold'>): Role | null {
    const { now } = ctx;
    const one = (missing: Role[]) => (missing.length === 1 ? missing[0] : null);
    if (s.phase === 'draft' && s.draft) {
        const d = s.draft;
        if (now < d.since + GRACE_MS) return null;
        if (d.round >= DRAFT_PICKS) return one(ROLES.filter((r) => !d.picks[r].length));
        if (!d.seeds[d.round]) return one(ROLES.filter((r) => !s.roundReveals[r][d.round]));
        if (s.mode === 'pacotes')
            return one(ROLES.filter((r) => !d.seals[r][d.round] && now >= d.deadline[r] + GRACE_MS));
        return null;
    }
    if ((s.phase === 'team' || s.phase === 'preview') && s.choice) {
        const c = s.choice;
        if (!ROLES.every((r) => c.seal[r])) return null;
        if (s.phase === 'preview' && now < (c.until ?? 0) + GRACE_MS) return null;
        return one(ROLES.filter((r) => c.seal[r] !== '-' && !c.opened[r]));
    }
    // entre um jogo e outro da série: trava quem não pediu o próximo jogo depois que o outro pediu
    if (s.phase === 'done' && betweenGames(s)) return one(ROLES.filter((r) => !s.rematch[r] && s.rematch[other(r)]));
    if (s.phase === 'match' && !s.result) {
        const opened = openedSegments(s.reveals.host, s.reveals.guest);
        // antes do apito ninguém trava; parado no fim do último trecho aberto, trava quem não abriu o seguinte
        const stuck = now >= (s.kickoffAt ?? 0) + GRACE_MS && (opened === 0 || !!ctx.atHold);
        return stuck ? one(ROLES.filter((r) => !s.reveals[r][opened])) : null;
    }
    return null;
}

/**
 * Prazos (quem aplica chama a cada meio segundo): carta de maior nota quando o tempo da Disputa acaba, prévia que
 * acaba sem lacre fica com o padrão, pedido de velocidade sem resposta, fim do intervalo e a espera de quem trava.
 */
export function tickTimers(s: Shared, ctx: Ctx): Shared {
    const next = timers(s, ctx);
    return next === s ? s : { ...next, rev: s.rev + 1 };
}

function timers(s: Shared, ctx: Ctx): Shared {
    const { now, present } = ctx;
    let out = s;
    const d = out.draft;
    if (
        out.phase === 'draft' &&
        d &&
        out.mode === 'disputa' &&
        d.turn &&
        d.deadline[d.turn] &&
        now >= d.deadline[d.turn]
    ) {
        if (d.options.length) out = applyPick(out, d.turn, bestFor(d.options, d.round).uid, now);
    }
    // prévia: quem não lacrou no tempo fica com o time como saiu do draft
    const c = out.choice;
    if (
        out.phase === 'preview' &&
        c?.until !== undefined &&
        now >= c.until + GRACE_MS &&
        ROLES.some((r) => !c.seal[r])
    ) {
        const seal = { ...c.seal };
        for (const r of ROLES) if (!seal[r]) seal[r] = '-';
        out = { ...out, choice: { ...c, seal } };
        if (ROLES.every((r) => seal[r] === '-' || c.opened[r])) out = startPlay(out, now);
    }
    if (out.speedAsk && now >= out.speedAsk.until) out = { ...out, speedAsk: undefined };
    if (out.phase === 'match' && out.halftime && !out.secondHalf) {
        const ht = out.halftime;
        if (now >= ht.until || ROLES.every((r) => ht.ready[r] || !present[r])) out = { ...out, secondHalf: true };
    }
    const b = blocker(out, ctx);
    if (!b) {
        if (out.waitFor) out = { ...out, waitFor: undefined, waitSince: undefined };
    } else if (out.waitFor !== b) out = { ...out, waitFor: b, waitSince: now };
    return out;
}

// ------------------------------------------------------------------ relógio e emotes

/**
 * Correção do relógio do convidado: `drift` = tick do host − o meu (positivo = estou atrás). Até meio segundo de
 * diferença, nada; até 3 s, 10% mais rápido ou mais devagar; mais que isso, pula pra frente (ou espera parado). Em
 * Lances a velocidade dá saltos: aí pula já com 1 s de diferença em vez de acelerar.
 */
export function clockAdjust(drift: number, speed: PlaybackSpeed, pace = 1): { rate: number; seek?: boolean } {
    const perSec = 20 * speedMult(speed) * pace;
    const soft = 0.5 * perSec;
    const hard = (speed === 'highlights' ? 1 : 3) * perSec;
    if (drift > hard) return { rate: 1, seek: true };
    if (drift < -hard) return { rate: 0 };
    if (drift > soft) return { rate: 1.1 };
    if (drift < -soft) return { rate: 0.9 };
    return { rate: 1 };
}

export type EmoteKind = 'boa' | 'golaco' | 'gg' | 'grito' | 'ops' | 'zzz' | 'choro' | 'bravo';
/** Ordem da gaveta (4 x 2, como o deck de emotes do Clash Royale): os de festa em cima, os de lamento embaixo. */
export const EMOTES: EmoteKind[] = ['boa', 'golaco', 'gg', 'grito', 'ops', 'zzz', 'choro', 'bravo'];
export const EMOTE_GAP_MS = 3_000;
export const SHOUT_GAP_MS = 10_000;

/** Limite dos emotes (vale no envio e no recebimento): 1 a cada 3 s, e o grito do capitão 1 a cada 10 s. */
export function emoteAllowed(last: { any: number; grito: number }, kind: EmoteKind, now: number): boolean {
    if (!EMOTES.includes(kind) || now - last.any < EMOTE_GAP_MS) return false;
    return kind !== 'grito' || now - last.grito >= SHOUT_GAP_MS;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
/** Código da sala: 6 letras/números sem I, O, 0 e 1 (fácil de ditar). */
export function roomCode(rand: (n: number) => number): string {
    return Array.from({ length: 6 }, () => CODE_CHARS[rand(CODE_CHARS.length)]).join('');
}
export const isRoomCode = (s: string | null | undefined): s is string => !!s && /^[A-HJ-NP-Z2-9]{6}$/.test(s);
