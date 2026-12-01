import { ENGINE_VERSION } from '../engine/config';
import { SPECIES, species } from '../engine/data';
import { createInstance, type PokemonInstance } from '../engine/instance';
import { Rng } from '../engine/rng';
import { ESPECIAL_EVENT, NATAL_EVENT, weeklyEventType } from '../engine/specials';
import { isNatalCup } from './natal-cup';
import { EVENTS } from './ultimate/rules';

/**
 * Copa do Dia: a mesma copa (draft e rivais) pra todo mundo no dia, 1 tentativa, estilo Wordle. O dia vira à meia-noite
 * de Brasília (America/Sao_Paulo, UTC−3 sem horário de verão desde 2019): é o fuso de quase todo mundo que joga, e o
 * banco usa o mesmo (`supabase/migrations/…_copa_do_dia_e_liga.sql`). Funções puras, pra dar pra testar.
 */
export const DAILY_TZ = 'America/Sao_Paulo';

const dayFmt = new Intl.DateTimeFormat('en-CA', {
    timeZone: DAILY_TZ,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
});

/** Dia da Copa do Dia ('2026-10-19') no relógio de Brasília. */
export const dailyDay = (now: Date = new Date()): string => dayFmt.format(now);

/** Seed do dia: igual pra todo mundo ('dia-20261019'). */
export const dailySeed = (day: string): string => `dia-${day.replace(/-/g, '')}`;
export const isDailySeed = (seed: string): boolean => /^dia-\d{8}$/.test(seed);

/** Primeira Copa do Dia no ar (0.8.8.1): a Copa do Dia #1. */
export const DAILY_FIRST_DAY = '2026-10-19';

/** Número da Copa do Dia, como o do Wordle: #1 em 19/10/2026, +1 a cada dia de Brasília. */
export const dailyNumber = (day: string): number => Math.round((utc(day) - utc(DAILY_FIRST_DAY)) / 86400000) + 1;

/** Semana especial (dias de Brasília, inclusive): o evento é a lista `ESPECIAL_SPECIES` no lugar do tipo da semana. */
export const ESPECIAL_WEEK = { from: '2026-11-16', to: '2026-11-22' };
const inEspecial = (day: string) => day >= ESPECIAL_WEEK.from && day <= ESPECIAL_WEEK.to;

/**
 * Evento de Natal (dias de Brasília, inclusive): a janela do evento do Time Ultimate (`natal-2026`, 07/12/2026 a
 * 05/01/2027), no lugar do tipo da semana. A Copa de Natal (24 e 25/12) cai dentro dela (e o `?natal=copa` das prévias
 * também a leva).
 */
const natal = EVENTS.find((e) => e.id === NATAL_EVENT);
export const NATAL_WEEKS = natal
    ? { from: dailyDay(new Date(natal.start)), to: dailyDay(new Date(natal.end - 1)) }
    : { from: '', to: '' };
const inNatal = (day: string) => day >= NATAL_WEEKS.from && day <= NATAL_WEEKS.to;

/**
 * Evento da Copa do Dia: o da semana do dia (meio-dia local, pra data não escorregar de fuso), ou a semana especial, ou
 * o Evento de Natal.
 */
export const dailyEventType = (day: string): string =>
    inNatal(day) || isNatalCup(day)
        ? NATAL_EVENT
        : inEspecial(day)
          ? ESPECIAL_EVENT
          : weeklyEventType(new Date(`${day}T12:00:00`));

/**
 * Evento de agora (draft, Mercado, letreiro, notícia): o mesmo do dia de Brasília (`dailyEventType`), em qualquer fuso.
 * Pelo fuso do aparelho, Manaus ou os EUA voltavam pro tipo da semana passada no domingo à noite.
 */
export const weekEvent = (now: Date = new Date()): string => dailyEventType(dailyDay(now));

/** Uma Copa do Dia jogada (só no save; o ranking do dia fica no banco). */
export interface DailyEntry {
    day: string;
    /** Placar de cada partida, seu lado primeiro, e os pênaltis (se teve). */
    results: { score: [number, number]; shootout: [number, number] | null; won: boolean; opponent: string }[];
    /** Acabou (título, eliminação ou copa abandonada). */
    done: boolean;
    champion: boolean;
    /** O servidor registrou a tentativa no começo (vale pro ranking). */
    ranked?: boolean;
    /** Quantas partidas o servidor já recebeu. */
    reported?: number;
    /** `ENGINE_VERSION` em que foi jogada (sem = antes da 0.9.52.2). */
    engine?: number;
}

/**
 * Copas do Dia anuladas: o dia em que um motor novo subiu no meio do dia. Quem jogou antes desse motor pode jogar de
 * novo com as regras novas (a linha do ranking no banco, `daily_runs`, é apagada à mão). A entrada velha sai do save ao
 * carregar e ao juntar com a nuvem (`mergeDaily`, `dropAnnulledDaily`), então o dia fica livre e o save que sobe pra
 * nuvem já vai sem ela.
 * - 17/11/2026: a Semana Fora da Lei (0.9.52.1, motor 31) subiu depois de gente jogar o dia no motor 30.
 */
export const DAILY_ANULADAS: { day: string; antesDoMotor: number }[] = [{ day: '2026-11-17', antesDoMotor: 31 }];

export const dailyAnulada = (e: Pick<DailyEntry, 'day' | 'engine'>): boolean =>
    DAILY_ANULADAS.some((a) => a.day === e.day && (e.engine ?? 0) < a.antesDoMotor);

/**
 * Tira do save as Copas do Dia anuladas e a copa do dia anulado em andamento (sem entrada que sobreviveu, ela é a do
 * motor velho: a copa nova sempre nasce com a entrada carimbada, em `startDaily`).
 */
export function dropAnnulledDaily<R extends { daily?: string }>(s: {
    daily: DailyEntry[];
    run: R | null;
    parkedRuns: R[];
}): { daily: DailyEntry[]; run: R | null; parkedRuns: R[] } {
    const daily = mergeDaily(s.daily);
    const old = (r: R | null) =>
        !!r?.daily && DAILY_ANULADAS.some((a) => a.day === r.daily) && !daily.some((e) => e.day === r.daily);
    return { daily, run: old(s.run) ? null : s.run, parkedRuns: s.parkedRuns.filter((r) => !old(r)) };
}

/** Dias guardados no save (dá pra sequência e pro histórico curto). */
export const MAX_DAILY = 60;

export const winsOf = (e: Pick<DailyEntry, 'results'>) => e.results.filter((r) => r.won).length;

/** Entrada nova (ou trocada) no topo, do dia mais recente ao mais antigo, carimbada com o motor de agora. */
export const putDaily = (list: DailyEntry[], e: DailyEntry): DailyEntry[] =>
    [{ ...e, engine: ENGINE_VERSION }, ...list.filter((x) => x.day !== e.day)]
        .sort((a, b) => (a.day < b.day ? 1 : -1))
        .slice(0, MAX_DAILY);

/**
 * Junta o histórico da nuvem com o do aparelho: por dia, fica o que andou mais (acabou > mais partidas). As anuladas
 * (`DAILY_ANULADAS`) ficam de fora dos dois lados.
 */
export function mergeDaily(a: DailyEntry[] = [], b: DailyEntry[] = []): DailyEntry[] {
    const byDay = new Map<string, DailyEntry>();
    const score = (e: DailyEntry) => (e.done ? 100 : 0) + e.results.length;
    for (const e of [...a, ...b]) {
        if (!e || typeof e.day !== 'string' || !Array.isArray(e.results) || dailyAnulada(e)) continue;
        const cur = byDay.get(e.day);
        if (!cur || score(e) > score(cur)) byDay.set(e.day, e);
    }
    return [...byDay.values()].sort((x, y) => (x.day < y.day ? 1 : -1)).slice(0, MAX_DAILY);
}

const utc = (day: string) => {
    const [y, m, d] = day.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
};
const isoDay = (ms: number) => new Date(ms).toISOString().slice(0, 10);

/** Os 7 dias (segunda a domingo) da semana de `today`. */
export function weekOf(today: string): string[] {
    const t = utc(today);
    const monday = t - ((new Date(t).getUTCDay() + 6) % 7) * 86400000;
    return Array.from({ length: 7 }, (_, i) => isoDay(monday + i * 86400000));
}

/**
 * Sequência gentil: quantos dias desta semana você jogou (a semana nova começa do zero, mas o total de dias nunca
 * zera). Faltar um dia não apaga nada.
 */
export function dailyStreak(
    list: DailyEntry[],
    today: string,
): { days: string[]; week: boolean[]; weekCount: number; total: number } {
    const played = new Set(list.map((e) => e.day));
    const days = weekOf(today);
    const week = days.map((d) => played.has(d));
    return { days, week, weekCount: week.filter(Boolean).length, total: played.size };
}

/** Textos do compartilhar da Copa do Dia (o dicionário passa no idioma do jogo). */
export interface DailyShareText {
    title: string;
    champion: string;
    out: string;
    week: string;
    pens: string;
}

/** Texto estilo Wordle: quadradinhos (emoji só aqui, no Compartilhar), placares e a semana. */
export function dailyShareText(
    e: DailyEntry,
    week: { weekCount: number },
    tx: DailyShareText,
    clubName: (n: string) => string,
    url: string,
): string {
    const fill = (s: string, v: Record<string, string | number>) =>
        s.replace(/\{(\w+)\}/g, (m, k) => String(v[k] ?? m));
    const [, mm, dd] = e.day.split('-');
    const n = dailyNumber(e.day);
    // só as partidas jogadas, como as linhas do Wordle (quadrado preto ficaria fora do subset das fontes)
    const squares = e.results.map((r) => (r.won ? '🟩' : '🟥')).join('');
    const wins = winsOf(e);
    return [
        fill(tx.title, { d: dd, m: mm, n }),
        `${squares} ${e.champion ? tx.champion : fill(tx.out, { n: wins })}`,
        ...e.results.map(
            (r) =>
                `${r.score[0]}x${r.score[1]}${r.shootout ? fill(tx.pens, { a: r.shootout[0], b: r.shootout[1] }) : ''} ${clubName(r.opponent)}`,
        ),
        fill(tx.week, { n: week.weekCount }),
        url,
    ].join('\n');
}

/** O dia anterior ('2026-10-21' → '2026-10-20'). */
const prevDay = (day: string): string => {
    const d = new Date(`${day}T12:00:00Z`);
    d.setUTCDate(d.getUTCDate() - 1);
    return d.toISOString().slice(0, 10);
};
/** Dias em que a Copa do Dia foi jogada até o fim (pelo menos uma partida). */
const playedDays = (list: DailyEntry[]) =>
    new Set(list.filter((e) => e.done && e.results.length > 0).map((e) => e.day));

/**
 * Dias seguidos jogando a Copa do Dia até o fim (os marcos de 7 e 30 dias), contando até hoje (ou até ontem, se hoje
 * ainda não jogou: só cai quando passa um dia inteiro sem jogar). A "sequência gentil" da semana (`dailyStreak`) continua.
 */
export function daysInARow(list: DailyEntry[], today: string = dailyDay()): number {
    const days = playedDays(list);
    let d = days.has(today) ? today : prevDay(today);
    let n = 0;
    while (days.has(d)) {
        n++;
        d = prevDay(d);
    }
    return n;
}

/** A maior sequência que o save guarda (os últimos `MAX_DAILY` dias). */
export function bestDailyStreak(list: DailyEntry[]): number {
    const days = [...playedDays(list)].sort();
    let best = 0;
    let run = 0;
    for (let i = 0; i < days.length; i++) {
        run = i > 0 && prevDay(days[i]) === days[i - 1] ? run + 1 : 1;
        best = Math.max(best, run);
    }
    return best;
}

/** Figurinha do dia: o mesmo Pokémon pra todo mundo que termina a Copa do Dia daquele dia (vai pro Álbum). */
export const dailySticker = (day: string): number => new Rng(`sticker-${day}`, 'sticker').pick(SPECIES).id;

/** A carta da figurinha do dia: o Pokémon do dia na edição Evento do tipo dele (o Álbum guarda as edições especiais). */
export function dailyStickerCard(day: string): PokemonInstance {
    const id = dailySticker(day);
    const inst = createInstance(id, new Rng(`sticker-${day}`, 'card'));
    return { ...inst, uid: `dia-${day}`, special: { kind: 'evento', type: species(id).types[0] } };
}
