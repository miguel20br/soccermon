import type { MatchEvent } from '../engine/state';
import type { Records } from './game-store';
import { type MedalView, medalProgress, type Tier } from './medals';
import type { HallEntry } from './profile';
import type { LevelPrize, XpCount } from './xp';

/**
 * A contagem do fim da partida (onda 1 do "number go up", engajamento 05/12/2026): os recordes pessoais de partida, a
 * medalha que subiu de degrau e o "faltam N" de uma medalha quase lá. Tudo puro: o store calcula no apito (Copa, Rota e
 * Time Ultimate) e guarda o resultado em `tally` (não vai pro save); a tela conta um por um entre o apito e o Resultado.
 * Nenhum prêmio muda: só mostra o que já subiu.
 */

/** Os recordes de partida (todos "maior é melhor": a nuvem junta pelo maior, como os outros números de `Records`). */
export const BEST_IDS = ['bestMargin', 'bestGoals', 'bestMonGoals', 'bestWinRun', 'bestUpset', 'bestComeback'] as const;
export type BestId = (typeof BEST_IDS)[number];

/** O que a partida teve pros recordes. `strength`: média do seu time e do rival no apito inicial. */
export interface MatchFacts {
    score: readonly [number, number];
    won: boolean;
    /** O Pokémon do seu time que mais marcou (null = ninguém marcou). */
    topScorer: { speciesId: number; shiny: boolean; goals: number } | null;
    /** Força do rival menos a sua (só conta na vitória). */
    upset: number;
    /** Maior desvantagem de que o seu time voltou (só na vitória). */
    comeback: number;
}

type Line = { team: 0 | 1; speciesId: number; shiny: boolean; stats: { goals: number } };

export function matchFacts(
    m: { score: readonly [number, number]; events?: readonly MatchEvent[] },
    won: boolean,
    lines: readonly Line[],
    strength: readonly [number, number] | null,
): MatchFacts {
    let top: MatchFacts['topScorer'] = null;
    for (const l of lines)
        if (l.team === 0 && l.stats.goals > (top?.goals ?? 0))
            top = { speciesId: l.speciesId, shiny: l.shiny, goals: l.stats.goals };
    let behind = 0;
    for (const e of m.events ?? []) if (e.type === 'goal') behind = Math.max(behind, e.score[1] - e.score[0]);
    return {
        score: m.score,
        won,
        topScorer: top,
        upset: won && strength ? Math.max(0, Math.round(strength[1] - strength[0])) : 0,
        comeback: won ? behind : 0,
    };
}

/** Um recorde que caiu nesta partida (de → para); `mon` = o artilheiro, no de gols de um Pokémon. */
export interface RecordHit {
    id: BestId;
    from: number;
    to: number;
    mon?: { speciesId: number; shiny: boolean };
}

/**
 * Os recordes depois da partida. Só "estoura" (`hits`) quem bate um recorde que já existia: a 1ª marca de cada um entra
 * calada (senão a 1ª partida de todo mundo viraria uma fila de recordes).
 */
export function bestsAfter(r: Records, f: MatchFacts): { records: Records; hits: RecordHit[] } {
    const winRun = f.won ? (r.winRun ?? 0) + 1 : 0;
    const now: Record<BestId, number> = {
        bestMargin: f.won ? f.score[0] - f.score[1] : 0,
        bestGoals: f.score[0],
        bestMonGoals: f.topScorer?.goals ?? 0,
        bestWinRun: winRun,
        bestUpset: f.upset,
        bestComeback: f.comeback,
    };
    const out: Records = { ...r, winRun };
    const hits: RecordHit[] = [];
    for (const id of BEST_IDS) {
        const was = r[id] ?? 0;
        if (now[id] <= was) continue;
        out[id] = now[id];
        if (was > 0)
            hits.push({
                id,
                from: was,
                to: now[id],
                ...(id === 'bestMonGoals' &&
                    f.topScorer && {
                        mon: { speciesId: f.topScorer.speciesId, shiny: f.topScorer.shiny },
                    }),
            });
    }
    return { records: out, hits };
}

/**
 * Save de antes dos recordes (0.11.0): a maior goleada e o mais gols numa partida saem dos placares do Hall da Fama
 * (o que o save já guarda), pra a 1ª partida depois da atualização não virar recorde de graça. Uma vez só.
 */
export function seedBests(r: Records, hall: readonly Pick<HallEntry, 'scores'>[] = []): Records {
    if (r.bestGoals !== undefined) return r;
    const scores = hall.flatMap((h) => h.scores ?? []);
    return {
        ...r,
        bestGoals: Math.max(0, ...scores.map(([a]) => a)),
        bestMargin: Math.max(0, ...scores.map(([a, b]) => a - b)),
    };
}

/** Medalha que subiu de degrau nesta partida. */
export interface MedalUp {
    id: string;
    tier: Tier;
}
/** "Artilheiro Ouro: faltam 12": a medalha quase lá (falta 10% ou menos do degrau), uma vez por degrau. */
export interface MedalNear {
    id: string;
    tier: Tier;
    left: number;
}

export const nearKey = (n: Pick<MedalNear, 'id' | 'tier'>) => `${n.id}:${n.tier}`;

export function medalUps(before: MedalView, after: MedalView): MedalUp[] {
    const was = new Map(medalProgress(before).map((p) => [p.medal.id, p.tier]));
    return medalProgress(after).flatMap((p) =>
        p.tier > (was.get(p.medal.id) ?? 0) ? [{ id: p.medal.id, tier: p.tier }] : [],
    );
}

/** A medalha mais perto do próximo degrau (≤ 10% faltando), que ainda não apareceu e não subiu agora. */
export function medalNear(after: MedalView, shown: readonly string[], ups: readonly MedalUp[] = []): MedalNear | null {
    let best: (MedalNear & { k: number }) | null = null;
    for (const p of medalProgress(after)) {
        if (p.next === null || p.value >= p.next || ups.some((u) => u.id === p.medal.id)) continue;
        const near = { id: p.medal.id, tier: (p.tier + 1) as Tier, left: p.next - p.value };
        const k = near.left / p.next;
        if (k > 0.1 || shown.includes(nearKey(near)) || (best && best.k <= k)) continue;
        best = { ...near, k };
    }
    if (!best) return null;
    const { k: _, ...out } = best;
    return out;
}

/** UT: a barra do passe (pontos de antes e depois; um marco a cada `step`) e os marcos que a partida alcançou. */
export interface PassCount {
    from: number;
    to: number;
    step: number;
    marks: number[];
}
/** UT: uma Evolução que andou (a meta da posição: gols, defesas…), com a carta. */
export interface EvoCount {
    uid: string;
    speciesId: number;
    shiny: boolean;
    role: 'GK' | 'FIXO' | 'ALA' | 'PIVO';
    from: number;
    to: number;
    of: number;
}

/** O que conta entre o apito e o Resultado (não vai pro save). `key` = a partida (a tela mostra uma vez). */
export interface Tally {
    key: string;
    fichas?: number;
    pass?: PassCount;
    evos?: EvoCount[];
    /** XP do treinador e Dias de jogo (xp.ts; só com a bandeira ligada). */
    xp?: XpCount;
    records: RecordHit[];
    medals: MedalUp[];
    near: MedalNear | null;
}

/** No máximo 2 recordes e 2 medalhas por partida na contagem (o resto sobe calado; o Perfil mostra tudo). */
export const TALLY_MAX = 2;

/**
 * Junta o fim da partida: recordes, medalhas e o "faltam N". O "faltam N" só entra (e só fica marcado como visto) quando
 * a contagem já vai aparecer por outro motivo (`busy`, um recorde ou uma medalha): sozinho, ele não abre o palco.
 */
export function buildTally(
    key: string,
    records: Records,
    facts: MatchFacts,
    before: MedalView,
    after: MedalView,
    busy: boolean,
    extra: Pick<Tally, 'fichas' | 'pass' | 'evos' | 'xp'> = {},
): { records: Records; tally: Tally } {
    const best = bestsAfter(records, facts);
    const medals = medalUps(before, after);
    const show = busy || best.hits.length > 0 || medals.length > 0;
    const near = show ? medalNear(after, records.near ?? [], medals) : null;
    return {
        records: near ? { ...best.records, near: [...(records.near ?? []), nearKey(near)] } : best.records,
        tally: {
            key,
            ...extra,
            records: best.hits.slice(0, TALLY_MAX),
            medals: medals.slice(0, TALLY_MAX),
            near,
        },
    };
}

/** A partida da copa que a contagem e a revelação mostram (a mesma chave do Resultado). */
export const cupTallyKey = (run: { seed: string; stage: number; results: readonly unknown[] }) =>
    `${run.seed}:${run.stage}:${run.results.length}`;
export const utTallyKey = (u: { season: number; played: number }) => `ut:${u.season}:${u.played}`;

/**
 * Um número da contagem na tela (MatchCount.tsx): o ₽ da Rota, as Fichas, o passe e a Evolução do UT, o baú do 7º
 * dia, o XP e o nível novo, o recorde e a medalha.
 */
export type CountItem =
    | { kind: 'money'; n: number; sub?: string }
    | { kind: 'fichas'; n: number }
    | { kind: 'pass'; pass: PassCount }
    | { kind: 'evo'; evo: EvoCount }
    | { kind: 'chest' }
    | { kind: 'xp'; xp: XpCount }
    | { kind: 'level'; from: number; to: number; prize: LevelPrize }
    | { kind: 'record'; hit: RecordHit }
    | { kind: 'medal'; up: MedalUp };

/** O que conta antes das cartas (o que a partida pagou) e depois delas (recorde e medalha, o estouro do fim). */
export function tallyCounts(
    t: Tally | null | undefined,
    money?: { n: number; sub?: string } | null,
): { lead: CountItem[]; tail: CountItem[] } {
    const lead: CountItem[] = [];
    if (money && money.n > 0) lead.push({ kind: 'money', ...money });
    if (t?.fichas) lead.push({ kind: 'fichas', n: t.fichas });
    if (t?.pass) lead.push({ kind: 'pass', pass: t.pass });
    for (const evo of t?.evos ?? []) lead.push({ kind: 'evo', evo });
    // XP: o baú do 7º dia abre antes (o XP dele entra na barra), a barra enche e o nível novo estoura no fim
    if (t?.xp?.chest) lead.push({ kind: 'chest' });
    if (t?.xp) lead.push({ kind: 'xp', xp: t.xp });
    const tail: CountItem[] = [
        ...(t?.xp?.up ? [{ kind: 'level', ...t.xp.up } as const] : []),
        ...(t?.records ?? []).map((hit): CountItem => ({ kind: 'record', hit })),
        ...(t?.medals ?? []).map((up): CountItem => ({ kind: 'medal', up })),
    ];
    return { lead, tail };
}
