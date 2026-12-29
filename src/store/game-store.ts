import { del, get, set } from 'idb-keyval';
import { create } from 'zustand';
import { createJSONStorage, persist, type StateStorage } from 'zustand/middleware';
import type { Position } from '../engine/attributes';
import { chooseMoves as chooseMovesOf } from '../engine/choose-moves';
import { buildCupOpponents } from '../engine/cup';
import {
    FINAL_MATCH,
    GROUP_START,
    isMatchKind,
    LEADER_ACE,
    LEGENDARY_BIRD,
    longGroup,
    longOpponent,
    matchIndexOfRow,
    nextNodes,
    ROTA_RULES,
} from '../engine/cup-map';
import {
    BENCH_SIZE,
    babyOptions,
    bestFit,
    bestLineup,
    captainOptions,
    DRAFT_PICKS,
    draftOptions,
    playerDraftOptions,
    ROUTE_START_BANNED,
} from '../engine/draft';
import {
    evolutionTarget,
    evolveInstance,
    evoProgress,
    evoThreshold,
    holdCharge,
    holdsEvolution,
    type Stone,
} from '../engine/evolution';
import { DEFAULT_FORMATION, type FormationId, formationOf } from '../engine/formations';
import type { PokemonInstance } from '../engine/instance';
import { createInstance, viewInstance } from '../engine/instance';
import { type MatchDigest, matchDigest, type PlayerLine, playerLines, teamTotals } from '../engine/match-stats';
import { everyoneIn, mvpScore } from '../engine/mvp';
import { type Reward, rewardOptions, withSponsor } from '../engine/rewards';
import { Rng } from '../engine/rng';
import type { MatchResult } from '../engine/runners/batch-runner';
import {
    interestOf,
    offerPrice,
    packCards,
    rerollPrice,
    type ShopOffer,
    type ShopState,
    sellPrice,
    shopOffers,
} from '../engine/shop';
import {
    DESTAQUE_LEVEL_UP_RATING,
    DESTAQUE_MAX_LEVEL,
    mvpOpen,
    rollSpecial as roll,
    SPECIALS_LIVE,
} from '../engine/specials';
import { teachMove } from '../engine/tm';
import { detectLang, type Lang } from '../i18n/lang';
import { type BinderCard, binderAdd, binderOf } from './binder';
import { withAmbBaseline, withCoachBaseline } from './coach';
import {
    type DailyEntry,
    dailyDay,
    dailyEventType,
    dailySeed,
    dailyStickerCard,
    dropAnnulledDaily,
    isDailySeed,
    putDaily,
    weekEvent,
} from './daily';
import { addDuel, type DuelRecord, duelWins, MAX_DUELS } from './duels';
import {
    bonusTotal,
    type CupMode,
    cupLength,
    currentNode,
    forgivenLoss,
    groupQualified,
    groupTable,
    isFinalStage,
    isGroupStage,
    isLong,
    isOut,
    jogoPays,
    type LongRunFields,
    longMatchBonus,
    longRound,
    longWinEarnings,
    type MatchBonus,
    newLongFields,
    nodeOpponent,
    putsOutOnCourt,
    tickOut,
    YELLOW_CARDS,
} from './long-cup';
import {
    applySkip,
    centroEvent,
    gambleNote,
    ROTA_VALUES,
    resolveEvent,
    rewardRerollable,
    rollEvent,
    stoners,
    withKnownEvents,
} from './long-events';
import { activeTitle, activeTrainer, matchView, newMissions, stageView } from './missions';
import { isNatalCup, NATAL_TITLE, natalCupWon, natalOpponents } from './natal-cup';
import { medalViewOf, withSeenBaseline } from './news';
import {
    type Career,
    clubColorHex,
    DEFAULT_PROFILE,
    type Dex,
    type DexLine,
    EDITION_BIT,
    EMPTY_CAREER,
    EMPTY_ENTRY,
    editionBits,
    freshSpecies,
    type HallEntry,
    MAX_HALL,
    type MoveDex,
    markOvr,
    markPlayed,
    markSeen,
    movesFound,
    type Profile,
    playedLine,
    recordEditions,
    recordMatchInCareer,
    recordMatchInDex,
    recordMovesSeen,
    recordTitleInDex,
    seenCount,
    tagFromName,
} from './profile';
import { pushReveals } from './reveal';
import { ACE_ROUND_UP, casaOf, prizeItem } from './rota-map';
import { safeStorage } from './save-health';
import { screenTransition } from './screen-transition';
import { combosFoundOf, freshCombos } from './secret-links';
import { buildTally, cupTallyKey, type EvoCount, matchFacts, seedBests, type Tally, utTallyKey } from './tally';
import { dailyTitlesOf } from './trophies';
import { sbcDeliver, sbcPlace, sbcRemove } from './ultimate/challenges';
import { utFloor, utNow, utSeen } from './ultimate/clock';
import { draftClose, draftEnter, draftPick } from './ultimate/draft';
import { evoGoalsNeed } from './ultimate/evolutions';
import { PASS_STEP } from './ultimate/rules';
import {
    bridgePays,
    buyCard,
    buyPack,
    buyPick,
    choosePick,
    cupBridge,
    dropEvo,
    evolveCard,
    finishMatch,
    firstStep,
    natalGift,
    newUltimate,
    openMany,
    type PackKind,
    type PackOpen,
    quickSell,
    redeem,
    rollSeason,
    setMember,
    startEvo,
    swapPending,
    teamAverage,
    toggleLock,
    type UltimateLive,
    type UltimateSave,
    type UltimateTeam,
    ultimateOf,
    undoSell,
} from './ultimate/ultimate';
import { awardXp, dayNo, matchXp, missionsXp, storedXp, XP_RULES, xpOn } from './xp';

/** Edição especial só quando as cartas novas estão no jogo. */
const rollSpecial: typeof roll = (inst, ev) => (SPECIALS_LIVE ? roll(inst, ev) : inst);

import { ENGINE_VERSION } from '../engine/config';
import type { CornerPlan, MatchOrder, Tactic, TeamSetup } from '../engine/state';

export type Screen =
    | 'home'
    | 'draft'
    | 'lineup'
    | 'match'
    | 'result'
    | 'reward'
    | 'settings'
    | 'credits'
    | 'profile'
    | 'help'
    | 'duel'
    | 'daily'
    | 'liga'
    | 'liga-match'
    | 'collection'
    | 'trophies'
    | 'shop'
    | 'map'
    | 'treino'
    | 'event'
    | 'group'
    | 'ultimate'
    | 'ultimate-match';
export type CryStyle = 'legacy' | 'latest';
export type PlaybackSpeed = 1 | 2 | 4 | 8 | 'highlights';

/** Cor padrão do seu time (Vermelho). A cor de verdade vem do perfil: `clubColorHex(profile.clubColor)`. */
export const PLAYER_COLOR = 0xe8423f;
export const START_REROLLS = 2;

export interface StageResult {
    stage: number;
    opponent: string;
    score: [number, number];
    shootout: [number, number] | null;
    won: boolean;
    /** Craque do seu time que virou carta Destaque nesta partida. */
    destaqueUid?: string | null;
    /** Foi a Final (Copa longa tem 8 partidas: a 4ª não é a final). Partidas antigas: `stage === 3`. */
    final?: boolean;
    /** Resumo da partida para as estatísticas da copa (partidas antigas não têm). */
    stats?: StageStats;
    /**
     * O que basta pra rodar a partida de novo, igual (gol da copa em replay): seu time travado e as ordens do técnico;
     * o rival e a seed já estão no run. Só quando o seu time fez gol. Partidas antigas não têm; com outro
     * `ENGINE_VERSION` a partida sairia diferente, então o replay some.
     */
    replay?: { team: TeamSetup; orders: MatchOrder[]; engine: number };
    /** Rota: o ₽ a mais desta partida (prêmio "₽ em dobro", Equipe Rocket, aposta do Blue). */
    bonus?: MatchBonus;
    /** Rota: derrota perdoada (a 1ª partida não dá cartão amarelo, `forgivenLoss`). */
    forgiven?: boolean;
}

/** Resumo de uma partida guardado no run (o MatchResult inteiro é grande demais para salvar). */
export interface StageStats {
    possession: [number, number];
    shots: [number, number];
    shotsOnTarget: [number, number];
    players: {
        uid: string;
        speciesId: number;
        /** Carta shiny (partidas antes da 0.8.8 não têm: ficam com o sprite normal). */
        shiny?: boolean;
        name: string;
        role: string;
        rating: number;
        minutes: number;
        distance: number;
        goals: number;
        assists: number;
        shots: number;
        passes: number;
        passesCompleted: number;
        tacklesWon: number;
        interceptions: number;
        saves: number;
        movesUsed: number;
    }[];
    /** Gols, golpes, evoluções e intervalo (partidas antes da 0.8.2 não têm). */
    digest?: MatchDigest;
}

/** O que o título trouxe de novo, calculado no apito final (antes de somar no perfil). */
export interface ChampMemo {
    titleNo: number;
    /** Nº da copa perfeita (null se não foi perfeita). */
    perfectNo: number | null;
    /** Espécies que bateram a melhor nota de partida delas nesta copa. */
    newBests: { speciesId: number; name: string; rating: number }[];
    /** Espécies que ganharam o primeiro título. */
    firstTitles: number[];
    /** O desfile do Hall da Fama já passou (só aparece uma vez). */
    paraded?: boolean;
    /** Os créditos do 1º título da Rota já passaram (só uma vez). */
    credited?: boolean;
    /** A ponte da Copa pagou 1 Pacote Mini no Time Ultimate com este título (o aviso no resultado). */
    utBridge?: boolean;
}

export type RunStatus =
    | 'formation'
    | 'captain'
    | 'drafting'
    | 'lineup'
    | 'reward'
    | 'shop'
    | 'map'
    | 'treino'
    | 'event'
    | 'group'
    | 'eliminated'
    | 'champion';

/** Run do modo copa (roguelike). Separada do futuro CareerSave. */
export interface RunState extends LongRunFields {
    schemaVersion: 3;
    seed: string;
    teamName: string;
    status: RunStatus;
    formation: FormationId;
    /** Rodada do draft: 0 = capitão, 1..6 = vagas. */
    draftRound: number;
    /** Vaga escolhida na rodada atual (opções só aparecem depois dela). */
    draftSlot: SlotRef | null;
    options: PokemonInstance[];
    /** Rerolls restantes (servem no draft e nas recompensas) e quantos já foram gastos (entra na seed). */
    rerolls: number;
    rerollsUsed: number;
    picks: PokemonInstance[];
    /** uids nas vagas da formação; '' = vaga aberta durante o draft */
    lineup: string[];
    bench: string[];
    captainUid: string | null;
    tactic: Tactic;
    /** Instrução de escanteio (padrão: Variar) e quem cobra (padrão: automático). Saves antigos não têm. */
    cornerPlan?: CornerPlan;
    cornerTakerUid?: string | null;
    opponents: TeamSetup[];
    stage: number;
    results: StageResult[];
    rewards: Reward[];
    /**
     * Partida iniciada e ainda sem resultado: o time fica travado até o apito final
     * (sair no meio e voltar retoma a mesma partida, sem trocar escalação).
     */
    lockedTeam: TeamSetup | null;
    /** Tipo em evento quando a copa começou (cartas Evento desse tipo no draft). */
    eventType?: string | null;
    /**
     * Partida em andamento: ordens do técnico e até onde foi assistida. Sair e voltar retoma do mesmo ponto
     * com as mesmas ordens (antes dava para sair e tentar de novo até ganhar).
     */
    live?: LiveMatch | null;
    /** Começo e fim da copa (ms), para a duração na tela do título. */
    startedAt?: number;
    endedAt?: number;
    champ?: ChampMemo;
    /** Pokédex (vistos) e golpes descobertos quando a copa começou: o fim da copa mostra quanto cresceu. */
    startCounts?: { seen: number; moves: number };
    /** Revanche: copa começada com o time de uma copa que caiu (sem draft). */
    rematch?: boolean;
    /** Rodada do draft em que o jogador tocou em "Monta pra mim" (sem = montou tudo na mão). */
    autoFrom?: number;
    /** Copa do Dia: o dia ('2026-10-19'). Sem = copa normal. */
    daily?: string;
    /** ₽ (Pokédólar) da copa: só existe dentro dela (docs/planos/copa-roguelike-plano.md). Copas antigas: 0. */
    money?: number;
    /** Patrocínios comprados (ids de src/engine/sponsors.ts), até 3. */
    sponsors?: string[];
    /** Mercado aberto (status 'shop'). */
    shop?: (ShopState & { pack?: PokemonInstance[] }) | null;
    /** Pacotes de tipo abertos na copa (entra na seed do próximo). */
    packs?: number;
}

export interface LiveMatch {
    stage: number;
    orders: MatchOrder[];
    tick: number;
    /** `ENGINE_VERSION` de quando a partida começou (sem = antes da 0.8.4). */
    engine?: number;
}

/** Partida em andamento desta fase, se ainda for do mesmo motor (senão recomeça do 0 a 0). */
export const liveOf = (run: { stage: number; live?: LiveMatch | null } | null | undefined): LiveMatch | null =>
    run?.live && run.live.stage === run.stage && run.live.engine === ENGINE_VERSION ? run.live : null;

export type NamesOnField = 'all' | 'mine' | 'none';
export type ArrowSize = 'small' | 'medium' | 'large';
export type ReduceMotion = 'system' | 'on' | 'off';
/** Velocidade a que a partida cai na chance de gol (0 = não cai). */
export type ChanceSpeed = 0 | 1 | 2 | 4;

export interface Settings {
    cries: CryStyle;
    /**
     * Escolheu o estilo dos gritos em Configurações. Sem isso vale o padrão, que virou o Novo ('latest') na 0.8.9:
     * o save antigo não separava "escolheu Gen 1" de "ficou no padrão", então o Gen 1 antigo conta como padrão.
     */
    criesChosen?: boolean;
    /** Volume geral (0..1); gritos e efeitos têm o próprio volume por cima dele. */
    volume: number;
    criesVolume: number;
    sfxVolume: number;
    crowdVolume: number;
    /** Volume da música das telas (0..1), por cima do volume geral. Save antigo não tem: `withSettingDefaults`. */
    musicVolume: number;
    /** Grito de gol: o cry do capitão toca junto com a torcida no seu gol. */
    goalCry: boolean;
    /** Velocidade com que a partida começa. */
    speed: PlaybackSpeed;
    cinematic: boolean;
    /** Velocidade nas chances de gol (gol, trave, defesa), mesmo no 8x. */
    chanceSpeed: ChanceSpeed;
    /**
     * Partida nova (?lab=hud): até que velocidade a câmera acompanha o lance de perto; acima disso a quadra aparece
     * inteira. 0 = sempre a quadra inteira. Save sem o campo: 2.
     */
    camFollow?: 0 | 1 | 2 | 4 | 8;
    /** Nomes dos Pokémon na quadra. */
    namesOnField: NamesOnField;
    /** Setinha na cabeça dos Pokémon do seu time. */
    arrowSize: ArrowSize;
    /** Menos tremida, flash e zoom ('system' segue o "reduzir movimento" do aparelho). */
    reduceMotion: ReduceMotion;
    /** Dicas do "Como jogar" nas telas. */
    tips: boolean;
    /** Pedir confirmação antes de sair de uma partida em andamento. */
    confirmLeave: boolean;
    /** Enviar estatísticas anônimas do jogo (sem conta, sem cookie). */
    stats: boolean;
    /** Idioma (o padrão segue o navegador). */
    lang: Lang;
    /** Vibração curta nos toques que pesam (Android; o iPhone não vibra pela web). Sem = ligada. */
    haptics?: boolean;
    /** Abertura de pacote: as cartas caem nas batidas da música (a 3ª demorava). Sem o campo = desligado. */
    packOnBeat?: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
    // gritos modernos por padrão desde a 0.8.9 (o Gen 1 continua em Configurações)
    cries: 'latest',
    volume: 0.6,
    criesVolume: 1,
    sfxVolume: 1,
    crowdVolume: 1,
    musicVolume: 0.4,
    goalCry: true,
    // quem nunca jogou começa em 1x pra ver a partida (decidido em 18/10/2026); a velocidade que a pessoa escolher na
    // partida ou em Configurações fica salva e vira a dela
    speed: 1,
    cinematic: true,
    chanceSpeed: 1,
    camFollow: 2,
    namesOnField: 'all',
    arrowSize: 'medium',
    reduceMotion: 'system',
    tips: true,
    confirmLeave: true,
    stats: true,
    lang: detectLang(),
};

export interface Records {
    cups: number;
    titles: number;
    perfect: number;
    /** Copas longas jogadas e ganhas (também contam em `cups`/`titles`: um título é um título). */
    longCups?: number;
    longTitles?: number;
    /** Copas do Dia ganhas (desde a 0.9.50; antes, só os dias guardados: `dailyTitlesOf`). Também contam em `titles`. */
    dailyTitles?: number;
    /** Cartas Destaque conquistadas e Ícones escalados. */
    destaques?: number;
    icones?: number;
    /** Evoluções no meio da partida (do seu time). */
    evolucoes?: number;
    /** Títulos seguidos (copa perdida ou abandonada zera) e a melhor sequência. */
    streak?: number;
    bestStreak?: number;
    /** Vitórias no Duelo (o histórico guarda só os 30 últimos; a medalha Duelista conta por aqui). */
    duelWins?: number;
    /**
     * Recordes de partida (0.11.0, `tally.ts`; Copa, Rota e Time Ultimate): maior goleada, mais gols, mais gols de um
     * Pokémon, vitórias seguidas (`winRun` é a de agora), maior zebra (força do rival − a sua) e maior virada.
     */
    bestMargin?: number;
    bestGoals?: number;
    bestMonGoals?: number;
    bestWinRun?: number;
    bestUpset?: number;
    bestComeback?: number;
    winRun?: number;
    /** "Faltam N" de medalha já mostrados (`medalha:degrau`): cada um aparece uma vez. */
    near?: string[];
    /**
     * Gols do Time Ultimate (desde a 0.11.0; antes o UT não guardava) e as partidas que eles cobrem: somam na carreira
     * das medalhas e do Perfil (`careerWithUltimate`). Partidas e vitórias do UT já vêm do próprio UT.
     */
    utGoalsFor?: number;
    utGoalsAgainst?: number;
    utPens?: number;
    utTracked?: number;
    /**
     * Rota Índigo: a seed vem de `rota-<salt>-<n>`. `n` só sobe quando a Rota termina (título ou eliminação), então
     * abandonar e recomeçar traz a mesma Rota (docs/planos/rota-pre-evolucoes.md).
     */
    routeLock?: { salt: string; n: number };
    /**
     * XP do treinador e Dias de jogo (xp.ts, bandeira `XP_LIVE`). Todos só sobem (a nuvem junta pelo maior):
     * `xp` = partidas e baús (sem o campo = o retroativo da carreira), `xpPaid` = até que nível o prêmio já saiu,
     * `xpDay` = o último dia aceso (número do dia de Brasília), `xpLit`/`xpBase` = bolinhas acesas no total e no começo
     * do ciclo, `xpRests`/`xpRestsUsed` = Descansos ganhos e gastos.
     */
    xp?: number;
    xpPaid?: number;
    xpDay?: number;
    xpLit?: number;
    xpBase?: number;
    xpRests?: number;
    xpRestsUsed?: number;
}

export type SlotRef = { zone: 'lineup' | 'bench'; index: number };

/** Estado do jogo (save + tela atual). */
export type GameState = GameStore;
export interface GameStore {
    screen: Screen;
    run: RunState | null;
    settings: Settings;
    records: Records;
    profile: Profile;
    /** Pokédex: espécies vistas/jogadas e a carreira de cada uma. */
    dex: Dex;
    /** Golpes descobertos (vistos em campo nas suas partidas). */
    moves: MoveDex;
    career: Career;
    /**
     * Já passou da entrada: começou a 1ª copa ou viu o passo a passo (o funil conta `onboarding_done` aqui). A 1ª
     * visita não abre mais o passo a passo: a Home e o "Nova copa" são o caminho, e as dicas aparecem no lugar.
     */
    onboarded: boolean;
    /**
     * Copas em andamento guardadas para depois (a mais recente primeiro). Nascem quando o save do aparelho e o
     * da conta têm copas diferentes: a escolhida continua e a outra fica aqui, nunca some sem aviso.
     */
    parkedRuns: RunState[];
    /** Hall da Fama: os títulos, do mais recente ao mais antigo. */
    hall: HallEntry[];
    /** Álbum de cartas: a melhor carta especial de cada espécie × edição, com quantas você tirou (binder.ts). */
    binder: BinderCard[];
    /** Time Ultimate (src/store/ultimate): coleção, Fichas, pacotes, time e partida em andamento. */
    ultimate: UltimateSave;
    /** Abre um pacote (Mini: o grátis primeiro; `now` = relógio, injetado nos testes). null = sem pacote. */
    ultimateOpenPack(now?: number, kind?: PackKind): PackOpen | null;
    /** Abrir todos (ou `n`) do tipo de uma vez; null = nenhum abriu. `full` = parou nos Pendentes cheios. */
    ultimateOpenMany(kind: PackKind, n?: number, now?: number): { packs: PackOpen[]; full: boolean } | null;
    /** Virada da temporada (zera o modo e guarda o legado). */
    ultimateSeason(now?: number): void;
    /** Presente de Natal (25/12): true = acabou de ganhar. */
    ultimateGift(now?: number): boolean;
    ultimateTeam(patch: Partial<UltimateTeam>): void;
    /** Põe a carta `uid` na posição `i` do time (troca com quem já está no time, ou tira quem estava pra coleção). */
    ultimateSetMember(i: number, uid: string): void;
    /** Começa a partida contra a IA (os dois times já montados). */
    ultimateStart(live: Omit<UltimateLive, 'orders' | 'tick' | 'engine'>): void;
    ultimateSaveLive(patch: Partial<Omit<LiveMatch, 'stage'>>): void;
    /** Apito final: Fichas do nível, objetivos, Evoluções e o painel do prêmio; Pokédex e Álbum marcam quem jogou. */
    ultimateFinish(m: MatchResult): void;
    /** Compra com Fichas a carta da espécie escolhida. null = não deu. */
    ultimateBuyCard(speciesId: number): PokemonInstance | null;
    /** Pacote Mini extra com Fichas. */
    ultimateBuyPack(): boolean;
    /** Viu o aviso do recomeço do Time Ultimate (27/11/2026). */
    ultimateAckReset(): void;
    /** Pokémon Pick: fica com a opção `cardUid` do Pick `uid` (null = não deu). */
    ultimateChoosePick(uid: string, cardUid: string): PokemonInstance | null;
    /** Pick com Fichas (vai pra Meus pacotes). */
    ultimateBuyPick(metal: Parameters<typeof buyPick>[1]): boolean;
    ultimateStartEvo(uid: string, path: readonly number[]): void;
    ultimateDropEvo(uid: string): void;
    /** Dá o passo pronto da Evolução da carta. null = nada pronto. */
    ultimateEvolve(uid: string): { from: PokemonInstance; card: PokemonInstance } | null;
    /** O painel do prêmio já foi visto. */
    ultimateSeen(): void;
    /** Pendentes e Clube (src/store/ultimate): venda rápida, desfazer, trocar a repetida, resgatar, trancar. */
    ultimateQuickSell(uids: readonly string[]): void;
    ultimateUndoSell(): void;
    ultimateSwap(uid: string): void;
    /** Sem `uid`, resgata todos os prêmios. */
    ultimateRedeem(uid?: string): void;
    ultimateLock(uid: string): void;
    /** Desafios de Montagem (src/store/ultimate/challenges.ts): pôr, tirar e entregar. */
    ultimateSbcPlace(id: string, uid: string): void;
    ultimateSbcRemove(id: string, uid: string): void;
    ultimateSbcDeliver(id: string): void;
    /** Draft (src/store/ultimate/draft.ts): entrar (false = faltam Fichas), escolher a carta da vez, fechar a campanha. */
    ultimateDraftEnter(formation: FormationId): boolean;
    ultimateDraftPick(uid: string): void;
    ultimateDraftClose(): void;
    /** Duelos amistosos (só no save), do mais recente ao mais antigo. */
    duels: DuelRecord[];
    recordDuel(rec: DuelRecord): void;
    /**
     * XP da partida da Liga: só com o resultado que o servidor gravou (ele grava uma vez por partida, então aba dupla,
     * apito repetido e "tentar de novo" não contam de novo).
     */
    recordLigaXp(won: boolean, goals: number): void;
    /** Copas do Dia jogadas (do dia mais recente ao mais antigo). */
    daily: DailyEntry[];
    /**
     * Começa a Copa do Dia de hoje (1 tentativa: a entrada do dia nasce agora, recarregar não dá outra). A copa em
     * andamento, se houver, vai pras copas guardadas. `ranked`: o servidor registrou a tentativa.
     */
    startDaily(ranked: boolean): void;
    /** O servidor já recebeu até a partida `n` da Copa do Dia de `day`. */
    markDailyReported(day: string, n: number): void;
    /** Duelo e Liga na Pokédex: quem jogou 1+ minuto pelo seu lado vira "jogou" (só isso), o rival fica "visto". */
    recordDuelDex(m: MatchResult, side: 0 | 1): void;
    /** Partida atual (não persistida — snapshots são grandes). */
    match: MatchResult | null;
    /** Missões cumpridas agora há pouco, na fila do aviso (não persistida: o aviso é só na hora). */
    unlockQueue: string[];
    /** O aviso do primeiro da fila já passou. */
    shiftUnlock(): void;
    /**
     * Sinergias secretas descobertas na partida que acabou (secret-links.ts): guarda no perfil as novas e deixa elas em
     * `combosFresh` pra tela de resultado ("Sinergia descoberta: X").
     */
    discoverCombos(ids: readonly string[]): void;
    /** As descobertas da última partida (não persistida: o aviso é só na tela de resultado). */
    combosFresh: string[];
    /** A contagem do fim da última partida (tally.ts; não persistida: a contagem é só na hora). */
    tally: Tally | null;
    go(screen: Screen): void;
    newRun(teamName?: string, seed?: string, daily?: string, mode?: CupMode, rematchOf?: RunState): void;
    /** Revanche: copa Relâmpago nova (chave e seed novas) com o elenco, a formação e o capitão da que caiu, sem draft. */
    rematch(): void;
    /** Copa longa: entra numa casa do mapa (partida, Mercado, Baú, Treino ou Evento). */
    enterNode(id: string): void;
    /** Treino da Rota: meia barra de evolução, Folga (`rest`: +₽5 e quem está fora volta) ou, se ninguém evolui, 1 de 2 itens. */
    train(choice: 'evo' | 'rest' | 'item', uid?: string): void;
    /** Rota, no mapa: tira uma pedra da Mochila (a tela da pedra: usar, guardar de volta ou vender). */
    openBag(stone: Stone): void;
    /** Copa longa: a parte `id` da história já foi contada. */
    tell(id: string): void;
    /** Rota Índigo, no Planalto: joga a próxima rodada do grupo (ou a Final). */
    playNext(): void;
    /** Evento "?" da Copa longa: aplica a escolha (com quem, qual carta, o novo capitão) e volta pro mapa. */
    chooseEvent(choice: string, target?: string, captain?: string): void;
    abandonRun(): void;
    chooseFormation(id: FormationId): void;
    chooseSlot(slot: SlotRef): void;
    /** Capitão: precisa da vaga. Rodadas seguintes: usa a vaga escolhida. */
    pick(uid: string, slot?: SlotRef): void;
    reroll(): void;
    /**
     * "Monta pra mim": completa o draft daqui pra frente (formação atual, capitão e cada vaga com a carta de maior
     * nota nela, nas mesmas opções que o jogador veria) e vai pra escalação. `captainUid`: o capitão já escolhido.
     */
    autoDraft(captainUid?: string): void;
    swapSlots(a: SlotRef, b: SlotRef): void;
    setFormation(id: FormationId): void;
    setTactic(t: Tactic): void;
    setCorner(patch: { cornerPlan?: CornerPlan; cornerTakerUid?: string | null }): void;
    moveItem(fromUid: string, toUid: string): void;
    /** Escolher os golpes (`?lab=golpes-escolher`): só na escalação, antes de travar o time. */
    chooseMoves(uid: string, moves: string[]): void;
    /**
     * Troca o capitão por outro titular, só na escalação antes da partida (no meio dela o motor não troca: a barra do
     * golpe máximo é do time e passaria cheia pro outro). A proteção do capitão (não sai do banco por reforço) vai junto.
     */
    setCaptain(uid: string): void;
    setMatch(m: MatchResult | null): void;
    lockMatch(team: TeamSetup): void;
    /** Guarda as ordens e o ponto da partida em andamento. */
    saveLive(patch: Partial<Omit<LiveMatch, 'stage'>>): void;
    recordResult(m: MatchResult): void;
    /** O desfile do Hall da Fama já passou nesta copa. */
    markParaded(): void;
    markCredited(): void;
    /**
     * Pega a recompensa. MT: `forgetSlot` é a vaga do golpe esquecido (ou o tamanho do moveset, se há vaga).
     * Item: se quem recebe já segura um, `passTo` é quem fica com o antigo (sem `passTo`, o antigo é descartado).
     */
    claimReward(index: number, targetUid: string, forgetSlot?: number, passTo?: string): void;
    skipReward(): void;
    rerollReward(): void;
    /**
     * Compra no Mercado (mesmos alvos da recompensa). Pacote: abre e as cartas ficam em `shop.pack` até `claimPack`.
     * Patrocínio: sem alvo nem teto (o preço sobe do 4º em diante, `offerPrice`).
     */
    buyOffer(index: number, targetUid?: string, forgetSlot?: number, passTo?: string): void;
    /** Fica com a carta `index` do pacote aberto, no lugar do reserva `targetUid`. */
    claimPack(index: number, targetUid: string): void;
    /** Fecha o pacote aberto sem pegar nenhuma carta (já foi pago; o time fica como está). */
    skipPack(): void;
    rerollShop(): void;
    /** Vende um reserva no Mercado (nunca o capitão): sai do banco e entra `sellPrice` em ₽. */
    sellBench(uid: string): void;
    leaveShop(): void;
    advance(): void;
    updateSettings(patch: Partial<Settings>): void;
    updateProfile(patch: Partial<Profile>): void;
    setOnboarded(done: boolean): void;
    /** Retoma uma copa guardada; a atual, se estiver em andamento, vai para o lugar dela. */
    resumeParked(seed: string): void;
    /** Joga fora uma copa guardada (o jogador confirmou). */
    discardParked(seed: string): void;
}

/** Quantas copas guardadas cabem no save (passou disso, sai a mais antiga). */
export const MAX_PARKED = 3;

/** Tela em que a copa continua (Continuar na Home): a do status; partida e fim de partida voltam pra escalação. */
export function resumeScreenOf(status: RunStatus): Screen {
    if (status === 'formation' || status === 'captain' || status === 'drafting') return 'draft';
    if (
        status === 'reward' ||
        status === 'shop' ||
        status === 'map' ||
        status === 'treino' ||
        status === 'event' ||
        status === 'group'
    )
        return status;
    return 'lineup';
}

/** Copa ainda em jogo (não terminou em título nem em eliminação). */
export const isCupInProgress = (run: RunState | null | undefined): run is RunState =>
    !!run && run.status !== 'eliminated' && run.status !== 'champion';

const idbStorage: StateStorage = safeStorage({ get, set, del });

/** Seed da Rota travada: a mesma até a Rota terminar. */
export const routeSeed = (l: { salt: string; n: number }) => `rota-${l.salt}-${l.n}`;

export const isDraftComplete = (run: RunState) => [...run.lineup, ...run.bench].every((u) => u !== '');
export const slotRole = (run: RunState, slot: SlotRef) =>
    slot.zone === 'bench' ? 'ANY' : formationOf(run.formation).slots[slot.index];

function rollCaptains(run: RunState): PokemonInstance[] {
    const rng = new Rng(run.seed, `captain-r${run.rerollsUsed}`);
    // Rota: capitão na forma-base da linha e sem os sem-linha fortes (entram pelo Baú e reforços)
    if (!isLong(run)) return captainOptions(rng, new Set()).map((o) => rollSpecial(o, run.eventType ?? null));
    const opts = babyOptions(
        captainOptions(rng, ROUTE_START_BANNED),
        new Rng(run.seed, `baby-cap-r${run.rerollsUsed}`),
        new Set(),
    );
    return opts.map((o) => rollSpecial(o, run.eventType ?? null));
}

/** A próxima vaga vazia do draft: a 1ª da quadra, depois a do banco (a que o draft acende e o "Monta pra mim" enche). */
export function nextDraftSlot(run: Pick<RunState, 'lineup' | 'bench'>): SlotRef {
    const i = run.lineup.indexOf('');
    return i >= 0 ? { zone: 'lineup', index: i } : { zone: 'bench', index: run.bench.indexOf('') };
}

function rollOptions(run: RunState, slot: SlotRef): PokemonInstance[] {
    const taken = new Set(run.picks.map((p) => p.speciesId));
    const role = slotRole(run, slot);
    const rng = new Rng(run.seed, `draft-${run.draftRound}-${role}-r${run.rerollsUsed}`);
    // Copa longa: o time começa mais fraco (uma linha abaixo; o capitão continua raro) e cresce pelo mapa
    const round = isLong(run) ? Math.max(0, run.draftRound - 1) : run.draftRound;
    if (!isLong(run))
        return playerDraftOptions(rng, round, taken, role).map((o) => rollSpecial(o, run.eventType ?? null));
    // Rota: forma-base da linha (o time cresce evoluindo) e sem os sem-linha fortes
    const banned = new Set([...taken, ...ROUTE_START_BANNED]);
    const opts = babyOptions(
        playerDraftOptions(rng, round, banned, role),
        new Rng(run.seed, `baby-${run.draftRound}-${role}-r${run.rerollsUsed}`),
        taken,
    );
    return opts.map((o) => rollSpecial(o, run.eventType ?? null));
}

/**
 * "Sortear de novo" no 1 de 3 do rival: 3 sorteados do elenco todo dele (titulares e banco), primeiro quem não estava
 * na mesa. O 1 de 3 pega os 3 melhores de `players`, então passar só os sorteados basta (antes saíam os 3 melhores de
 * novo, as mesmas cartas, e o sorteio era gasto à toa).
 */
function rerollRival(
    run: RunState,
    reroll: number,
    avoid: readonly Reward[] | undefined,
    defeated: ReturnType<typeof defeatedOf>,
): ReturnType<typeof defeatedOf> {
    if (!run.rivalPick || !avoid || !defeated) return defeated;
    const shown = new Set(avoid.flatMap((r) => (r.kind === 'pokemon' ? [r.inst.speciesId] : [])));
    const taken = new Set(run.picks.map((p) => p.speciesId));
    const pool = new Rng(run.seed, `rival-${run.at}-r${reroll}`).shuffle(
        defeated.players.filter((p) => !taken.has(p.speciesId)),
    );
    const players = [...pool.filter((p) => !shown.has(p.speciesId)), ...pool.filter((p) => shown.has(p.speciesId))];
    return { ...defeated, players: players.slice(0, 3) };
}

/** Recompensas da fase; o reforço sorteado (não o contratado do adversário) pode vir com edição especial. */
function rollRewards(run: RunState, reroll: number, avoid?: readonly Reward[]): Reward[] {
    const extra = run.sponsors?.includes('cinnabar') ? 1 : 0;
    // Copa longa: sorteio pela casa do mapa e raridade pelo andar (o Baú vem uma linha acima)
    const node = currentNode(run);
    // treino de técnica (Treino sem ninguém que evolua): só os itens, sem o Pokémon. No grupo `at` ainda é o Treino.
    const training = isLong(run) && node?.kind === 'treino' && !run.group;
    // Treinador Ás (mapa largo): depois do 1 de 3 do rival, 1 de 3 cartas da raridade mais alta (sem o elenco dele)
    const ace = isLong(run) && casaOf(node) === 'as' && !run.rivalPick && !run.group && !run.fight;
    const defeated =
        node?.kind === 'bau' || training || ace ? undefined : rerollRival(run, reroll, avoid, defeatedOf(run));
    // prêmio da casa: o do Jogo (à vista no mapa) ou o do Ginásio; desafio de evento vale a recompensa de sempre com o
    // garantido dele. No grupo `at` ainda é o Treino: recompensa de sempre.
    const fight = run.fight;
    const prize = run.rivalPick
        ? ('pokemon' as const)
        : run.group || fight || !node
          ? undefined
          : node.kind === 'ginasio' && node.types
            ? ('gym' as const)
            : node.kind === 'jogo' && node.prize !== 'money' && node.prize !== 'pedra'
              ? node.prize
              : undefined;
    const opp = run.opponents[run.stage];
    const long = isLong(run)
        ? {
              key: training ? `${run.at}-treino` : run.rivalPick ? `${run.at}-rival` : (run.at ?? `m${run.stage}`),
              round: Math.min(6, longRound(run.stage) + (node?.kind === 'bau' ? 1 : 0)),
              prize,
              types: run.group ? undefined : node?.types,
              // o item que o mapa mostrou na casa (só no 1º sorteio: "trocar" é de propósito sortear de novo)
              pin: prize === 'item' && reroll === 0 ? prizeItem(run.seed, node, run.picks) : undefined,
              ace: prize === 'gym' && opp ? LEADER_ACE[opp.name] : undefined,
              boss: fight === 'lendario' ? LEGENDARY_BIRD : undefined,
              loot: fight === 'rocket' ? (opp?.lineup.find((p) => p.item)?.item ?? null) : null,
              // casa da pedra: o 1 de 3 do rival traz um que evolui com ela
              stone: run.rivalPick && node?.kind === 'jogo' ? node.stone : undefined,
          }
        : undefined;
    // Ás: as 3 melhores de 6 sorteadas duas raridades acima (só a raridade deixava sair um Poliwag 58)
    const options = ace
        ? draftOptions(
              new Rng(run.seed, `as-${run.at}-r${reroll}`),
              Math.min(6, longRound(run.stage) + ACE_ROUND_UP),
              new Set(run.picks.map((p) => p.speciesId)),
              6,
              node?.types ?? [],
              'ANY',
          )
              .sort((a, b) => viewInstance(b).overall - viewInstance(a).overall)
              .slice(0, 3)
              .map(
                  (inst): Reward => ({
                      kind: 'pokemon',
                      inst: { ...inst, uid: `as-${inst.speciesId}-${run.at}` },
                      from: null,
                  }),
              )
        : rewardOptions(run.seed, run.stage, reroll, run.picks, defeated, extra, long);
    const out = (training ? options.filter((r) => r.kind !== 'pokemon') : options).map((r) =>
        r.kind === 'pokemon' && !r.from ? { ...r, inst: rollSpecial(r.inst, run.eventType ?? null) } : r,
    );
    // arcade (Relâmpago e Copa do Dia): sem Mercado, o Patrocínio vem às vezes aqui
    return isLong(run)
        ? out
        : withSponsor(out, run.seed, run.stage, reroll, run.sponsors ?? [], cupLength(run) - run.stage - 1);
}

/** A recompensa ou a compra entra no time (o mesmo caminho pra recompensa grátis e o Mercado). null = alvo inválido. */
function grant(
    run: RunState,
    reward: Exclude<Reward | ShopOffer, { kind: 'pack' | 'sponsor' }>,
    targetUid: string,
    forgetSlot?: number,
    passTo?: string,
): { picks: PokemonInstance[]; bench: string[]; lineup: string[] } | null {
    let picks = run.picks;
    let bench = run.bench;
    let lineup = run.lineup;
    if (reward.kind === 'pokemon') {
        // nunca dois da mesma espécie (pacote e vitrine do Mercado podem trazer o mesmo Pokémon)
        if (run.picks.some((p) => p.speciesId === reward.inst.speciesId && p.uid !== targetUid)) return null;
        // reforço entra no lugar de quem o jogador escolheu, reserva ou titular (pedido do Davi, 20/11), nunca o
        // capitão; o titular que sai deixa a vaga dele na quadra pro reforço. O item de quem sai passa pro reforço
        const benchIdx = run.bench.indexOf(targetUid);
        const lineupIdx = targetUid ? run.lineup.indexOf(targetUid) : -1;
        if ((benchIdx < 0 && lineupIdx < 0) || targetUid === run.captainUid) return null;
        const leaving = run.picks.find((p) => p.uid === targetUid);
        const incoming = { ...reward.inst, item: reward.inst.item ?? leaving?.item ?? null };
        if (benchIdx >= 0) bench = run.bench.map((u, i) => (i === benchIdx ? incoming.uid : u));
        else lineup = run.lineup.map((u, i) => (i === lineupIdx ? incoming.uid : u));
        picks = [...run.picks.filter((p) => p.uid !== targetUid), incoming];
    } else if (reward.kind === 'tm') {
        // MT: o escolhido esquece um golpe (nunca a assinatura) e aprende o novo
        const target = run.picks.find((p) => p.uid === targetUid);
        const taught = target && forgetSlot !== undefined && teachMove(target, reward.move, forgetSlot);
        if (!taught) return null;
        picks = run.picks.map((p) => (p.uid === targetUid ? taught : p));
    } else {
        // o item antigo de quem recebe vai pra quem o jogador escolheu (se escolheu)
        const old = run.picks.find((p) => p.uid === targetUid)?.item ?? null;
        picks = run.picks.map((p) =>
            p.uid === targetUid
                ? { ...p, item: reward.item }
                : old && passTo && p.uid === passTo
                  ? { ...p, item: old }
                  : p,
        );
    }
    return { picks, bench, lineup };
}

/** Próxima fase: escalação. */
const toLineup = (run: RunState): RunState => ({ ...run, status: 'lineup', stage: run.stage + 1 });
/** Copa longa: de volta pro mapa (a próxima partida é a casa que você escolher). */
const toMap = (run: RunState): RunState => ({ ...run, status: 'map', shop: null, rewards: [], fight: null });
/**
 * Rota Índigo: depois do mapa (Treino da última linha) e entre as partidas do grupo, a tabela do grupo no Planalto.
 * Os rivais do grupo são sorteados na primeira vez (clubes de ginásio que você ainda não enfrentou).
 */
const toGroup = (run: RunState): RunState => ({
    ...run,
    status: 'group',
    shop: null,
    rewards: [],
    fight: null,
    group: run.group ?? {
        rivals: longGroup(
            run.seed,
            run.opponents.filter(Boolean).map((o) => o.name),
        ),
    },
});
/** O Jogo vencido dá a pedra dele (junto do prêmio): a tela da pedra. Desafio de evento e grupo não dão. */
const stoneEvent = (run: RunState): Pick<RunState, 'status' | 'event'> | null => {
    const node = currentNode(run);
    return node?.kind === 'jogo' && node.stone && !run.fight && !run.group
        ? { status: 'event', event: { id: 'pedra', stone: node.stone } }
        : null;
};
/**
 * Rota: a vitória abre a tela de recompensa? Desde 11/11/2026 o Jogo paga ₽ no lugar do 1 de 3 do rival, então só o
 * prêmio da casa abre (MT, item, a carta rara do Ás, o Pokémon de um mapa antigo); o ₽ em dobro volta pro mapa. Ginásio,
 * desafio de evento e grupo continuam com a deles.
 */
const prizeScreen = (run: RunState): boolean => {
    const node = currentNode(run);
    if (!isLong(run) || run.group || run.fight || node?.kind !== 'jogo') return true;
    return node.prize === 'tm' || node.prize === 'item' || node.prize === 'pokemon' || casaOf(node) === 'as';
};
/**
 * A pedra do Jogo que vai direto pra Mochila quando esta recompensa fechar (é a última tela antes dela e ninguém do time
 * evolui com ela), ou null. A tela de recompensa avisa numa linha; quem entrar agora e usar a pedra ainda vê a tela dela.
 */
export const stoneToBag = (run: RunState): Stone | null => {
    if (run.status !== 'reward') return null;
    const node = currentNode(run);
    const prize = run.rivalPick ? node?.prize : undefined;
    if (prize === 'tm' || prize === 'item' || (prize === 'pokemon' && casaOf(node) === 'as')) return null;
    const stone = stoneEvent(run)?.event?.stone;
    return stone && !stoners(run, stone).length ? stone : null;
};
/** Volta pro lugar certo da Rota: o grupo (já chegou no Planalto) ou o mapa. */
const backToRoute = (run: RunState): { run: RunState; screen: Screen } =>
    run.group || (run.map && nextNodes(run.map, run.at ?? null).length === 0)
        ? { run: toGroup(run), screen: 'group' }
        : { run: toMap(run), screen: 'map' };

/** O que paga a próxima troca de vitrine da Rota: a troca grátis do Pular, um sorteio, ou nada (₽). */
export const shopRerollTicket = (run: RunState): 'free' | 'reroll' | null =>
    !isLong(run) ? null : (run.shopFree ?? 0) > 0 ? 'free' : run.rerolls > 0 ? 'reroll' : null;

/** Vitrine do Mercado desta fase (a `reroll`-ésima troca). */
function rollShop(run: RunState, reroll: number): ShopOffer[] {
    return shopOffers({
        seed: run.seed,
        stage: run.stage,
        reroll,
        team: run.picks,
        sponsors: run.sponsors ?? [],
        eventType: run.eventType ?? null,
        captain: run.picks.find((p) => p.uid === run.captainUid) ?? null,
        ...(isLong(run) && {
            long: { key: run.at ?? `m${run.stage}`, round: longRound(run.stage), types: currentNode(run)?.types },
        }),
        matchesLeft: cupLength(run) - run.stage - 1,
    });
}

export function playerTeam(run: RunState, color = clubColorHex(useGame.getState().profile.clubColor)): TeamSetup {
    const byUid = new Map(run.picks.map((p) => [p.uid, p]));
    return {
        name: run.teamName,
        lineup: run.lineup.map((u) => byUid.get(u)!),
        // quem está fora (Copa longa: lesão, Creche) não vai pro banco da partida, então não tem como entrar
        bench: run.bench.filter((u) => u && !isOut(run, u)).map((u) => byUid.get(u)!),
        tactic: run.tactic,
        color,
        ...(run.sponsors?.length && { sponsors: run.sponsors }),
        formation: run.formation,
        captainUid: run.captainUid,
        manualSubs: true,
        corner: run.cornerPlan ?? 'mixed',
        cornerTakerUid: run.cornerTakerUid ?? null,
    };
}

/** Time eliminado na fase atual (de onde dá para contratar um Pokémon). */
const defeatedOf = (run: RunState) => {
    const opp = run.opponents[run.stage];
    return opp ? { name: opp.name, players: [...opp.lineup, ...opp.bench] } : undefined;
};
/** Posição em que ele está escalado (titular), para a carta mostrar os números daquela vaga. */
export const lineupPosition = (run: RunState, uid: string): Position | undefined => {
    const i = run.lineup.indexOf(uid);
    return i >= 0 ? formationOf(run.formation).slots[i] : undefined;
};

/** Sequência de títulos depois de uma copa que acabou (ganha soma; perdida ou abandonada zera). */
export function streakAfter(r: Records, won: boolean): Pick<Records, 'streak' | 'bestStreak'> {
    const streak = won ? (r.streak ?? 0) + 1 : 0;
    return { streak, bestStreak: Math.max(r.bestStreak ?? 0, streak) };
}

export const isPerfectCup = (run: RunState) =>
    run.status === 'champion' && run.results.every((r) => r.won && r.score[1] === 0);

/** O que o título trouxe de novo, comparando com os recordes e a Pokédex de antes dele. */
export function champMemo(run: RunState, records: Records, dexBefore: Dex): ChampMemo {
    const best = new Map<number, { name: string; rating: number }>();
    for (const r of run.results)
        for (const p of r.stats?.players ?? []) {
            if (p.minutes < 1) continue;
            const cur = best.get(p.speciesId);
            if (!cur || p.rating > cur.rating) best.set(p.speciesId, { name: p.name, rating: p.rating });
        }
    const newBests = [...best]
        // recorde que vale festa: nota alta (7,5+) acima da melhor que ele já teve pelo seu time
        .filter(
            ([id, b]) =>
                b.rating >= 7.5 && (dexBefore[id]?.matches ?? 0) > 0 && b.rating > (dexBefore[id]?.bestRating ?? 0),
        )
        .map(([speciesId, b]) => ({ speciesId, ...b }))
        .sort((a, b) => b.rating - a.rating);
    return {
        titleNo: records.titles + 1,
        perfectNo: isPerfectCup(run) ? records.perfect + 1 : null,
        newBests,
        firstTitles: [...best.keys()].filter((id) => (dexBefore[id]?.titles ?? 0) === 0),
    };
}

/** Entrada do Hall da Fama: o elenco campeão com nota de carta e gols na copa. */
export function hallEntry(run: RunState, profile: Profile): HallEntry {
    const goals = new Map<string, number>();
    for (const r of run.results)
        for (const p of r.stats?.players ?? []) goals.set(p.uid, (goals.get(p.uid) ?? 0) + p.goals);
    const squad = [...run.lineup, ...run.bench]
        .map((uid) => run.picks.find((p) => p.uid === uid))
        .filter((p): p is PokemonInstance => !!p)
        .map((p) => {
            const v = viewInstance(p);
            return {
                speciesId: p.speciesId,
                shiny: p.shiny,
                name: v.displayName,
                ovr: v.overall,
                goals: goals.get(p.uid) ?? 0,
                captain: p.uid === run.captainUid,
            };
        });
    return {
        id: run.seed,
        date: run.endedAt ?? Date.now(),
        club: run.teamName,
        clubColor: profile.clubColor,
        formation: run.formation,
        titleNo: run.champ?.titleNo ?? 1,
        perfect: isPerfectCup(run),
        scores: run.results.map((r) => [r.score[0], r.score[1]]),
        squad,
        trainer: activeTrainer(profile),
        trainerTitle: activeTitle(profile),
        ...(run.mode && { mode: run.mode }),
    };
}

/** A Copa do Dia em andamento acabou (a copa saiu do lugar): a tentativa do dia fecha com o que tinha. */
function closeDaily(s: Pick<GameStore, 'run' | 'daily'>): DailyEntry[] {
    const day = s.run?.daily;
    if (!day || !isCupInProgress(s.run)) return s.daily;
    return s.daily.map((e) => (e.day === day ? { ...e, done: true } : e));
}

/** Copa do Dia depois de uma partida: placar no histórico do dia; acabou no título ou na eliminação. */
export function dailyAfter(list: DailyEntry[], run: RunState, day: string): DailyEntry[] {
    const cur = list.find((e) => e.day === day) ?? { day, results: [], done: false, champion: false };
    return putDaily(list, {
        ...cur,
        results: run.results.map((r) => ({
            score: [r.score[0], r.score[1]],
            shootout: r.shootout,
            won: r.won,
            opponent: r.opponent,
        })),
        done: !isCupInProgress(run),
        champion: run.status === 'champion',
    });
}

/** Lê `?seed=` da URL (desafio compartilhado). A seed da Copa do Dia não vale aqui (seria treino da tentativa). */
export function seedFromUrl(): string | null {
    try {
        const seed = new URLSearchParams(window.location.search).get('seed');
        return seed && /^[a-z0-9-]{1,32}$/i.test(seed) && !isDailySeed(seed) ? seed : null;
    } catch {
        return null;
    }
}

/** O que vai para o IndexedDB (e para a nuvem). */
export type PersistedSave = Pick<
    GameStore,
    | 'run'
    | 'settings'
    | 'records'
    | 'profile'
    | 'dex'
    | 'moves'
    | 'career'
    | 'onboarded'
    | 'parkedRuns'
    | 'hall'
    | 'duels'
    | 'daily'
    | 'binder'
    | 'ultimate'
>;

/** A parte do estado que é save (IndexedDB, nuvem, backup). */
export const savePart = (s: PersistedSave): PersistedSave => ({
    run: s.run,
    settings: s.settings,
    records: s.records,
    profile: s.profile,
    dex: s.dex,
    moves: s.moves,
    career: s.career,
    onboarded: s.onboarded,
    parkedRuns: s.parkedRuns,
    hall: s.hall,
    duels: s.duels,
    daily: s.daily,
    binder: s.binder,
    // o relógio do Time Ultimate vai junto (nunca volta: clock.ts)
    ultimate: s.ultimate && utFloor() > s.ultimate.seen ? { ...s.ultimate, seen: utFloor() } : s.ultimate,
});
/** As chaves do save, tiradas do próprio `savePart`: campo novo no save entra sozinho na sincronização com a nuvem. */
export const SAVE_KEYS = Object.keys(savePart({} as PersistedSave)) as (keyof PersistedSave)[];

/** Copa salva com formato aceitável (save importado ou da nuvem): senão é descartada, não trava o jogo. */
const runShapeOk = (r: unknown): r is RunState => {
    const o = r as Partial<RunState> | null;
    return (
        !!o &&
        typeof o === 'object' &&
        typeof o.seed === 'string' &&
        [o.picks, o.lineup, o.bench, o.opponents, o.results].every(Array.isArray)
    );
};

/** Estilo dos gritos: quem nunca escolheu em Configurações fica no padrão (o Novo). */
export function withCryDefault(settings: Settings): Settings {
    return settings.criesChosen ? settings : { ...settings, cries: DEFAULT_SETTINGS.cries };
}

/** Campo de configuração novo: o save antigo não tem, e o `merge` do persist troca as configurações inteiras. */
export function withSettingDefaults(settings: Settings): Settings {
    return { ...settings, musicVolume: settings.musicVolume ?? DEFAULT_SETTINGS.musicVolume };
}

/** Versão atual do save (a mesma do `persist`). */
export const SAVE_VERSION = 10;

/**
 * Álbum de edições pra quem já jogava (v9): o que dá pra saber do save. Quem jogou ganha a Normal (quase toda carta
 * é Normal); o Hall da Fama dá a Shiny; as copas guardadas dão a edição de cada carta que jogou (a Destaque só se
 * jogou depois de virar Destaque). `normal` = false (ao abrir o jogo): só as edições especiais, sem dar a Normal a quem
 * só jogou com carta especial.
 */
export function backfillEditions(
    dex: Dex,
    hall: HallEntry[],
    runs: (RunState | null | undefined)[],
    normal = true,
): Dex {
    const got: [number, number][] = normal ? Object.keys(dex).map((id) => [Number(id), EDITION_BIT.normal]) : [];
    for (const h of hall) for (const p of h.squad) if (p.shiny) got.push([p.speciesId, EDITION_BIT.shiny]);
    for (const r of runs) {
        if (!r) continue;
        for (const res of r.results)
            for (const line of res.stats?.players ?? []) {
                const card = r.picks.find((p) => p.uid === line.uid);
                if (!card || line.minutes < 1) continue;
                const starAt = r.results.find((x) => x.destaqueUid === card.uid)?.stage ?? Infinity;
                const asPlayed =
                    card.special?.kind === 'destaque' && res.stage <= starAt ? { ...card, special: null } : card;
                got.push([line.speciesId, editionBits(asPlayed)]);
            }
    }
    return recordEditions(dex, got);
}

/**
 * Linhas da partida pra Pokédex, com o lado `side` como time 0: quem evoluiu em campo jogou com as duas formas (a
 * linha já vem com a forma nova; a de antes entra com os minutos até a evolução e a nova fica só com o resto, sem
 * dobrar a passagem). Copa e Duelo passam por aqui.
 */
export function dexLines(m: MatchResult, side: 0 | 1 = 0, all: PlayerLine[] = playerLines(m)): DexLine[] {
    const lines = side === 0 ? all : all.map((l) => ({ ...l, team: (1 - l.team) as 0 | 1 }));
    const preEvo = m.events.flatMap((e) => {
        if (e.type !== 'evolve' || e.team !== side) return [];
        const line = lines.find((l) => l.team === 0 && l.uid === e.uid);
        const inAt = m.events.find((x) => x.type === 'sub' && x.inUid === e.uid)?.minute ?? 0;
        if (!line) return [];
        const minutes = Math.max(0, Math.min(line.minutes, Math.round(e.minute - inAt)));
        // evoluiu no apito inicial ou no último minuto: a forma que ficou segundos em quadra também jogou
        const evoForm = playedLine(line);
        return [
            {
                ...line,
                speciesId: e.from,
                minutes,
                rating: 0,
                stats: { ...line.stats, goals: 0, assists: 0 },
                evoForm,
            },
        ];
    });
    const rest = lines.map((l) => {
        const pre = l.team === 0 && preEvo.find((x) => x.uid === l.uid);
        return pre ? { ...l, minutes: l.minutes - pre.minutes, evoForm: pre.evoForm } : l;
    });
    return [...rest, ...preEvo];
}

/**
 * Quem evoluiu em quadra numa versão antiga ficou com só uma das formas como "jogou" na Pokédex: a carta evoluída
 * (`evolved`) das copas guardadas prova que a forma nova jogou, e as evoluções do resumo de cada partida provam que a
 * forma de antes também (ela jogou até evoluir), com a figurinha da carta. Só copas que estão no save (a atual e as
 * guardadas), não o Hall.
 */
export function markEvolvedPlayed(dex: Dex, runs: (RunState | null | undefined)[]): Dex {
    let out: Dex | null = null;
    const stickers: [number, number][] = [];
    // figurinha da carta como ela é (Destaque fica de fora: pode ter vindo depois da evolução)
    const bits = (p: PokemonInstance | undefined) =>
        p ? editionBits({ shiny: p.shiny, special: p.special?.kind === 'destaque' ? null : p.special }) : 0;
    const mark = (id: number, card: PokemonInstance | undefined) => {
        if (card) stickers.push([id, bits(card)]);
        if (((out ?? dex)[id]?.matches ?? 0) > 0) return;
        out ??= { ...dex };
        out[id] = { ...(out[id] ?? EMPTY_ENTRY), matches: 1 };
    };
    for (const r of runs) {
        for (const p of r?.picks ?? []) if (p.evolved) mark(p.speciesId, p);
        for (const res of r?.results ?? [])
            for (const e of res.stats?.digest?.evolutions ?? [])
                mark(
                    e.from,
                    r?.picks.find((p) => p.uid === e.uid),
                );
    }
    return recordEditions(out ?? dex, stickers);
}

/**
 * XP do treinador no apito (xp.ts; com a bandeira desligada, nada). `before` = o save de antes da partida (o XP guardado
 * ou o retroativo, e as missões de antes); `after` = o de agora (o dia, as missões novas e o Time Ultimate dos prêmios).
 */
function xpAfter(before: GameStore, after: GameStore, gain: number) {
    if (!xpOn()) return null;
    const now = utNow();
    return awardXp({
        records: after.records,
        ultimate: after.ultimate,
        stored: storedXp(before),
        missions: [missionsXp(before.profile.missionsDone), missionsXp(after.profile.missionsDone)],
        gain,
        today: dayNo(dailyDay(new Date(now))),
        now,
    });
}

/**
 * Recordes que o Hall da Fama já prova: juntar nuvem e aparelho pelo maior de cada número podia deixar 2 títulos no
 * Hall e 1 no Perfil (e a missão contando 2). Copas nunca ficam abaixo dos títulos.
 */
export function settleRecords(r: Records, hall: HallEntry[]): Records {
    const titles = Math.max(r.titles, hall.length);
    const perfect = Math.max(r.perfect, hall.filter((h) => h.perfect).length);
    const cups = Math.max(r.cups, titles);
    return titles === r.titles && perfect === r.perfect && cups === r.cups ? r : { ...r, titles, perfect, cups };
}

/**
 * Missões que o save já garante (sem aviso: é retroativo). Feitos de partida contam pelas partidas guardadas nas
 * copas do save (o resumo de cada uma); o resto sai de recordes, Pokédex, golpes, carreira e Hall da Fama.
 */
export function withUnlocks(saved: PersistedSave): PersistedSave {
    const records = settleRecords(saved.records, saved.hall);
    const save = records === saved.records ? saved : { ...saved, records };
    const runs = [save.run, ...save.parkedRuns];
    const fresh = newMissions(
        { ...save, runs, done: save.profile.missionsDone },
        runs.flatMap((r) => r?.results ?? []).map(stageView),
    );
    // selo NOVO: save de antes dele conta o que já tinha como visto (depois das missões retroativas)
    return withAmbBaseline(
        withCoachBaseline(
            withSeenBaseline(
                fresh.length
                    ? { ...save, profile: { ...save.profile, missionsDone: [...save.profile.missionsDone, ...fresh] } }
                    : save,
            ),
        ),
    );
}

/**
 * Atualiza um save antigo (ou importado de um arquivo) para o formato atual. Versões antigas tinham outro
 * formato de draft: descarta a run e mantém o resto. Na v5 a Pokédex nasce com o que dá para tirar da copa
 * em andamento, e quem já jogava não vê o passo a passo de boas-vindas de novo.
 */
export function migrateSave(old: Partial<PersistedSave>, version: number): PersistedSave {
    const settings = withCryDefault({ ...DEFAULT_SETTINGS, ...old.settings });
    const records = old.records ?? { cups: 0, titles: 0, perfect: 0 };
    // a copa em andamento passa pela mesma conferência das guardadas (achado U-14): estragada (nuvem ou backup editado)
    // travava o jogo ao abrir; sai, e o resto do save fica
    const run =
        version < 3 || !old.run || !runShapeOk(old.run) ? null : { ...old.run, lockedTeam: old.run.lockedTeam ?? null };
    const profile: Profile = {
        ...DEFAULT_PROFILE,
        ...(version < 5 && run ? { clubName: run.teamName, clubTag: tagFromName(run.teamName) } : {}),
        ...old.profile,
    };
    // v7: treinador e títulos (saves e nuvem antigos não têm; listas estragadas viram vazias)
    if (!Array.isArray(profile.missionsDone)) profile.missionsDone = [];
    if (!Array.isArray(profile.redeemedTitles)) profile.redeemedTitles = [];
    // sinergias secretas (0.9.54): campo opcional; lista estragada ou id que não existe sai
    if (profile.combosFound !== undefined) profile.combosFound = combosFoundOf(profile);
    let dex: Dex = old.dex ?? {};
    if (version < 5 && run) {
        dex = markSeen(
            dex,
            run.picks.map((p) => p.speciesId),
        );
        for (const r of run.results) {
            const lines = (r.stats?.players ?? []).map((p) => ({
                team: 0 as const,
                speciesId: p.speciesId,
                minutes: p.minutes,
                rating: p.rating,
                stats: { goals: p.goals, assists: p.assists },
            }));
            dex = recordMatchInDex(dex, lines as unknown as PlayerLine[], r.won);
        }
        dex = markOvr(
            dex,
            run.picks.map((p): [number, number] => [p.speciesId, viewInstance(p).overall]),
        );
    }
    // v9: álbum de edições (retroativo)
    const hall = Array.isArray(old.hall) ? old.hall.slice(0, MAX_HALL) : [];
    const parkedRuns =
        version < 3 || !Array.isArray(old.parkedRuns)
            ? []
            : old.parkedRuns
                  .filter(runShapeOk)
                  .map((r) => ({ ...r, lockedTeam: r.lockedTeam ?? null }))
                  .slice(0, MAX_PARKED);
    if (version < 9) dex = backfillEditions(dex, hall, [run, ...parkedRuns]);
    // Copa do Dia anulada (`DAILY_ANULADAS`): sai a entrada e a copa em andamento daquele dia (save e nuvem passam aqui)
    const dia = dropAnnulledDaily({ daily: Array.isArray(old.daily) ? old.daily : [], run, parkedRuns });
    return withUnlocks({
        run: dia.run,
        settings,
        // 0.11.0: recordes de partida nascem dos placares do Hall (tally.ts)
        records: seedBests(records, hall),
        profile,
        dex,
        moves: old.moves ?? {},
        career: { ...EMPTY_CAREER, ...old.career },
        onboarded: old.onboarded ?? (version < 5 && (records.cups > 0 || !!run)),
        // campo opcional (saves e versões anteriores não têm): copas guardadas válidas, no máximo MAX_PARKED
        parkedRuns: dia.parkedRuns,
        // v6: Hall da Fama
        hall,
        // v8: histórico dos duelos amistosos
        duels: Array.isArray(old.duels)
            ? old.duels.filter((x) => x && typeof x.id === 'string').slice(0, MAX_DUELS)
            : [],
        // Copa do Dia (campo novo, opcional: saves antigos não têm)
        daily: dia.daily,
        // Álbum de cartas (opcional): o fichário da 0.8.8 vira álbum; save de antes dele nasce das copas e do Hall
        binder: binderOf({ ...old, run, parkedRuns, hall }),
        // v10: Time Ultimate (fatia própria; save de antes nasce com a fatia vazia e os 2 pacotes de boas-vindas)
        ultimate: ultimateOf(old.ultimate),
    });
}

export const useGame = create<GameStore>()(
    persist(
        screenTransition((setState, getState) => {
            const updateRun = (patch: Partial<RunState>) => {
                const run = getState().run;
                if (run) setState({ run: { ...run, ...patch } });
            };
            /** Pokédex com estas espécies marcadas como vistas. */
            const seenDex = (list: { speciesId: number }[]) => {
                const dex = getState().dex;
                // guarda quem era novo antes de gravar o "visto" (selo NOVO das cartas que acabaram de nascer)
                freshSpecies.clear();
                for (const p of list) if (!dex[p.speciesId]) freshSpecies.add(p.speciesId);
                return markSeen(
                    dex,
                    list.map((p) => p.speciesId),
                );
            };
            const ovrOf = (p: PokemonInstance): [number, number] => [p.speciesId, viewInstance(p).overall];
            /** O que muda no save quando chega carta nova (recompensa ou Mercado): Ícones, álbum e nota na Pokédex. */
            const gained = (run: RunState, picks: PokemonInstance[], from: 'recompensa' | 'mercado') => {
                const changed = picks.filter((p) => !run.picks.includes(p));
                const incoming = changed.filter((p) => !run.picks.some((o) => o.uid === p.uid));
                const { records } = getState();
                // Ícone que chega como reforço também conta nos Ícones escalados (como o do draft)
                const icons = incoming.filter((p) => p.special?.kind === 'icone').length;
                return {
                    ...(icons && { records: { ...records, icones: (records.icones ?? 0) + icons } }),
                    binder: binderAdd(getState().binder, incoming, { from, at: Date.now(), cup: run.seed }),
                    dex: markOvr(getState().dex, changed.map(ovrOf)),
                };
            };
            /** Saindo da recompensa: na Rota, o prêmio da casa, a pedra ou o mapa; no arcade, a escalação da próxima fase. */
            const afterReward = (run: RunState): Partial<GameStore> => {
                const done = { ...run, rewards: [], rivalPick: false };
                if (isLong(run)) {
                    // depois do 1 de 3 do rival, o prêmio da casa (MT ou item; o ₽ em dobro já entrou na vitória)
                    const node = currentNode(run);
                    const prize = run.rivalPick ? node?.prize : undefined;
                    if (prize === 'tm' || prize === 'item' || (prize === 'pokemon' && casaOf(node) === 'as'))
                        return { run: { ...done, rewards: rollRewards(done, 0) }, match: null, screen: 'reward' };
                    // a pedra do Jogo, por último (depois do rival e do prêmio da casa): quem usa, na tela do evento.
                    // Ninguém do time evolui com ela: vai direto pra Mochila (a linha no prêmio avisou), sem tela própria
                    const stone = stoneEvent(done);
                    const unused = stone?.event?.stone && !stoners(done, stone.event.stone).length;
                    if (unused)
                        return {
                            ...backToRoute({ ...done, bag: [...(done.bag ?? []), stone.event!.stone!] }),
                            match: null,
                        };
                    if (stone) return { run: { ...done, ...stone }, match: null, screen: 'event' };
                    return { ...backToRoute(done), match: null };
                }
                // arcade: sem ₽ nem Mercado desde 11/11/2026 (o Patrocínio vem na própria recompensa)
                return { run: toLineup(done), match: null, screen: 'lineup' };
            };
            return {
                screen: 'home',
                run: null,
                settings: DEFAULT_SETTINGS,
                records: { cups: 0, titles: 0, perfect: 0 },
                profile: { ...DEFAULT_PROFILE, seen: [], coach: [], ambLit: [] },
                dex: {},
                moves: {},
                career: EMPTY_CAREER,
                onboarded: false,
                parkedRuns: [],
                hall: [],
                binder: [],
                ultimate: newUltimate(),
                ultimateOpenPack: (now = utNow(), kind = 'mini') =>
                    getState().ultimateOpenMany(kind, 1, now)?.packs[0] ?? null,
                ultimateOpenMany: (kind, n, now = utNow()) => {
                    const r = openMany(getState().ultimate, now, kind, n);
                    if (!r.packs.length) return null;
                    const cards = r.packs.flatMap((p) => p.cards);
                    setState({
                        ultimate: r.u,
                        dex: markSeen(
                            getState().dex,
                            cards.map((c) => c.speciesId),
                        ),
                        // Álbum: as especiais novas (Shiny, Ícone) contam como as da Copa
                        binder: binderAdd(
                            getState().binder,
                            r.packs.flatMap((p) => p.cards.filter((_, i) => !p.repeat[i])),
                            { from: 'ultimate', at: now },
                        ),
                    });
                    return { packs: r.packs, full: r.full };
                },
                ultimateSeason: (now = utNow()) => {
                    const r = rollSeason(getState().ultimate, now);
                    if (r.u !== getState().ultimate) setState({ ultimate: r.u });
                },
                ultimateGift: (now = utNow()) => {
                    const u = natalGift(getState().ultimate, now);
                    if (!u) return false;
                    setState({ ultimate: u });
                    // a tela de prêmio (RewardReveal): o Pick de Natal grande no centro
                    const pick = u.picks.at(-1);
                    if (pick) pushReveals([{ item: { kind: 'pick', pick }, source: { kind: 'gift' } }]);
                    return true;
                },
                ultimateBuyCard: (speciesId) => {
                    const r = buyCard(getState().ultimate, speciesId);
                    if (!r) return null;
                    setState({ ultimate: r.u, dex: markSeen(getState().dex, [speciesId]) });
                    return r.card;
                },
                ultimateBuyPack: () => {
                    const u = buyPack(getState().ultimate);
                    if (u) setState({ ultimate: u });
                    return !!u;
                },
                ultimateAckReset: () => setState({ ultimate: { ...getState().ultimate, resetNotice: false } }),
                ultimateChoosePick: (uid, cardUid) => {
                    const now = utNow();
                    const r = choosePick(getState().ultimate, uid, cardUid, now);
                    if (!r) return null;
                    setState({
                        ultimate: r.u,
                        dex: markSeen(getState().dex, [r.card.speciesId]),
                        ...(!r.repeat && {
                            binder: binderAdd(getState().binder, [r.card], { from: 'ultimate', at: now }),
                        }),
                    });
                    return r.card;
                },
                ultimateBuyPick: (metal) => {
                    const u = buyPick(getState().ultimate, metal);
                    if (u) setState({ ultimate: u });
                    return !!u;
                },
                ultimateStartEvo: (uid, path) => {
                    const u = startEvo(getState().ultimate, uid, path);
                    if (u) setState({ ultimate: u });
                },
                ultimateDropEvo: (uid) => setState({ ultimate: dropEvo(getState().ultimate, uid) }),
                ultimateEvolve: (uid) => {
                    const r = evolveCard(getState().ultimate, uid);
                    if (!r) return null;
                    const evolved = r.card.speciesId !== r.from.speciesId;
                    setState({
                        ultimate: r.u,
                        ...(evolved && {
                            dex: markSeen(getState().dex, [r.card.speciesId]),
                            binder: binderAdd(getState().binder, [r.card], { from: 'evolucao', at: Date.now() }),
                        }),
                    });
                    return { from: r.from, card: r.card };
                },
                ultimateTeam: (patch) => {
                    const u = getState().ultimate;
                    setState({ ultimate: firstStep({ ...u, team: { ...u.team, ...patch } }, 'lineup') });
                },
                ultimateSetMember: (i, uid) => {
                    const u = getState().ultimate;
                    setState({ ultimate: firstStep({ ...u, team: setMember(u.team, i, uid) }, 'lineup') });
                },
                ultimateStart: (live) =>
                    setState({
                        ultimate: {
                            ...getState().ultimate,
                            live: { ...live, orders: [], tick: 0, engine: ENGINE_VERSION },
                        },
                    }),
                ultimateSaveLive: (patch) => {
                    const u = getState().ultimate;
                    if (!u.live) return;
                    setState({
                        ultimate: {
                            ...u,
                            live: { ...u.live, orders: patch.orders ?? u.live.orders, tick: patch.tick ?? u.live.tick },
                        },
                    });
                },
                ultimateFinish: (m) => {
                    const before = getState();
                    const u = before.ultimate;
                    if (!u.live) return;
                    const live = u.live;
                    const ultimate = finishMatch(u, m, utNow());
                    // partida normal (o Draft do UT tem a campanha dele): o painel do prêmio é desta partida
                    const last = !live.draft && ultimate.played > u.played ? ultimate.last : null;
                    const won = last ? last.outcome === 'win' : m.winner === 0;
                    // Pokédex: a partida conta como na Copa (jogos, gols e vitórias de cada espécie: selos Folha e Holo;
                    // 0.11.0, antes só marcava "jogou"); o rival fica visto
                    const lines = dexLines(m, 0);
                    const squad = [...live.home.lineup, ...live.home.bench];
                    const dex = recordEditions(
                        recordMatchInDex(before.dex, lines, won),
                        lines.flatMap((l) => {
                            const card = playedLine(l) && squad.find((p) => p.uid === l.uid);
                            return card ? [[l.speciesId, editionBits(card)] as [number, number]] : [];
                        }),
                    );
                    const gain = matchXp({ won, goals: m.score[0] });
                    if (!last) {
                        // o Draft do UT tem a campanha dele: o XP entra calado (a barra de cima mostra)
                        setState({ dex, ultimate });
                        const x = xpAfter(before, getState(), gain);
                        if (x) setState({ records: x.records, ultimate: x.ultimate });
                        return;
                    }
                    // gols do UT na carreira das medalhas e do Perfil (a prévia, temporada 0, fica fora como as partidas)
                    const r = before.records;
                    const counted = u.season >= 1;
                    const records = counted
                        ? {
                              ...r,
                              utGoalsFor: (r.utGoalsFor ?? 0) + m.score[0],
                              utGoalsAgainst: (r.utGoalsAgainst ?? 0) + m.score[1],
                              utPens: (r.utPens ?? 0) + (won && m.shootout ? 1 : 0),
                              utTracked: (r.utTracked ?? 0) + 1,
                          }
                        : r;
                    setState({ dex, ultimate, records });
                    const x = xpAfter(before, getState(), gain);
                    if (x) setState({ records: x.records, ultimate: x.ultimate });
                    // a contagem do fim: Fichas, a barra do passe, as Evoluções que andaram, recordes e medalhas
                    const card = new Map(ultimate.cards.map((c) => [c.uid, c]));
                    const evos = ultimate.evos.flatMap((e): EvoCount[] => {
                        const was = u.evos.find((b) => b.uid === e.uid && b.step === e.step);
                        const c = card.get(e.uid);
                        if (!was || !c || e.prog.goals <= was.prog.goals) return [];
                        const of = evoGoalsNeed(e);
                        return [
                            {
                                uid: e.uid,
                                speciesId: c.speciesId,
                                shiny: !!c.shiny,
                                role: e.role,
                                from: was.prog.goals,
                                to: e.prog.goals,
                                of,
                            },
                        ];
                    });
                    const pass = last.pass
                        ? { from: u.pass.pts, to: ultimate.pass.pts, step: PASS_STEP, marks: last.marks ?? [] }
                        : undefined;
                    const after = getState();
                    const t = buildTally(
                        utTallyKey(ultimate),
                        after.records,
                        matchFacts(m, won, playerLines(m), [teamAverage(live.home), teamAverage(live.rival)]),
                        medalViewOf(before),
                        medalViewOf(after),
                        last.fichas > 0 || !!pass || evos.length > 0 || !!x,
                        {
                            ...(x && { xp: x.count }),
                            ...(last.fichas > 0 && { fichas: last.fichas }),
                            ...(pass && { pass }),
                            ...(evos.length && { evos: evos.slice(0, 2) }),
                        },
                    );
                    setState({ records: t.records, tally: t.tally });
                },
                ultimateQuickSell: (uids) => setState({ ultimate: quickSell(getState().ultimate, uids) }),
                ultimateUndoSell: () => setState({ ultimate: undoSell(getState().ultimate) }),
                ultimateSwap: (uid) => setState({ ultimate: swapPending(getState().ultimate, uid) }),
                ultimateRedeem: (uid) => setState({ ultimate: redeem(getState().ultimate, uid) }),
                ultimateLock: (uid) => setState({ ultimate: toggleLock(getState().ultimate, uid) }),
                ultimateSbcPlace: (id, uid) => setState({ ultimate: sbcPlace(getState().ultimate, id, uid) }),
                ultimateSbcRemove: (id, uid) => setState({ ultimate: sbcRemove(getState().ultimate, id, uid) }),
                ultimateSbcDeliver: (id) => setState({ ultimate: sbcDeliver(getState().ultimate, id) }),
                ultimateDraftEnter: (formation) => {
                    const u = draftEnter(getState().ultimate, formation, utNow());
                    if (u) setState({ ultimate: u });
                    return !!u;
                },
                ultimateDraftPick: (uid) => setState({ ultimate: draftPick(getState().ultimate, uid) }),
                ultimateDraftClose: () => setState({ ultimate: draftClose(getState().ultimate) }),
                ultimateSeen: () => {
                    const u = getState().ultimate;
                    if (u.last && !u.last.seen) setState({ ultimate: { ...u, last: { ...u.last, seen: true } } });
                },
                duels: [],
                recordDuel: (rec) => {
                    const before = getState();
                    const { duels, records } = before;
                    // vitória nova (a mesma partida pode ser gravada de novo): conta uma vez só
                    const fresh = rec.result === 'win' && !duels.some((d) => d.id === rec.id && d.result === 'win');
                    setState({
                        duels: addDuel(duels, rec),
                        ...(fresh ? { records: { ...records, duelWins: duelWins(records, duels) + 1 } } : {}),
                    });
                    // XP: só as 3 primeiras do dia, cada partida uma vez (nem anulada)
                    const today = dailyDay(new Date(utNow()));
                    const ofToday = duels.filter((d) => d.result !== 'void' && dailyDay(new Date(d.date)) === today);
                    if (
                        rec.result === 'void' ||
                        duels.some((d) => d.id === rec.id) ||
                        ofToday.length >= XP_RULES.duelsPerDay
                    )
                        return;
                    const x = xpAfter(before, getState(), matchXp({ won: rec.result === 'win', goals: rec.score[0] }));
                    if (x) setState({ records: x.records, ultimate: x.ultimate });
                },
                recordLigaXp: (won, goals) => {
                    const s = getState();
                    const x = xpAfter(s, s, matchXp({ won, goals }));
                    if (x) setState({ records: x.records, ultimate: x.ultimate });
                },
                daily: [],
                startDaily: (ranked) => {
                    const s = getState();
                    const day = dailyDay();
                    if (s.daily.some((e) => e.day === day)) return;
                    // a copa em andamento não some: fica guardada (volta pela Home)
                    const parkedRuns =
                        isCupInProgress(s.run) && !s.run.daily
                            ? [s.run, ...s.parkedRuns].slice(0, MAX_PARKED)
                            : s.parkedRuns;
                    const daily = putDaily(closeDaily(s), { day, results: [], done: false, champion: false, ranked });
                    setState({ run: null, parkedRuns, daily });
                    getState().newRun(s.profile.clubName || 'Pallet FC', dailySeed(day), day);
                },
                markDailyReported: (day, n) =>
                    setState({ daily: getState().daily.map((e) => (e.day === day ? { ...e, reported: n } : e)) }),
                recordDuelDex: (m, side) => {
                    const lines = dexLines(m, side);
                    let dex = markPlayed(
                        getState().dex,
                        lines.filter(playedLine).map((l) => l.speciesId),
                    );
                    dex = markSeen(
                        dex,
                        lines.map((l) => l.speciesId),
                    );
                    setState({ dex });
                },
                match: null,
                unlockQueue: [],
                combosFresh: [],
                tally: null,

                go: (screen) => setState({ screen }),

                newRun: (teamName = getState().profile.clubName || 'Pallet FC', seed, daily, mode, rematchOf) => {
                    const lockOn = mode === 'longa' && !seed && !daily;
                    const lock = getState().records.routeLock ?? {
                        salt: Math.floor(Math.random() * 1e9).toString(36),
                        n: 0,
                    };
                    const runSeed = seed ?? (lockOn ? routeSeed(lock) : Math.floor(Math.random() * 1e9).toString(36));
                    const run: RunState = {
                        schemaVersion: 3,
                        seed: runSeed,
                        teamName,
                        status: 'formation',
                        formation: DEFAULT_FORMATION,
                        draftRound: 0,
                        draftSlot: null,
                        options: [],
                        rerolls: START_REROLLS,
                        rerollsUsed: 0,
                        picks: [],
                        lineup: ['', '', '', '', ''],
                        bench: Array(BENCH_SIZE).fill(''),
                        captainUid: null,
                        tactic: 'balanced',
                        opponents: mode
                            ? []
                            : daily && isNatalCup(daily)
                              ? natalOpponents(buildCupOpponents(runSeed), runSeed)
                              : buildCupOpponents(runSeed),
                        stage: 0,
                        results: [],
                        rewards: [],
                        lockedTeam: null,
                        live: null,
                        eventType: daily ? dailyEventType(daily) : weekEvent(),
                        startedAt: Date.now(),
                        ...(daily && { daily }),
                        ...(mode && !daily && newLongFields(runSeed)),
                        startCounts: {
                            seen: seenCount(getState().dex),
                            moves: movesFound(getState().moves, getState().dex),
                        },
                    };
                    // revanche: o draft já estava feito, vai direto pra escalação da 1ª partida com o time de antes
                    if (rematchOf) {
                        const { formation, picks, lineup, bench, captainUid, tactic, cornerPlan, cornerTakerUid } =
                            rematchOf;
                        Object.assign(run, {
                            status: 'lineup',
                            formation,
                            picks,
                            lineup,
                            bench,
                            captainUid,
                            tactic,
                            cornerPlan,
                            cornerTakerUid,
                            draftRound: rematchOf.draftRound,
                            rematch: true,
                        });
                    }
                    // a 1ª Copa Relâmpago da vida pula a tela de formação e começa no Losango (o padrão); a troca fica
                    // na escalação (jornadas da 0.10.1: menos uma tela antes do 1º Pokémon). Só a tela: o jogo é o mesmo
                    const firstCup =
                        !rematchOf && !mode && !daily && !getState().onboarded && getState().records.cups === 0;
                    // começar outra por cima de uma copa em jogo é abandonar a atual: a sequência de títulos zera;
                    // trocar uma Copa do Dia no meio por outra copa encerra a tentativa do dia
                    const { records } = getState();
                    setState({
                        run,
                        match: null,
                        screen: rematchOf ? 'lineup' : 'draft',
                        // a 1ª copa é a entrada no jogo (era o fim do passo a passo de boas-vindas)
                        onboarded: true,
                        daily: closeDaily(getState()),
                        ...((isCupInProgress(getState().run) || lockOn) && {
                            records: {
                                ...records,
                                ...(isCupInProgress(getState().run) && streakAfter(records, false)),
                                ...(lockOn && { routeLock: lock }),
                            },
                        }),
                    });
                    if (firstCup) getState().chooseFormation(DEFAULT_FORMATION);
                },

                rematch: () => {
                    const old = getState().run;
                    if (old?.status !== 'eliminated' || old.daily || old.mode) return;
                    getState().newRun(old.teamName, undefined, undefined, undefined, old);
                },

                abandonRun: () =>
                    setState({
                        daily: closeDaily(getState()),
                        run: null,
                        match: null,
                        screen: 'home',
                        records: { ...getState().records, ...streakAfter(getState().records, false) },
                    }),

                chooseFormation: (formation) => {
                    const run = getState().run;
                    if (run?.status !== 'formation') return;
                    const next: RunState = { ...run, formation, status: 'captain' };
                    next.options = rollCaptains(next);
                    setState({ run: next, dex: seenDex(next.options) });
                },

                chooseSlot: (slot) => {
                    const run = getState().run;
                    if (run?.status !== 'drafting') return;
                    // a vaga da vez já vem acesa (nextDraftSlot); tocar em outra vazia troca. As 3 de cada vaga saem da
                    // semente da rodada e da posição, então trocar e voltar mostra as mesmas (não é um sorteio a mais)
                    if (run.draftSlot?.zone === slot.zone && run.draftSlot.index === slot.index) return;
                    const zone = slot.zone === 'lineup' ? run.lineup : run.bench;
                    if (zone[slot.index] !== '') return;
                    const options = rollOptions(run, slot);
                    setState({ run: { ...run, draftSlot: slot, options }, dex: seenDex(options) });
                },

                pick: (uid, slotArg) => {
                    const run = getState().run;
                    if (!run || (run.status !== 'captain' && run.status !== 'drafting')) return;
                    const slot = run.status === 'captain' ? slotArg : run.draftSlot;
                    const choice = run.options.find((o) => o.uid === uid);
                    if (!slot || !choice) return;
                    const lineup = [...run.lineup];
                    const bench = [...run.bench];
                    const zone = slot.zone === 'lineup' ? lineup : bench;
                    if (zone[slot.index] !== '') return;
                    zone[slot.index] = choice.uid;
                    if (choice.special?.kind === 'icone') {
                        const records = getState().records;
                        setState({ records: { ...records, icones: (records.icones ?? 0) + 1 } });
                    }
                    const next: RunState = {
                        ...run,
                        picks: [...run.picks, choice],
                        lineup,
                        bench,
                        draftRound: run.draftRound + 1,
                        draftSlot: null,
                        options: [],
                        captainUid: run.status === 'captain' ? choice.uid : run.captainUid,
                        status: 'drafting',
                    };
                    const dex = markOvr(getState().dex, [ovrOf(choice)]);
                    const binder = binderAdd(getState().binder, [choice], {
                        from: 'draft',
                        at: Date.now(),
                        cup: run.seed,
                    });
                    if (isDraftComplete(next) || next.picks.length >= DRAFT_PICKS) {
                        // Copa longa: o time pronto vai pro mapa; a rápida, pra escalação da 1ª partida
                        next.status = isLong(next) ? 'map' : 'lineup';
                        setState({ run: next, screen: next.status, dex, binder });
                    } else {
                        setState({ run: next, dex, binder });
                    }
                },

                reroll: () => {
                    const run = getState().run;
                    if (!run || run.rerolls <= 0 || !run.options.length) return;
                    const next: RunState = { ...run, rerolls: run.rerolls - 1, rerollsUsed: run.rerollsUsed + 1 };
                    if (run.status === 'captain') next.options = rollCaptains(next);
                    else if (run.status === 'drafting' && run.draftSlot)
                        next.options = rollOptions(next, run.draftSlot);
                    else return;
                    setState({ run: next, dex: seenDex(next.options) });
                },

                autoDraft: (captainUid) => {
                    const run = getState().run;
                    if (!run || !['formation', 'captain', 'drafting'].includes(run.status)) return;
                    updateRun({ autoFrom: run.autoFrom ?? run.draftRound });
                    if (run.status === 'formation') getState().chooseFormation(run.formation);
                    // mesmo caminho da mão (vaga → opções → assinar): dex, recordes e estatísticas iguais
                    for (let guard = 0; guard <= DRAFT_PICKS; guard++) {
                        const r = getState().run;
                        if (r?.status === 'captain') {
                            const slots = r.lineup.map((_, index) => ({ zone: 'lineup' as const, index }));
                            const options = r.options.filter((o) => o.uid === captainUid);
                            const pool = options.length ? options : r.options;
                            const fit = bestFit(
                                pool,
                                slots.map((sl) => slotRole(r, sl)),
                            );
                            getState().pick(pool[fit.option].uid, slots[fit.role]);
                        } else if (r?.status === 'drafting') {
                            if (!r.draftSlot) getState().chooseSlot(nextDraftSlot(r));
                            const now = getState().run!;
                            if (!now.draftSlot || !now.options.length) return;
                            getState().pick(
                                now.options[bestFit(now.options, [slotRole(now, now.draftSlot)]).option].uid,
                            );
                        } else break;
                    }
                    // time todo no automático (no máximo o capitão na mão): no fim, os melhores em quadra
                    const done = getState().run;
                    if (!done || !isDraftComplete(done) || (run.autoFrom ?? run.draftRound) > 1) return;
                    const uids = [...done.lineup, ...done.bench];
                    const byUid = new Map(done.picks.map((p) => [p.uid, p]));
                    const order = bestLineup(
                        uids.map((u) => byUid.get(u)!),
                        formationOf(done.formation).slots,
                        uids.indexOf(done.captainUid ?? ''),
                    );
                    updateRun({ lineup: order.map((i) => uids[i]), bench: uids.filter((_, i) => !order.includes(i)) });
                },

                swapSlots: (a, b) => {
                    const run = getState().run;
                    // Rota Índigo: quem está fora (lesão, Creche) não entra em quadra
                    if (!run || putsOutOnCourt(run, a, b)) return;
                    const lineup = [...run.lineup];
                    const bench = [...run.bench];
                    const zone = (r: SlotRef) => (r.zone === 'lineup' ? lineup : bench);
                    const tmp = zone(a)[a.index];
                    zone(a)[a.index] = zone(b)[b.index];
                    zone(b)[b.index] = tmp;
                    // vaga vazia do banco (alguém saiu na Copa longa) não vai pra quadra
                    if (lineup.filter((u) => !u).length > run.lineup.filter((u) => !u).length) return;
                    updateRun({ lineup, bench });
                },

                setFormation: (formation) => updateRun({ formation }),
                setTactic: (tactic) => updateRun({ tactic }),
                setCorner: (patch) => updateRun(patch),

                moveItem: (fromUid, toUid) => {
                    const run = getState().run;
                    if (!run || fromUid === toUid) return;
                    const from = run.picks.find((p) => p.uid === fromUid);
                    const to = run.picks.find((p) => p.uid === toUid);
                    if (!from?.item || !to) return;
                    const picks = run.picks.map((p) => {
                        if (p.uid === fromUid) return { ...p, item: to.item ?? null };
                        if (p.uid === toUid) return { ...p, item: from.item };
                        return p;
                    });
                    updateRun({ picks });
                },

                chooseMoves: (uid, moves) => {
                    const run = getState().run;
                    if (run?.status !== 'lineup' || run.lockedTeam) return;
                    const mon = run.picks.find((p) => p.uid === uid);
                    const next = mon && chooseMovesOf(mon, moves);
                    if (next) updateRun({ picks: run.picks.map((p) => (p.uid === uid ? next : p)) });
                },

                setCaptain: (uid) => {
                    const run = getState().run;
                    if (run?.status !== 'lineup' || run.lockedTeam || !run.lineup.includes(uid)) return;
                    updateRun({ captainUid: uid });
                },

                setMatch: (match) => setState({ match }),

                lockMatch: (team) => {
                    const run = getState().run;
                    // titular que está fora não joga: a escalação pede pra trocar antes (nada automático)
                    if (run?.status === 'lineup' && !run.lockedTeam && !run.lineup.some((u) => isOut(run, u))) {
                        const opp = run.opponents[run.stage];
                        setState({
                            run: {
                                ...run,
                                lockedTeam: team,
                                live: { stage: run.stage, orders: [], tick: 0, engine: ENGINE_VERSION },
                            },
                            dex: opp ? seenDex([...opp.lineup, ...opp.bench]) : getState().dex,
                        });
                    }
                },

                saveLive: (patch) => {
                    const run = getState().run;
                    if (run?.status !== 'lineup' || !run.lockedTeam) return;
                    const live = liveOf(run) ?? { stage: run.stage, orders: [], tick: 0, engine: ENGINE_VERSION };
                    updateRun({ live: { ...live, ...patch } });
                },

                recordResult: (m) => {
                    const { run, records, career, moves } = getState();
                    // só registra partidas da fase atual de uma run em escalação (evita resultado "fantasma")
                    if (run?.status !== 'lineup' || run.results.some((r) => r.stage === run.stage)) return;
                    const before = getState();
                    const won = m.winner === 0;
                    // carta Destaque (só na vitória: na eliminação a copa acaba e a carta não teria onde jogar).
                    // O craque vira Destaque; se já é, sobe de nível jogando muito (nota 8+, até o 3); senão o
                    // prêmio vai pro melhor do time que ainda não tem edição. Ícone e Evento também levam: seguem
                    // com a edição e ganham o selo "MVP n" (o 2º e o 3º pedem nota 8+, como o Destaque).
                    const lines = playerLines(m);
                    const ranked = everyoneIn(m)
                        .filter((p) => p.team === 0 && mvpScore(p) > 0)
                        .sort((a, b) => mvpScore(b) - mvpScore(a))
                        .flatMap((p) => run.picks.filter((i) => i.uid === p.uid));
                    const star = ranked[0];
                    const starRating = lines.find((l) => l.team === 0 && l.uid === star?.uid)?.rating ?? 0;
                    const levelUp =
                        star?.special?.kind === 'destaque' &&
                        (star.special.level ?? 1) < DESTAQUE_MAX_LEVEL &&
                        starRating >= DESTAQUE_LEVEL_UP_RATING;
                    // Ícone/Evento sem selo leva como carta sem edição; com selo, só sobe sendo o craque com nota 8+
                    const mvpTaker = (p: PokemonInstance) =>
                        mvpOpen(p) && (!p.special?.level || (p === star && starRating >= DESTAQUE_LEVEL_UP_RATING));
                    const winner = levelUp ? star : ranked.find((p) => !p.special || mvpTaker(p));
                    const destaqueUid = won && SPECIALS_LIVE && winner ? winner.uid : null;
                    const destaqueLevel = levelUp ? (star.special?.level ?? 1) + 1 : 1;
                    // quem evoluiu no meio da partida continua evoluído pelo resto da copa
                    const evolved = new Map(
                        m.events.flatMap((e) => (e.type === 'evolve' && e.team === 0 ? [[e.uid, e] as const] : [])),
                    );
                    const picks = run.picks.map((p) => {
                        let out = p;
                        const evo = evolved.get(p.uid);
                        if (evo) out = { ...evolveInstance(out, evo.into, evo.role), evo: 0 };
                        else {
                            // barra de evolução da copa: soma o que ele fez nesta partida (quem ainda pode evoluir)
                            const line = lines.find((l) => l.team === 0 && l.uid === p.uid && l.minutes > 0);
                            if (line && evolutionTarget(p.speciesId, p.uid) !== null) {
                                const evo = Math.round(evoProgress(p, line.stats, line.role as Position) * 10) / 10;
                                // Pedra Eterna: a barra para no limite e a partida guardada vira carga
                                out = holdsEvolution(p)
                                    ? holdCharge(out, evo, evoThreshold(run.sponsors))
                                    : { ...out, evo };
                            }
                        }
                        if (p.uid === destaqueUid)
                            out = {
                                ...out,
                                special:
                                    p.special?.kind === 'icone' || p.special?.kind === 'evento'
                                        ? { ...p.special, level: (p.special.level ?? 0) + 1 }
                                        : {
                                              kind: 'destaque' as const,
                                              ...(destaqueLevel > 1 && { level: destaqueLevel }),
                                          },
                            };
                        return out;
                    });
                    const totals = [teamTotals(lines, 0), teamTotals(lines, 1)];
                    const result: StageResult = {
                        stage: run.stage,
                        opponent: run.opponents[run.stage].name,
                        score: m.score,
                        shootout: m.shootout,
                        won,
                        destaqueUid,
                        stats: {
                            possession: [m.possession[0], m.possession[1]],
                            shots: [totals[0].shots, totals[1].shots],
                            shotsOnTarget: [totals[0].shotsOnTarget, totals[1].shotsOnTarget],
                            players: lines
                                .filter((l) => l.team === 0)
                                .map((l) => ({
                                    uid: l.uid,
                                    speciesId: l.speciesId,
                                    ...(l.shiny && { shiny: true }),
                                    name: l.name,
                                    role: l.role,
                                    rating: l.rating,
                                    minutes: l.minutes,
                                    distance: l.distance,
                                    goals: l.stats.goals,
                                    assists: l.stats.assists,
                                    shots: l.stats.shots,
                                    passes: l.stats.passes,
                                    passesCompleted: l.stats.passesCompleted,
                                    tacklesWon: l.stats.tacklesWon,
                                    interceptions: l.stats.interceptions,
                                    saves: l.stats.saves,
                                    movesUsed: l.stats.movesUsed,
                                })),
                            digest: matchDigest(m),
                        },
                    };
                    if (run.lockedTeam && result.stats?.digest?.goals.some((g) => g.team === 0 && !g.ownGoal))
                        result.replay = {
                            team: run.lockedTeam,
                            orders: liveOf(run)?.orders ?? [],
                            engine: ENGINE_VERSION,
                        };
                    const last = isFinalStage(run);
                    result.final = last;
                    // Rota: prêmio "₽ em dobro" (sem a tela da recompensa), Equipe Rocket vencida e a aposta do Blue
                    const bonus = isLong(run) ? longMatchBonus(run, m.score, won) : {};
                    if (Object.keys(bonus).length) result.bonus = bonus;
                    // Jogo vencido (ROTA_RULES.rivalEveryJogo): primeiro o 1 de 3 do time rival, depois o prêmio da casa
                    const rivalPick =
                        won &&
                        ROTA_RULES.rivalEveryJogo &&
                        isLong(run) &&
                        !run.fight &&
                        run.stage < GROUP_START &&
                        currentNode(run)?.kind === 'jogo';
                    // Rota Índigo: nas eliminatórias (mapa) a 1ª derrota é um cartão amarelo (volta pro mapa) e a 2ª, o
                    // vermelho; no grupo a derrota só dá menos pontos, e quem não fica entre os 2 primeiros sai na 3ª rodada
                    const longRun = isLong(run);
                    const forgiven = forgivenLoss(run, won);
                    if (forgiven) result.forgiven = true;
                    const yellow =
                        !won && !forgiven && longRun && run.stage < GROUP_START && (run.cards ?? 0) < YELLOW_CARDS;
                    const inGroup = longRun && isGroupStage(run.stage);
                    const groupOut =
                        inGroup &&
                        run.stage === FINAL_MATCH - 1 &&
                        !groupQualified(groupTable({ ...run, results: [...run.results, result] }, 0));
                    const status: RunStatus = groupOut
                        ? 'eliminated'
                        : won
                          ? last
                              ? 'champion'
                              : rivalPick || prizeScreen(run)
                                ? 'reward'
                                : 'map'
                          : yellow || forgiven
                            ? 'map'
                            : inGroup
                              ? 'group'
                              : 'eliminated';
                    const next: RunState = {
                        ...run,
                        picks,
                        results: [...run.results, result],
                        status,
                        lockedTeam: null,
                        live: null,
                        ...(yellow && { cards: (run.cards ?? 0) + 1 }),
                        ...(isLong(run) && { out: tickOut(run.out), bet: null, rivalPick }),
                        // na longa o ₽ da vitória entra na hora (os juros só quando você entra num Mercado)
                        ...(isLong(run) && {
                            money: Math.max(
                                0,
                                (run.money ?? 0) +
                                    (won ? longWinEarnings(m.score, run.sponsors, jogoPays(run)).total : 0) +
                                    bonusTotal(bonus),
                            ),
                        }),
                    };
                    if (next.status === 'map') next.fight = null;
                    // Jogo vencido sem tela de prêmio (₽ em dobro): a pedra dele vem direto; se ninguém do time usa, vai
                    // pra Mochila com a nota no mapa (como no prêmio, sem tela própria)
                    const stone = won && next.status === 'map' ? stoneEvent(next) : null;
                    if (stone?.event?.stone && !stoners(next, stone.event.stone).length) {
                        next.bag = [...(next.bag ?? []), stone.event.stone];
                        next.eventNote = { id: 'pedra', choice: 'guardar', cost: 0 };
                    } else if (stone) Object.assign(next, stone);
                    // Ovo da Creche: uma partida a menos; na hora dele, nasce no banco
                    if (next.egg) {
                        if (next.egg.left > 1) next.egg = { ...next.egg, left: next.egg.left - 1 };
                        else {
                            const baby = createInstance(next.egg.speciesId, new Rng(run.seed, `egg-${run.stage}`));
                            next.picks = [...next.picks, baby];
                            // na 1ª vaga vazia do banco (a que o Ovo deixou); save antigo, sem vaga: no fim
                            const free = next.bench.indexOf('');
                            next.bench =
                                free < 0
                                    ? [...next.bench, baby.uid]
                                    : next.bench.map((u, i) => (i === free ? baby.uid : u));
                            next.egg = null;
                            next.eventNote = { id: 'ovo', choice: 'nasceu', target: baby.uid, cost: 0 };
                        }
                    }
                    if (status === 'reward') next.rewards = rollRewards(next, 0);
                    // Pokédex: seu time (1+ minuto) "jogou", o rival e as recompensas ficam "vistos"
                    const forDex = dexLines(m, 0, lines);
                    let dex = recordMatchInDex(getState().dex, forDex, won);
                    // álbum: a edição de cada carta que jogou (como ela entrou: o Destaque desta partida conta na próxima)
                    dex = recordEditions(
                        dex,
                        forDex.flatMap((l) => {
                            const card = playedLine(l) && run.picks.find((p) => p.uid === l.uid);
                            return card ? [[l.speciesId, editionBits(card)] as [number, number]] : [];
                        }),
                    );
                    dex = markSeen(
                        dex,
                        [...evolved.values()].map((e) => e.into),
                    );
                    dex = markSeen(
                        dex,
                        next.rewards.flatMap((r) => (r.kind === 'pokemon' ? [r.inst.speciesId] : [])),
                    );
                    dex = markOvr(dex, picks.filter((p) => evolved.has(p.uid) || p.uid === destaqueUid).map(ovrOf));
                    if (status === 'champion') {
                        const played = next.results.flatMap((r) => [
                            ...(r.stats?.players ?? []).filter((p) => p.minutes >= 1).map((p) => p.speciesId),
                            ...(r.stats?.digest?.evolutions ?? []).map((e) => e.from),
                        ]);
                        dex = recordTitleInDex(dex, played);
                    }
                    const ended = status === 'eliminated' || status === 'champion';
                    if (ended) next.endedAt = Date.now();
                    // fichário: a carta nova da evolução, o Destaque/MVP desta partida e, no título, o elenco campeão
                    const at = Date.now();
                    let binder = binderAdd(
                        getState().binder,
                        picks.filter((p) => evolved.has(p.uid)),
                        { from: 'evolucao', at, cup: run.seed },
                    );
                    binder = binderAdd(
                        binder,
                        picks.filter((p) => p.uid === destaqueUid && !evolved.has(p.uid)),
                        { from: 'draft', at, cup: run.seed },
                    );
                    if (status === 'champion')
                        binder = binderAdd(
                            binder,
                            [...next.lineup, ...next.bench].flatMap((uid) => picks.filter((p) => p.uid === uid)),
                            { from: 'draft', at, cup: run.seed, champ: true },
                        );
                    // Copa do Dia terminada: a figurinha do dia (o mesmo Pokémon pra todo mundo) vai pro Álbum
                    if (ended && run.daily)
                        binder = binderAdd(binder, [dailyStickerCard(run.daily)], {
                            from: 'diario',
                            at,
                            cup: run.seed,
                        });
                    let hall = getState().hall;
                    // ponte da Copa: o título vale 1 Pacote Mini no Time Ultimate (com teto por dia), pra quem já começou o modo
                    const ut = getState().ultimate;
                    const bridge = status === 'champion' && ut.opened > 0 && bridgePays(ut, utNow());
                    if (status === 'champion') {
                        next.champ = {
                            ...champMemo(next, records, getState().dex),
                            ...(bridge && { utBridge: true }),
                        };
                        hall = [hallEntry(next, getState().profile), ...hall.filter((h) => h.id !== next.seed)].slice(
                            0,
                            MAX_HALL,
                        );
                    }
                    const withStar = {
                        ...records,
                        destaques: (records.destaques ?? 0) + (destaqueUid ? 1 : 0),
                        evolucoes: (records.evolucoes ?? 0) + evolved.size,
                    };
                    const saved = {
                        run: next,
                        hall,
                        binder,
                        dex,
                        moves: recordMovesSeen(moves, m),
                        career: recordMatchInCareer(career, m.score, won, !!m.shootout),
                        records: ended
                            ? {
                                  ...withStar,
                                  cups: records.cups + 1,
                                  titles: records.titles + (status === 'champion' ? 1 : 0),
                                  perfect: records.perfect + (isPerfectCup(next) ? 1 : 0),
                                  ...streakAfter(records, status === 'champion'),
                                  ...(records.routeLock &&
                                      run.seed === routeSeed(records.routeLock) && {
                                          routeLock: { ...records.routeLock, n: records.routeLock.n + 1 },
                                      }),
                                  ...(isLong(run) && {
                                      longCups: (records.longCups ?? 0) + 1,
                                      longTitles: (records.longTitles ?? 0) + (status === 'champion' ? 1 : 0),
                                  }),
                                  ...(run.daily && {
                                      dailyTitles:
                                          dailyTitlesOf(records, getState().daily) + (status === 'champion' ? 1 : 0),
                                  }),
                              }
                            : withStar,
                    };
                    // missões: esta partida (com os titulares do apito inicial) e o save depois dela
                    const profile = getState().profile;
                    const dailyNext = run.daily ? dailyAfter(getState().daily, next, run.daily) : getState().daily;
                    const fresh = newMissions(
                        {
                            ...saved,
                            daily: dailyNext,
                            runs: [next, ...getState().parkedRuns],
                            done: profile.missionsDone,
                        },
                        [matchView(m, result.stats?.digest ?? matchDigest(m), run.lockedTeam, last)],
                    );
                    setState({
                        ...saved,
                        ...(bridge && { ultimate: cupBridge(ut, utNow()) }),
                        ...(run.daily && { daily: dailyNext }),
                        ...(fresh.length && {
                            profile: { ...profile, missionsDone: [...profile.missionsDone, ...fresh] },
                        }),
                        unlockQueue: [...getState().unlockQueue, ...fresh],
                    });
                    // Copa de Natal ganha em um dos dois dias: título "Natal 2026" (de evento, em redeemedTitles)
                    const pr = getState().profile;
                    if (
                        run.daily &&
                        isNatalCup(run.daily) &&
                        natalCupWon(dailyNext) &&
                        !pr.redeemedTitles.includes(NATAL_TITLE)
                    ) {
                        setState({ profile: { ...pr, redeemedTitles: [...pr.redeemedTitles, NATAL_TITLE] } });
                        // a tela de prêmio mostra o título na volta pra Home (RewardReveal)
                        pushReveals([{ item: { kind: 'title', id: NATAL_TITLE }, source: { kind: 'natalCup' } }]);
                    }
                    // XP do treinador (xp.ts, atrás da bandeira): a partida, o título, a Rota até a Final e a Copa do Dia
                    const x = xpAfter(
                        before,
                        getState(),
                        matchXp({
                            won,
                            goals: m.score[0],
                            title: status === 'champion',
                            rota: isLong(run) && last,
                            daily: !!run.daily && ended,
                        }),
                    );
                    if (x) setState({ records: x.records, ultimate: x.ultimate });
                    // a contagem do fim (tally.ts): recordes e medalhas desta partida, com o save de antes e o de agora
                    const mine = run.lockedTeam ?? playerTeam(run);
                    const after = getState();
                    const t = buildTally(
                        cupTallyKey(next),
                        after.records,
                        matchFacts(m, won, lines, [teamAverage(mine), teamAverage(run.opponents[run.stage])]),
                        medalViewOf(before),
                        medalViewOf(after),
                        evolved.size > 0 || !!destaqueUid || (isLong(run) && won) || !!x,
                        x ? { xp: x.count } : {},
                    );
                    setState({ records: t.records, tally: t.tally });
                },

                markParaded: () => {
                    const run = getState().run;
                    if (run?.champ && !run.champ.paraded) updateRun({ champ: { ...run.champ, paraded: true } });
                },
                markCredited: () => {
                    const run = getState().run;
                    if (run?.champ && !run.champ.credited) updateRun({ champ: { ...run.champ, credited: true } });
                },

                claimReward: (index, targetUid, forgetSlot, passTo) => {
                    const run = getState().run;
                    const reward = run?.rewards[index];
                    if (run?.status !== 'reward' || !reward) return;
                    if (reward.kind === 'sponsor') {
                        // Patrocínio da recompensa (arcade): sem alvo e sem teto de vagas
                        const sponsors = run.sponsors ?? [];
                        if (sponsors.includes(reward.id)) return;
                        setState(afterReward({ ...run, sponsors: [...sponsors, reward.id] }));
                        return;
                    }
                    const got = grant(run, reward, targetUid, forgetSlot, passTo);
                    if (!got) return;
                    // em dois passos: a vitrine do Mercado marca os vistos em cima da Pokédex já com a carta nova
                    setState(gained(run, got.picks, 'recompensa'));
                    setState(afterReward({ ...run, ...got }));
                },

                skipReward: () => {
                    const run = getState().run;
                    if (run?.status !== 'reward') return;
                    // Rota: a etiqueta à vista no botão (Dispensar o rival: +₽2); Relâmpago: +1 sorteio
                    setState(afterReward(applySkip(run)));
                },

                buyOffer: (index, targetUid, forgetSlot, passTo) => {
                    const run = getState().run;
                    const shop = run?.shop;
                    const offer = shop?.offers[index];
                    if (run?.status !== 'shop' || !shop || !offer || shop.sold.includes(index) || shop.pack) return;
                    const money = run.money ?? 0;
                    const sponsors = run.sponsors ?? [];
                    const price = offerPrice(offer, sponsors.length);
                    if (money < price) return;
                    const sold = [...shop.sold, index];
                    const paid = { ...run, money: money - price };
                    if (offer.kind === 'sponsor') {
                        if (sponsors.includes(offer.id)) return;
                        setState({ run: { ...paid, sponsors: [...sponsors, offer.id], shop: { ...shop, sold } } });
                        return;
                    }
                    if (offer.kind === 'pack') {
                        const n = run.packs ?? 0;
                        const pack = packCards(
                            run.seed,
                            run.stage,
                            offer.type,
                            run.picks,
                            run.sponsors ?? [],
                            run.eventType ?? null,
                            n,
                        );
                        // pacote vazio (o time já tem todos do tipo): não cobra nem abre, senão o Mercado travava
                        if (!pack.length) return;
                        setState({
                            run: { ...paid, packs: n + 1, shop: { ...shop, sold, pack } },
                            dex: seenDex(pack),
                        });
                        return;
                    }
                    const got = grant(run, offer, targetUid ?? '', forgetSlot, passTo);
                    if (!got) return;
                    setState({
                        ...gained(run, got.picks, 'mercado'),
                        run: { ...paid, ...got, shop: { ...shop, sold } },
                    });
                },

                claimPack: (index, targetUid) => {
                    const run = getState().run;
                    const card = run?.shop?.pack?.[index];
                    if (run?.status !== 'shop' || !run.shop || !card) return;
                    const got = grant(run, { kind: 'pokemon', inst: card, from: null }, targetUid);
                    if (!got) return;
                    setState({
                        ...gained(run, got.picks, 'mercado'),
                        run: { ...run, ...got, shop: { ...run.shop, pack: undefined } },
                    });
                },

                skipPack: () => {
                    const run = getState().run;
                    if (run?.status !== 'shop' || !run.shop?.pack) return;
                    setState({ run: { ...run, shop: { ...run.shop, pack: undefined } } });
                },

                rerollShop: () => {
                    const run = getState().run;
                    const shop = run?.shop;
                    if (run?.status !== 'shop' || !shop || shop.pack) return;
                    // Rota: a troca grátis (etiqueta do Pular) e depois o sorteio pagam a troca antes do ₽
                    const free = shopRerollTicket(run);
                    const price = free ? 0 : rerollPrice(shop.rerolls, run.sponsors);
                    if ((run.money ?? 0) < price) return;
                    const rerolls = shop.rerolls + 1;
                    const offers = rollShop(run, rerolls);
                    setState({
                        run: {
                            ...run,
                            money: (run.money ?? 0) - price,
                            ...(free === 'free' && { shopFree: (run.shopFree ?? 1) - 1 }),
                            ...(free === 'reroll' && { rerolls: run.rerolls - 1 }),
                            shop: { ...shop, rerolls, offers, sold: [] },
                        },
                        dex: seenDex(offers.flatMap((o) => (o.kind === 'pokemon' ? [o.inst] : []))),
                    });
                },

                sellBench: (uid) => {
                    const run = getState().run;
                    const inst = run?.picks.find((p) => p.uid === uid);
                    if (run?.status !== 'shop' || run.shop?.pack || !inst || uid === run.captainUid) return;
                    if (!run.bench.includes(uid)) return;
                    setState({
                        run: {
                            ...run,
                            money: (run.money ?? 0) + sellPrice(inst),
                            picks: run.picks.filter((p) => p.uid !== uid),
                            bench: run.bench.map((u) => (u === uid ? '' : u)),
                        },
                    });
                },

                leaveShop: () => {
                    const run = getState().run;
                    if (run?.status !== 'shop' || run.shop?.pack) return;
                    // Rota: de volta pro mapa, ou pro grupo depois do Mercado do Planalto (a última parada)
                    if (isLong(run)) setState({ ...backToRoute(run), match: null });
                    else setState({ run: toLineup({ ...run, shop: null }), match: null, screen: 'lineup' });
                },

                enterNode: (id) => {
                    const run = getState().run;
                    if (run?.status !== 'map' || !run.map) return;
                    const node = nextNodes(run.map, run.at ?? null).find((n) => n.id === id);
                    if (!node) return;
                    const base: RunState = { ...run, at: id, path: [...(run.path ?? []), id], eventNote: null };
                    const mons = (list: readonly { speciesId: number }[]) => seenDex([...list]);
                    if (isMatchKind(node.kind)) {
                        // o rival é o mesmo da prévia do mapa (mesmo sorteio, mesmos já enfrentados)
                        const stage = matchIndexOfRow(node.row);
                        const opp = nodeOpponent(run, node);
                        const opponents = [...run.opponents];
                        opponents[stage] = opp;
                        // o desafio do evento vira a partida de agora (o prêmio da vitória sai dele)
                        setState({
                            run: {
                                ...base,
                                stage,
                                opponents,
                                status: 'lineup',
                                rivalShift: undefined,
                                fight: run.challenge ?? null,
                                challenge: null,
                            },
                            screen: 'lineup',
                            dex: mons([...opp.lineup, ...opp.bench]),
                        });
                    } else if (node.kind === 'mercado') {
                        // os juros do que você guardou entram ao chegar no Mercado
                        const sponsors = run.sponsors ?? [];
                        const interest = interestOf(run.money ?? 0, sponsors);
                        const earned = { win: 0, goals: 0, clean: 0, bonus: 0, interest, total: interest };
                        const paid = { ...base, money: (run.money ?? 0) + interest };
                        const offers = rollShop(paid, 0);
                        setState({
                            run: {
                                ...paid,
                                status: 'shop',
                                shop: { stage: run.stage, rerolls: 0, offers, sold: [], earned },
                            },
                            screen: 'shop',
                            dex: mons(offers.flatMap((o) => (o.kind === 'pokemon' ? [o.inst] : []))),
                        });
                    } else if (node.kind === 'bau') {
                        const open: RunState = { ...base, status: 'reward' };
                        open.rewards = rollRewards(open, 0);
                        setState({
                            run: open,
                            screen: 'reward',
                            dex: mons(open.rewards.flatMap((r) => (r.kind === 'pokemon' ? [r.inst] : []))),
                        });
                    } else if (node.kind === 'treino')
                        setState({ run: { ...base, status: 'treino' }, screen: 'treino' });
                    else {
                        // Centro Pokémon: a mesma tela do evento, com as escolhas dele (sem nada pra tratar, o PC do Bill);
                        // Zona Safari e Cassino (mapa largo) também
                        const casa = casaOf(node);
                        const event =
                            node.kind === 'centro'
                                ? rollEvent(base, centroEvent(base))
                                : casa === 'safari' || casa === 'cassino'
                                  ? rollEvent(base, casa)
                                  : rollEvent(base);
                        setState({
                            run: { ...base, status: 'event', event },
                            screen: 'event',
                            dex: mons(event.cards ?? []),
                        });
                    }
                },

                chooseEvent: (choice, target, captain) => {
                    const run = getState().run;
                    if (run?.status !== 'event' || !run.event) return;
                    const next = resolveEvent(run, run.event, choice, target, captain);
                    if (!next) return;
                    // aposta (Safari, Cassino): a nota diz o resultado; Centro da última parada: segue pro grupo
                    const gamble = gambleNote(run, run.event, choice, target);
                    const back = backToRoute({ ...next, event: null });
                    const incoming = next.picks.filter((p) => !run.picks.some((o) => o.uid === p.uid));
                    // a pedra evoluiu alguém: Pokédex e fichário como a evolução da partida
                    const evolved = next.picks.filter((p) =>
                        run.picks.some((o) => o.uid === p.uid && o.speciesId !== p.speciesId),
                    );
                    setState({
                        ...(incoming.length && gained(run, next.picks, 'recompensa')),
                        ...(evolved.length && {
                            dex: markOvr(
                                markSeen(
                                    getState().dex,
                                    evolved.map((p) => p.speciesId),
                                ),
                                evolved.map(ovrOf),
                            ),
                            binder: binderAdd(getState().binder, evolved, {
                                from: 'evolucao',
                                at: Date.now(),
                                cup: run.seed,
                            }),
                        }),
                        run: {
                            ...back.run,
                            event: null,
                            eventsSeen: [...(run.eventsSeen ?? []), run.event.id],
                            eventNote: {
                                id: run.event.id,
                                choice: gamble?.choice ?? choice,
                                ...(target && { target }),
                                cost: (run.money ?? 0) - (next.money ?? 0),
                                // os nomes do texto ("{a} vai embora"): quem sai do time não está mais em `picks`
                                ...(run.event.uids?.length && {
                                    names: run.event.uids.map((u) => {
                                        const p = run.picks.find((x) => x.uid === u);
                                        return p ? viewInstance(p).displayName : '';
                                    }),
                                }),
                                ...(gamble && { names: gamble.names }),
                            },
                        },
                        screen: back.screen,
                    });
                },

                tell: (id) => {
                    const run = getState().run;
                    if (run && !run.told?.includes(id)) setState({ run: { ...run, told: [...(run.told ?? []), id] } });
                },

                train: (choice, uid) => {
                    const run = getState().run;
                    if (run?.status !== 'treino') return;
                    if (choice === 'rest') {
                        // Folga: ₽ e quem está fora volta (o Descanso dava +1 sorteio, o mesmo prêmio fraco do Pular)
                        setState(
                            backToRoute({
                                ...run,
                                money: (run.money ?? 0) + ROTA_VALUES.folga,
                                out: undefined,
                                outWhy: undefined,
                            }),
                        );
                        return;
                    }
                    if (choice === 'item') {
                        // treino de técnica: só quando ninguém evolui (sem ele, o último Treino era um clique morto)
                        if (run.picks.some((p) => evolutionTarget(p.speciesId, p.uid) !== null)) return;
                        const open: RunState = { ...run, status: 'reward' };
                        open.rewards = rollRewards(open, 0);
                        setState({ run: open, screen: 'reward' });
                        return;
                    }
                    // treino de evolução: a barra enche metade (evoluir continua sendo na partida, com a animação dela)
                    const target = run.picks.find((p) => p.uid === uid);
                    if (!target || evolutionTarget(target.speciesId, target.uid) === null) return;
                    const max = evoThreshold(run.sponsors);
                    const evo = Math.min(max, (target.evo ?? 0) + max / 2);
                    const picks = run.picks.map((p) => (p.uid === uid ? { ...p, evo } : p));
                    setState(backToRoute({ ...run, picks }));
                },

                playNext: () => {
                    const run = getState().run;
                    if (run?.status !== 'group' || !run.group) return;
                    // próxima partida: a rodada do grupo, ou a Final contra a Liga Índigo
                    const stage = run.results.length;
                    if (stage < GROUP_START || stage > FINAL_MATCH) return;
                    const faced = run.opponents.filter(Boolean).map((o) => o.name);
                    const opp =
                        stage < FINAL_MATCH
                            ? run.group.rivals[stage - GROUP_START]
                            : longOpponent(run.seed, FINAL_MATCH, 'final', faced);
                    const opponents = [...run.opponents];
                    opponents[stage] = opp;
                    setState({
                        run: { ...run, stage, opponents, status: 'lineup' },
                        screen: 'lineup',
                        dex: seenDex([...opp.lineup, ...opp.bench]),
                    });
                },

                openBag: (stone) => {
                    const run = getState().run;
                    if (run?.status !== 'map' || !run.bag?.includes(stone)) return;
                    setState({
                        run: { ...run, status: 'event', event: { id: 'pedra', stone, bag: true } },
                        screen: 'event',
                    });
                },

                rerollReward: () => {
                    const run = getState().run;
                    if (run?.status !== 'reward' || run.rerolls <= 0 || !rewardRerollable(run)) return;
                    const used = run.rerollsUsed + 1;
                    const rewards = rollRewards({ ...run, rerollsUsed: used }, used, run.rewards);
                    setState({
                        run: { ...run, rerolls: run.rerolls - 1, rerollsUsed: used, rewards },
                        dex: seenDex(rewards.flatMap((r) => (r.kind === 'pokemon' ? [r.inst] : []))),
                    });
                },

                advance: () => {
                    const run = getState().run;
                    if (run?.status === 'reward') setState({ screen: 'reward' });
                    else if (run?.status === 'shop') setState({ screen: 'shop' });
                    else if (run?.status === 'map') setState({ match: null, screen: 'map' });
                    else if (run?.status === 'group') setState({ match: null, screen: 'group' });
                    else if (run?.status === 'event') setState({ match: null, screen: 'event' });
                    else setState({ match: null, screen: 'home' });
                },

                updateSettings: (patch) => setState({ settings: { ...getState().settings, ...patch } }),
                updateProfile: (patch) => setState({ profile: { ...getState().profile, ...patch } }),
                setOnboarded: (onboarded) => setState({ onboarded }),
                shiftUnlock: () => setState({ unlockQueue: getState().unlockQueue.slice(1) }),
                discoverCombos: (ids) => {
                    const profile = getState().profile;
                    const found = combosFoundOf(profile);
                    const fresh = freshCombos(found, ids);
                    setState({
                        combosFresh: fresh,
                        ...(fresh.length && { profile: { ...profile, combosFound: [...found, ...fresh] } }),
                    });
                },

                resumeParked: (seed) => {
                    const { run, parkedRuns } = getState();
                    const target = parkedRuns.find((r) => r.seed === seed);
                    if (!target) return;
                    const rest = parkedRuns.filter((r) => r.seed !== seed);
                    // a copa atual não some: se ainda está em jogo, troca de lugar com a guardada
                    const next = isCupInProgress(run) ? [run, ...rest] : rest;
                    // vai direto pra copa retomada: sem isso a Home segue mostrando a outra como "guardada" e Retomar vira vai e volta
                    setState({
                        run: target,
                        parkedRuns: next.slice(0, MAX_PARKED),
                        match: null,
                        screen: resumeScreenOf(target.status),
                    });
                },
                discardParked: (seed) => setState({ parkedRuns: getState().parkedRuns.filter((r) => r.seed !== seed) }),
            };
        }),
        {
            name: 'soccermon-save',
            // v4: cartas especiais (campo opcional `special`, `eventType` na run, recordes novos)
            // v5: perfil, Pokédex, golpes descobertos, carreira e configurações novas
            // v6: Hall da Fama e resumo dos eventos de cada partida
            // v7: treinador, títulos e desbloqueios (retroativos: títulos, copa perfeita, Pokédex, líderes vencidos)
            // v8: histórico dos duelos amistosos
            // v9: álbum de edições na Pokédex (`DexEntry.editions`, retroativo pelo Hall e pelas copas guardadas)
            // v10: Time Ultimate (`ultimate`, fatia própria; src/store/ultimate)
            version: SAVE_VERSION,
            storage: createJSONStorage(() => idbStorage),
            partialize: (s): PersistedSave => savePart(s),
            // versões antigas tinham outro formato de draft: descarta a run, mantém configurações
            migrate: (persisted, version) => {
                return migrateSave((persisted ?? {}) as Partial<PersistedSave>, version);
            },
            // missão nova (ou que virou retroativa) sai já ao abrir o jogo, sem esperar a próxima partida
            merge: (persisted, current) => {
                const saved = persisted as PersistedSave | undefined;
                const p = saved?.settings
                    ? {
                          ...saved,
                          settings: withSettingDefaults(withCryDefault(saved.settings)),
                          // Rota: evento cortado na revisão (30/10/2026) aberto no save vira um sorteio novo
                          run: withKnownEvents(saved.run),
                          parkedRuns: (saved.parkedRuns ?? []).map(withKnownEvents),
                      }
                    : saved;
                // Copa do Dia anulada (`DAILY_ANULADAS`): o save do aparelho é da versão atual e não passa pelo `migrate`
                if (p)
                    Object.assign(
                        p,
                        dropAnnulledDaily({ daily: p.daily ?? [], run: p.run ?? null, parkedRuns: p.parkedRuns ?? [] }),
                    );
                if (!p?.profile) return { ...current, ...p };
                const runs = [p.run, ...(p.parkedRuns ?? [])];
                // figurinhas de edição das copas guardadas (quem jogou 1+ minuto) e do Hall: sempre, não só na v9
                const dex = backfillEditions(markEvolvedPlayed(p.dex ?? {}, runs), p.hall ?? [], runs, false);
                // álbum de cartas: o fichário da 0.8.8 vira álbum; o save de antes dele ganha as copas guardadas e o Hall
                const binder = binderOf(p);
                const next = withUnlocks({
                    ...p,
                    dex,
                    binder,
                    ultimate: ultimateOf(p.ultimate),
                    // save da versão de agora não passa pelo `migrate`: os recordes de partida nascem aqui (tally.ts)
                    ...(p.records && { records: seedBests(p.records, p.hall ?? []) }),
                });
                // as que saíram agora ganham o aviso (na Home)
                const fresh = (next.profile.missionsDone ?? []).slice(p.profile.missionsDone?.length ?? 0);
                return { ...current, ...next, unlockQueue: [...current.unlockQueue, ...fresh] };
            },
        },
    ),
);

// o relógio do Time Ultimate não volta: o save (carregado, da nuvem ou de um backup) puxa o piso do relógio (clock.ts)
utSeen(useGame.getState().ultimate.seen);
useGame.subscribe((s, prev) => {
    if (s.ultimate.seen !== prev.ultimate.seen) utSeen(s.ultimate.seen);
});
