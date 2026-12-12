import { isCupInProgress, type PersistedSave } from './game-store';

/**
 * Balões do tutorial (coach marks): cada um aparece uma vez por modo. O que já foi visto fica em `profile.coach`
 * (no save e na nuvem, então trocar de aparelho não repete). Save sem o campo (antes da 0.9.7) ganha o que dá pra
 * inferir do histórico: quem já jogou o modo não vê o balão dele.
 */
export const COACH_IDS = [
    'intro',
    'rota',
    'rotaGrupo',
    'rotaNova',
    'relampago',
    'relampagoDraft',
    'relampagoJogo',
    'relampagoVestiario',
    'duelo',
    'dueloSala',
    'dia',
    'liga',
    'golpe',
    'utRepetida',
    'bicuda',
    'ut',
    'utClube',
    'utJogar',
] as const;
export type CoachId = (typeof COACH_IDS)[number];

const RELAMPAGO: readonly CoachId[] = ['relampago', 'relampagoDraft', 'relampagoVestiario', 'relampagoJogo'];
/** Time Ultimate: Início, Clube e Jogar (a repetida fica de fora: aparece quando chega a 1ª). */
const UT: readonly CoachId[] = ['ut', 'utClube', 'utJogar'];

/** "Pular" vale pro grupo inteiro (os balões do mesmo modo em telas diferentes). */
export const COACH_GROUPS: Record<CoachId, readonly CoachId[]> = {
    intro: ['intro'],
    rota: ['rota'],
    rotaGrupo: ['rotaGrupo'],
    rotaNova: ['rotaNova'],
    relampago: RELAMPAGO,
    relampagoDraft: RELAMPAGO,
    relampagoJogo: RELAMPAGO,
    relampagoVestiario: RELAMPAGO,
    duelo: ['duelo', 'dueloSala'],
    dueloSala: ['duelo', 'dueloSala'],
    dia: ['dia'],
    liga: ['liga'],
    golpe: ['golpe'],
    utRepetida: ['utRepetida'],
    bicuda: ['bicuda'],
    ut: UT,
    utClube: UT,
    utJogar: UT,
};

/** Botões da Ajuda ("Como funciona"): um por modo, na ordem. */
export const COACH_REPLAY: readonly CoachId[] = [
    'intro',
    'rota',
    'rotaGrupo',
    'relampago',
    'ut',
    'golpe',
    'duelo',
    'dia',
    'liga',
];

type History = Pick<PersistedSave, 'run' | 'parkedRuns' | 'records' | 'duels' | 'daily' | 'hall' | 'onboarded'>;

/** Os balões que quem tem este histórico não precisa ver. */
export function coachPlayed(s: History): CoachId[] {
    const r = s.records;
    const runs = [s.run, ...(s.parkedRuns ?? [])].filter((x): x is NonNullable<typeof x> => !!x);
    const long = (r.longCups ?? 0) > 0 || runs.some((x) => x.mode === 'longa');
    const quick = r.cups - (r.longCups ?? 0) > 0 || runs.some((x) => x.mode !== 'longa') || s.hall.length > 0;
    const out: CoachId[] = [];
    if (s.onboarded || r.cups > 0 || runs.length) out.push('intro');
    if (long) out.push('rota');
    if ((r.longCups ?? 0) > 0 || runs.some((x) => x.mode === 'longa' && !!x.group)) out.push('rotaGrupo');
    if (quick) out.push(...RELAMPAGO);
    if (s.duels.length > 0 || (r.duelWins ?? 0) > 0) out.push('duelo', 'dueloSala');
    if (s.daily.length > 0) out.push('dia');
    return out;
}

/**
 * Chama `cb` quando o save terminar de carregar, inclusive se já terminou entre o 1º desenho e o efeito (só assinar
 * o aviso perdia esse caso: a Home de quem voltou ficava sem os modos).
 */
export function whenHydrated(
    persist: { hasHydrated(): boolean; onFinishHydration(fn: () => void): () => void },
    cb: () => void,
): () => void {
    const off = persist.onFinishHydration(cb);
    if (persist.hasHydrated()) cb();
    return off;
}

/** 1ª visita: nada jogado em modo nenhum (nem copa começada). A Home mostra só o "Jogar". */
export const isFirstVisit = (s: History) => coachPlayed(s).length === 0;

/**
 * Menu de modos na abertura (antes da Home): só pra quem já terminou uma partida (copa, Rota ou Duelo) antes de abrir o
 * jogo agora. O App decide uma vez, quando o save carrega: quem termina a 1ª partida nesta visita não ganha o menu no
 * meio da sessão. Link de duelo e demo abrem a tela deles direto. `?lab=ultimate` abre o menu até num save novo (a prévia
 * tem save próprio, vazio): sem ele não havia caminho pro Time Ultimate.
 */
export function modeMenuDue(s: Pick<PersistedSave, 'career' | 'records' | 'duels'>, search = ''): boolean {
    const q = new URLSearchParams(search);
    if (q.has('duelo') || q.has('demo')) return false;
    if (q.get('lab') === 'ultimate') return true;
    return s.career.matches > 0 || s.records.cups > 0 || s.duels.length > 0;
}

/** Copa em andamento ao abrir o jogo: volta direto pra ela, sem menu nem Estádio (QA de 10/12: ~4 s e 2 toques pra
 * cair na mesma escalação). Link com parâmetro (duelo, outro desafio, demo, lab…) abre a tela dele; `vel` é só do robô. */
export function resumeCupDue(s: Pick<PersistedSave, 'run'>, search = ''): boolean {
    const q = new URLSearchParams(search);
    if (!isCupInProgress(s.run)) return false;
    // o link de desafio fica na barra: recarregar no meio da copa dele também volta pra ela
    return [...q.keys()].every((k) => k === 'vel' || (k === 'seed' && q.get('seed') === s.run?.seed));
}

/** "Agora tem a Rota Índigo": só na Home completa logo depois da 1ª copa, pra quem ainda não jogou a Rota. */
export const rotaNovaDue = (records: { cups: number; longCups?: number }, coach: readonly string[] | undefined) =>
    records.cups === 1 && !records.longCups && coachSeen(coach, 'intro') && !coachSeen(coach, 'rotaNova');

/** Balão `relampagoJogo` na 1ª partida: só depois do 1º gol ou no intervalo (não por cima do campo no apito inicial). */
export const relampagoJogoDue = (score: readonly [number, number], halftime: boolean) =>
    halftime || score[0] + score[1] > 0;

/** Save de antes dos balões: `coach` nasce com o que a pessoa já jogou. Quem já tem o campo fica como está. */
export function withCoachBaseline(s: PersistedSave): PersistedSave {
    if (Array.isArray(s.profile.coach)) return s;
    return { ...s, profile: { ...s.profile, coach: coachPlayed(s) } };
}

export const coachSeen = (coach: readonly string[] | undefined, id: CoachId) => !!coach?.includes(id);

/** As abas dos ambientes, da esquerda pra direita (a Home: `ui/ambientes/nav.ts`). */
export const AMB_TABS = ['lab', 'rota', 'estadio', 'arena', 'sede'] as const;
export type AmbTab = (typeof AMB_TABS)[number];
type Progress = Pick<PersistedSave, 'career' | 'records' | 'duels' | 'hall'>;

/**
 * As abas que o progresso já acendeu (menos-e-mais.md, §7 C): o Estádio sempre; o Lab na 1ª partida; a Rota e a Sede
 * na 1ª copa terminada; a Arena na 2ª copa, no 1º título ou depois de um Duelo (o convite abre a sala direto).
 */
export function ambEarned(s: Progress): AmbTab[] {
    const cups = s.records.cups;
    const titles = Math.max(s.records.titles, s.hall.length);
    const on: Record<AmbTab, boolean> = {
        estadio: true,
        lab: s.career.matches > 0 || cups > 0,
        rota: cups > 0,
        sede: cups > 0,
        arena: cups >= 2 || titles > 0 || s.duels.length > 0,
    };
    return AMB_TABS.filter((t) => on[t]);
}

/** Abas acesas: o que o progresso acendeu mais o que já acendeu antes (`profile.ambLit`): aba nunca apaga. */
export function ambLit(s: Progress & { profile: { ambLit?: readonly string[] } }): AmbTab[] {
    const was = new Set(s.profile.ambLit ?? []);
    const earned = new Set<string>(ambEarned(s));
    return AMB_TABS.filter((t) => earned.has(t) || was.has(t));
}

/** Acesas pelo progresso e ainda sem o destaque de "acendeu agora" (o Estádio nasce aceso, sem destaque). */
export const ambFresh = (s: Progress & { profile: { ambLit?: readonly string[] } }): AmbTab[] =>
    ambEarned(s).filter((t) => t !== 'estadio' && !s.profile.ambLit?.includes(t));

/** Save de antes das abas acendendo: quem já jogou alguma coisa continua vendo as 5 acesas (sem destaque). */
export function withAmbBaseline(s: PersistedSave): PersistedSave {
    if (Array.isArray(s.profile.ambLit)) return s;
    const played = s.records.cups > 0 || s.career.matches > 0 || s.duels.length > 0 || s.hall.length > 0;
    return { ...s, profile: { ...s.profile, ambLit: played ? [...AMB_TABS] : [] } };
}
