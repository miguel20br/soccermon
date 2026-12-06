import type { Metal } from '../engine/shop';
import type { DailyEntry } from './daily';
import type { Records } from './game-store';
import { MISSIONS } from './missions';
import { type Career, careerWithUltimate } from './profile';
import { rollSeason, type UltimateSave } from './ultimate/ultimate';

/**
 * XP do treinador e Dias de jogo (engajamento 05/12/2026, tabela 1 e proposta 5; onda 2 do "number go up"). Toda
 * partida de todo modo enche a barra; a 1ª do dia vale 2x e acende a bolinha do dia; o 7º dia abre um baú. Este nível
 * substitui o nível de missões (as missões passam a valer XP). Ligado na 0.11.0 (Miguel 06/12; o baú dá Pacote Mini).
 * Tudo puro; o store chama no apito. O estado mora em `Records` (números que só sobem: a nuvem junta pelo maior).
 */

/** Bandeira (ADR 0005): ligada na 0.11.0. `false` aqui volta pro nível de missões sem mexer no save. */
export const XP_LIVE = true;

let on = XP_LIVE;
export const xpOn = () => on;
/** Só pros testes. */
export const setXpOn = (v: boolean) => {
    on = v;
};

export const XP_RULES = {
    play: 20,
    win: 15,
    goal: 3,
    goalMax: 15,
    title: 50,
    rota: 80,
    daily: 30,
    mission: 100,
    /** O baú do 7º dia: XP além do Pacote Mini. */
    chest: 150,
    /** Duelo: só as primeiras do dia dão XP (não vira farm entre duas contas). */
    duelsPerDay: 3,
    cycle: 7,
    restMax: 2,
} as const;

/**
 * O título do treinador pelo nível (Miguel 06/12): 0 Novato (1 a 9), 1 Ás (10), 2 Líder de Ginásio (20), 3 Elite dos
 * Quatro (30), 4 Campeão (40), 5 Mestre Pokémon (50). O cartão do nível e a contagem usam o mesmo.
 */
export const levelRank = (level: number) => Math.min(5, Math.floor(level / 10));

/** Do nível n pro n+1. */
export const levelCost = (n: number) => 100 + 40 * (n - 1);

/** XP total pra chegar no nível `level` (do 1). */
export const xpToLevel = (level: number) => 100 * (level - 1) + 20 * (level - 1) * (level - 2);

/** O nível de quem tem `xp`; `n` de `goal` é o caminho até o próximo (o mesmo formato do nível de missões). */
export function xpLevel(xp: number): { level: number; n: number; goal: number } {
    let level = 1;
    let left = Math.max(0, Math.floor(xp));
    while (left >= levelCost(level)) {
        left -= levelCost(level);
        level++;
    }
    return { level, n: left, goal: levelCost(level) };
}

/** XP de uma partida (sem o 2x do 1º jogo do dia). */
export function matchXp(o: { won: boolean; goals: number; title?: boolean; rota?: boolean; daily?: boolean }): number {
    const r = XP_RULES;
    return (
        r.play +
        (o.won ? r.win : 0) +
        Math.min(r.goalMax, r.goal * Math.max(0, o.goals)) +
        (o.title ? r.title : 0) +
        (o.rota ? r.rota : 0) +
        (o.daily ? r.daily : 0)
    );
}

const MISSION_IDS = new Set(MISSIONS.map((m) => m.id));
/** Missão cumprida vale XP (conta na hora, não fica guardada: missão nova, retroativa ou da nuvem já entra). */
export const missionsXp = (done: readonly string[]) =>
    XP_RULES.mission * done.filter((id) => MISSION_IDS.has(id)).length;

export interface XpView {
    records: Records;
    career: Career;
    ultimate: Pick<UltimateSave, 'season' | 'played' | 'wins' | 'losses' | 'legacy'>;
    daily: readonly Pick<DailyEntry, 'done'>[];
    profile: { missionsDone: readonly string[] };
}

/**
 * Retroativo (o progresso de brinde): o XP de quem chega com o save cheio sai da carreira (Copa, Rota, UT), dos títulos,
 * das Rotas e das Copas do Dia jogadas. Os gols contam com o teto médio (5 por partida). Sem o 2x e sem os baús.
 */
export function retroXp(s: Omit<XpView, 'profile'>): number {
    const c = careerWithUltimate(s.career, s.ultimate, s.records);
    const r = XP_RULES;
    return (
        r.play * c.matches +
        r.win * c.wins +
        r.goal * Math.min(c.goalsFor, 5 * c.matches) +
        r.title * s.records.titles +
        r.rota * (s.records.longCups ?? 0) +
        r.daily * s.daily.filter((d) => d.done).length
    );
}

/** O XP guardado (partidas e baús); save de antes do XP começa do retroativo. */
export const storedXp = (s: Omit<XpView, 'profile'>) => s.records.xp ?? retroXp(s);
/** O XP que o nível mostra: o guardado mais as missões. */
export const totalXp = (s: XpView) => storedXp(s) + missionsXp(s.profile.missionsDone);

// ---------------------------------------------------------------------------------------------- Dias de jogo

/** O dia de Brasília ('2026-12-06', `dailyDay`) como número (a nuvem junta pelo maior). */
export const dayNo = (day: string) => Math.round(Date.parse(`${day}T00:00:00Z`) / 86_400_000);

type DayFields = 'xpDay' | 'xpLit' | 'xpBase' | 'xpRests' | 'xpRestsUsed';
const fieldsOf = (r: Pick<Records, DayFields>) => ({
    day: r.xpDay ?? 0,
    lit: r.xpLit ?? 0,
    base: r.xpBase ?? 0,
    got: r.xpRests ?? 0,
    used: r.xpRestsUsed ?? 0,
});

/**
 * Os dias perdidos até `today`: cada um gasta um Descanso; faltou Descanso, o ciclo zera (os Descansos que sobraram
 * ficam). Ciclo sem nenhuma bolinha acesa não tem o que perder.
 */
function settle(r: Pick<Records, DayFields>, today: number) {
    const f = fieldsOf(r);
    const missed = f.day ? today - f.day - 1 : 0;
    let restUsed = 0;
    if (missed > 0 && f.lit > f.base) {
        if (missed <= f.got - f.used) {
            f.used += missed;
            restUsed = missed;
        } else f.base = f.lit;
    }
    return { f, restUsed };
}

/** As 7 bolinhas na tela: quantas acesas, se a de hoje já acendeu e os Descansos guardados. */
export function daysView(r: Pick<Records, DayFields>, today: number): { lit: number; today: boolean; rests: number } {
    if (today <= (r.xpDay ?? 0)) {
        const f = fieldsOf(r);
        const at = Math.min(XP_RULES.cycle - 1, Math.max(0, f.lit - f.base));
        // o 7º dia fecha o ciclo: hoje ainda mostra as 7 acesas
        return { lit: at === 0 && f.lit > 0 ? XP_RULES.cycle : at, today: true, rests: f.got - f.used };
    }
    const { f } = settle(r, today);
    return { lit: Math.min(XP_RULES.cycle - 1, Math.max(0, f.lit - f.base)), today: false, rests: f.got - f.used };
}

export interface DayStep {
    records: Records;
    /** 1ª partida do dia: acendeu a bolinha (vale 2x). */
    first: boolean;
    /** A bolinha que acendeu (1 a 7). */
    lit: number;
    chest: boolean;
    /** Descansos gastos pelos dias perdidos. */
    restUsed: number;
}

/** A partida do dia `today`: a 1ª acende a bolinha; a 7ª bolinha abre o baú e dá um Descanso (até 2 guardados). */
export function dayStep(r: Records, today: number): DayStep {
    if (today <= (r.xpDay ?? 0)) return { records: r, first: false, lit: 0, chest: false, restUsed: 0 };
    const { f, restUsed } = settle(r, today);
    f.lit += 1;
    const at = f.lit - f.base;
    const chest = at >= XP_RULES.cycle;
    if (chest) {
        f.base = f.lit;
        if (f.got - f.used < XP_RULES.restMax) f.got += 1;
    }
    return {
        records: { ...r, xpDay: today, xpLit: f.lit, xpBase: f.base, xpRests: f.got, xpRestsUsed: f.used },
        first: true,
        lit: chest ? XP_RULES.cycle : at,
        chest,
        restUsed,
    };
}

// ---------------------------------------------------------------------------------------------- prêmios

export interface LevelPrize {
    fichas: number;
    big: number;
    picks: Metal[];
}

/** O prêmio de chegar no nível `n`: 100 Fichas; a cada 5, Pacote Grande; 10 e 30 Pick Prata; 20, 40 e 50 Pick Ouro. */
export function levelPrize(n: number): LevelPrize {
    const pick: Metal | null = [20, 40, 50].includes(n) ? 'ouro' : [10, 30].includes(n) ? 'prata' : null;
    return { fichas: n % 5 ? 100 : 0, big: n % 5 ? 0 : 1, picks: pick ? [pick] : [] };
}

/** A soma dos prêmios dos níveis `from+1` até `to`. */
export function prizesBetween(from: number, to: number): LevelPrize {
    const out: LevelPrize = { fichas: 0, big: 0, picks: [] };
    for (let n = from + 1; n <= to; n++) {
        const p = levelPrize(n);
        out.fichas += p.fichas;
        out.big += p.big;
        out.picks.push(...p.picks);
    }
    return out;
}

/** Põe Fichas, Pacotes (Mini e Grande) e Picks no Time Ultimate (vira a temporada antes, senão a virada apagava). */
function payUltimate(
    u: UltimateSave,
    fichas: number,
    packs: { mini: number; big: number },
    picks: readonly { metal: Metal; ref: string }[],
    now: number,
) {
    if (!fichas && !packs.mini && !packs.big && !picks.length) return u;
    const r = rollSeason(u, now).u;
    return {
        ...r,
        fichas: r.fichas + fichas,
        extraPacks: r.extraPacks + packs.mini,
        bigPacks: r.bigPacks + packs.big,
        picks: [
            ...r.picks,
            ...picks.map((p) => ({ n: 3, min: p.metal, exact: true, uid: p.ref, from: 'event' as const, ref: p.ref })),
        ],
    };
}

// ---------------------------------------------------------------------------------------------- o apito

/** O que a contagem do fim mostra do XP (tally.ts). */
export interface XpCount {
    /** XP total (com missões) antes e depois. */
    from: number;
    to: number;
    /** 1ª do dia (2x). */
    double: boolean;
    /** A bolinha que acendeu (1 a 7; 0 = não é a 1ª do dia) e os Descansos guardados. */
    lit: number;
    rests: number;
    /** O baú do 7º dia abriu. */
    chest: boolean;
    /** Subiu de nível (o novo e os prêmios somados). */
    up: { from: number; to: number; prize: LevelPrize } | null;
}

/**
 * Soma a partida: o dia (2x, bolinha, baú), o XP e os prêmios dos níveis novos. `stored` = o XP guardado antes da
 * partida (`storedXp` do save de antes); `missions` = o XP das missões antes e depois. Os níveis que o save já tinha
 * quando o XP começou (o retroativo) não pagam prêmio: `xpPaid` nasce neles.
 */
export function awardXp(o: {
    records: Records;
    ultimate: UltimateSave;
    stored: number;
    missions: readonly [number, number];
    gain: number;
    today: number;
    now: number;
}): { records: Records; ultimate: UltimateSave; count: XpCount } {
    const d = dayStep(o.records, o.today);
    const xp = o.stored + o.gain * (d.first ? 2 : 1) + (d.chest ? XP_RULES.chest : 0);
    const from = o.stored + o.missions[0];
    const to = xp + o.missions[1];
    const lvFrom = xpLevel(from).level;
    const lvTo = xpLevel(to).level;
    const paid = o.records.xpPaid ?? lvFrom;
    const prize = prizesBetween(paid, lvTo);
    const ultimate = payUltimate(
        o.ultimate,
        prize.fichas,
        // o baú do 7º dia: um Pacote Mini (o Grande fica pros níveis múltiplos de 5)
        { mini: d.chest ? 1 : 0, big: prize.big },
        prize.picks.map((metal, i) => ({ metal, ref: `xp-${paid + 1}-${lvTo}-${i}` })),
        o.now,
    );
    const view = daysView(d.records, o.today);
    return {
        records: { ...d.records, xp, xpPaid: Math.max(paid, lvTo) },
        ultimate,
        count: {
            from,
            to,
            double: d.first,
            lit: d.first ? d.lit : 0,
            rests: view.rests,
            chest: d.chest,
            up: lvTo > paid ? { from: Math.min(lvFrom, paid), to: lvTo, prize } : null,
        },
    };
}
