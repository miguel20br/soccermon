import { FUTSAL_5, SEGMENT_MINUTES } from './config';
import { type DuelTeamRecipe, teamFromRecipe } from './duel-validate';
import { minuteOf } from './match';
import { LiveRunner, validOrder } from './runners/live-runner';
import type { MatchOrder, TeamSetup } from './state';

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
 * Seed por trecho (achado M-01/U-04, 04/12/2026): com a seed inteira na mão, o cliente testava ordens de enfeite em
 * casa (um pedido de tempo re-sorteia o resto da partida) e mandava só a que ganhava. Agora a partida tem uma seed
 * por trecho de 2 minutos (`segmentSeeds` do motor, como o Duelo), e o servidor só abre a do trecho k quando a tela
 * chega no minuto 2k − 1 (`trecho`), guardando o tick desse pedido e as ordens até ali. Ordem decidida depois de
 * ver a seed não mexe em nada antes do tick em que ela foi aberta: dá pra prever no máximo até o fim do trecho aberto.
 */
export const LIGA_SEGMENTS = 21;
/** Trecho cuja seed a tela pode pedir no minuto `minute` (meio trecho antes de ele começar; 20 = pênaltis). */
export const ligaSegmentDue = (minute: number) =>
    Math.min(LIGA_SEGMENTS - 1, Math.max(0, Math.floor((minute + 1) / SEGMENT_MINUTES)));
/** Pedido de seed guardado no servidor: trecho aberto e o tick da tela no pedido. */
export interface LigaTrecho {
    k: number;
    tick: number;
}
/** "Pular": abre todas as seeds e congela todas as ordens (nenhuma ordem nova vale depois). */
export const LIGA_SKIP_TICK = 1_000_000;

/** As ordens novas (`next`) não mudam nada antes de `since` em relação às já mandadas (`prev`). */
export const ligaSamePast = (prev: readonly MatchOrder[], next: readonly MatchOrder[], since: number) =>
    JSON.stringify(prev.filter((o) => o.tick < since)) === JSON.stringify(next.filter((o) => o.tick < since));

/**
 * Pedidos de seed que a partida de verdade confirma: tick e trecho subindo, e cada um feito com o relógio já no
 * minuto em que aquele trecho abre (`minutes[i]` = minuto no tick do pedido `i`, da `simulateLiga`).
 */
export function ligaTrechosOk(trechos: readonly LigaTrecho[], minutes: readonly number[]): boolean {
    return trechos.every(
        (t, i) =>
            (i === 0 || (t.k > trechos[i - 1].k && t.tick >= trechos[i - 1].tick)) && ligaSegmentDue(minutes[i]) >= t.k,
    );
}

/**
 * A partida inteira, sem quadra (o que a Edge Function roda: ~0,5 s de CPU). `seeds`: a seed de cada trecho;
 * `probes`: ticks em que se quer o minuto do relógio (`minutes`; tick que a partida não alcança = 40').
 */
export function simulateLiga(
    mine: DuelTeamRecipe,
    ghost: DuelTeamRecipe,
    seed: string,
    seeds: readonly string[],
    orders: MatchOrder[],
    probes: readonly number[] = [],
): LigaScore & { minutes: number[] } {
    const [home, away] = ligaTeams(mine, ghost);
    const runner = new LiveRunner(FUTSAL_5, home, away, ligaMatchSeed(seed), orders, seeds);
    const s = runner.state;
    const end = FUTSAL_5.displayHalfMinutes * 2;
    const minutes = probes.map((t) => (t <= 0 ? 0 : end));
    while (!runner.finished && s.tick < 200_000) {
        runner.step();
        probes.forEach((t, i) => {
            if (t === s.tick) minutes[i] = minuteOf(s);
        });
    }
    return { score: [s.score[0], s.score[1]], shootout: s.shootout, winner: s.winner, minutes };
}
