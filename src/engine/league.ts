import { FUTSAL_5, SEGMENT_MINUTES, SHOOTOUT_SEGMENT } from './config';
import { type DuelTeamRecipe, teamFromRecipe } from './duel-validate';
import { segmentOf } from './match';
import { LiveRunner, validOrder } from './runners/live-runner';
import { isAgencyOrder, type MatchOrder, type TeamSetup } from './state';

/**
 * Partida da Liga contra um time fantasma: o seu time (receita) contra o time salvo de outro jogador, comandado pela
 * IA. Sem DOM: o mesmo arquivo roda no navegador e na Edge Function `liga` (supabase/functions/liga), que refaz a
 * partida com a mesma seed e as mesmas ordens e grava o placar. Os dois lados montam o time pela receita, então os
 * uids (e tudo que depende deles, como a evolução do Eevee) batem.
 */

/** Seed da partida no motor (o banco guarda só a seed da partida da Liga). */
export const ligaMatchSeed = (seed: string) => `${seed}-stage-0`;

/** Mais ordens que isso numa partida não é técnico, é robô. */
export const MAX_LIGA_ORDERS = 80;

/** Seu time (substituição só sua) contra o fantasma (a IA troca por ele). */
export function ligaTeams(mine: DuelTeamRecipe, ghost: DuelTeamRecipe): [TeamSetup, TeamSetup] {
    return [
        { ...teamFromRecipe(mine, '~h'), manualSubs: true },
        { ...teamFromRecipe(ghost, '~g'), manualSubs: false },
    ];
}

/** Ordens que o servidor aceita: lista curta, só do seu time (0) e que o motor sabe aplicar. Senão null. */
export function ligaOrders(orders: unknown): MatchOrder[] | null {
    if (!Array.isArray(orders) || orders.length > MAX_LIGA_ORDERS) return null;
    const ok = orders.every(
        (o) => !!o && typeof o === 'object' && (o as MatchOrder).team === 0 && validOrder(o as MatchOrder),
    );
    return ok ? (orders as MatchOrder[]) : null;
}

export interface LigaScore {
    score: [number, number];
    shootout: [number, number] | null;
    /** 0 = você, 1 = fantasma. */
    winner: 0 | 1 | null;
}

/**
 * Seed por trecho (achado M-01/U-04, 04/12/2026): a partida tem uma seed por trecho de 2 minutos (`segmentSeeds` do
 * motor, como o Duelo) e uma só dos pênaltis (`SHOOTOUT_SEGMENT`), e o servidor abre a do trecho k quando a tela chega
 * no minuto 2k − 1 (`trecho`).
 *
 * Ordem com atraso (Opção 1 do Miguel, 05/12/2026): quem tinha a seed do trecho aberto testava ordens em casa e mandava
 * só a que dava o melhor saldo nele (1/10 → 10/10 vitórias). Agora toda ordem só vale a partir do começo do primeiro
 * trecho ainda fechado (a trava, `ligaLockTick`), cuja seed ninguém sabe quando ela é dada: de 1 a 3 minutos de jogo
 * depois. A ordem dos pênaltis pesa só na disputa (trecho 21): muda até o servidor abrir a seed dela, que a tela pede
 * depois do painel da ordem.
 */
export const LIGA_SEGMENTS = SHOOTOUT_SEGMENT + 1;
/** Trecho cuja seed a tela pode pedir no minuto `minute` (meio trecho antes de ele começar; no máximo o 20). */
export const ligaSegmentDue = (minute: number) =>
    Math.min(SHOOTOUT_SEGMENT - 1, Math.max(0, Math.floor((minute + 1) / SEGMENT_MINUTES)));
/** Pedido de seed guardado no servidor: o trecho aberto e a trava das ordens mandadas com ele. */
export interface LigaTrecho {
    k: number;
    /** Começo do 1º trecho que estava fechado quando as ordens do pedido foram dadas (elas só valem dali pra frente). */
    tick: number;
}
/** Tick da disputa de pênaltis nas travas: depois de qualquer tick de jogo (a ordem dos pênaltis só pesa nela). */
export const LIGA_PEN_TICK = 1_000_000;
/** Onde a ordem pesa: a dos pênaltis, na disputa; as outras, no tick dela. */
export const ligaOrderTick = (o: MatchOrder) => (isAgencyOrder(o) && o.kind === 'penalties' ? LIGA_PEN_TICK : o.tick);

/** As ordens novas (`next`) não mudam nada antes da trava `lock` em relação às já mandadas (`prev`). */
export const ligaSamePast = (prev: readonly MatchOrder[], next: readonly MatchOrder[], lock: number) =>
    JSON.stringify(prev.filter((o) => ligaOrderTick(o) < lock)) ===
    JSON.stringify(next.filter((o) => ligaOrderTick(o) < lock));

/** Trava com os trechos 0..n−1 abertos: o começo do trecho n (`start(n)`), os pênaltis ou nunca (tudo aberto). */
const lockOf = (start: (k: number) => number | undefined, n: number) =>
    n >= LIGA_SEGMENTS ? Number.POSITIVE_INFINITY : n === SHOOTOUT_SEGMENT ? LIGA_PEN_TICK : (start(n) ?? Infinity);

/**
 * Trava da tela com `n` seeds abertas: o 1º snapshot do trecho n na partida simulada com elas (o mesmo ponto em que a
 * quadra para esperando a seed dele). Snapshot a cada 2 ticks: fica no começo do trecho ou 1 tick depois, nunca antes.
 */
export const ligaLockTick = (snaps: readonly { tick: number; minute: number }[], n: number) =>
    lockOf((k) => snaps.find((x) => Math.floor(x.minute / SEGMENT_MINUTES) >= k)?.tick, n);

/** `trecho`: o servidor abre o trecho k com as ordens `orders`, que a tela deu com a trava `lock`. */
export function ligaTrechoOk(
    list: readonly LigaTrecho[],
    committed: readonly MatchOrder[],
    k: number,
    lock: number,
    orders: readonly MatchOrder[],
): boolean {
    const last = list.at(-1);
    return (
        Number.isInteger(k) &&
        k > (last?.k ?? 0) &&
        k < LIGA_SEGMENTS &&
        Number.isInteger(lock) &&
        lock >= (last?.tick ?? 0) &&
        lock <= LIGA_PEN_TICK &&
        ligaSamePast(committed, orders, lock)
    );
}

/**
 * A partida inteira, sem quadra (o que a Edge Function roda: ~0,5 s de CPU). `seeds`: a seed de cada trecho;
 * `starts[k]`: o tick em que o trecho k começa (0–20, pelo relógio).
 */
export function simulateLiga(
    mine: DuelTeamRecipe,
    ghost: DuelTeamRecipe,
    seed: string,
    seeds: readonly string[],
    orders: MatchOrder[],
): LigaScore & { starts: number[] } {
    const [home, away] = ligaTeams(mine, ghost);
    const runner = new LiveRunner(FUTSAL_5, home, away, ligaMatchSeed(seed), orders, seeds);
    const s = runner.state;
    const starts = [0];
    while (!runner.finished && s.tick < 200_000) {
        runner.step();
        while (starts.length <= segmentOf(s)) starts.push(s.tick);
    }
    return { score: [s.score[0], s.score[1]], shootout: s.shootout, winner: s.winner, starts };
}

/**
 * `resultado`: refaz a partida com todas as seeds e confere que nenhuma ordem mexeu num trecho já aberto: cada trava
 * mandada (`list[i].tick`) não fica antes do começo do trecho que ela diz, e as ordens finais só mudam depois da
 * última. A partida refeita com as ordens finais é igual às antigas até cada trava, então os começos dela valem. null
 * = recusa.
 */
export function ligaResultado(
    mine: DuelTeamRecipe,
    ghost: DuelTeamRecipe,
    seed: string,
    seeds: readonly string[],
    list: readonly LigaTrecho[],
    committed: readonly MatchOrder[],
    orders: MatchOrder[],
): LigaScore | null {
    const r = simulateLiga(mine, ghost, seed, seeds, orders);
    const lock = (n: number) => lockOf((k) => r.starts[k], n);
    const ok =
        list.every((t, i) => t.tick >= lock((i ? list[i - 1].k : 0) + 1)) &&
        ligaSamePast(committed, orders, lock((list.at(-1)?.k ?? 0) + 1));
    return ok ? { score: r.score, shootout: r.shootout, winner: r.winner } : null;
}
