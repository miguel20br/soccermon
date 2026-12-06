/**
 * Pedra Eterna x Eviolite x nada (atrás de bandeira; os números são do Miguel): uma "Rota" de 8 partidas com um time de
 * pré-evoluções (forma do meio, como Kadabra e Haunter) e UM item no portador (Kadabra, Haunter, Graveler ou Machoke,
 * em rodízio). A barra de evolução acumula entre as partidas com a mesma regra do store (recordResult): quem evolui na
 * partida segue evoluído, a Pedra Eterna segura e guarda carga. Rival: aiDraftTeam com dificuldade subindo.
 *
 * Estratégias do portador: nada; Eviolite a Rota toda; Pedra a Rota toda; Pedra e tira antes da final (a do Miguel).
 * Mesmas seeds em todas (comparação pareada). Saída: vitória nas 7 primeiras, na final, nota do portador na final e
 * carga média solta. Também imprime a tabela de exemplos (nota na posição principal).
 *
 * Uso: npx tsx scripts/balance/pedra-eterna.ts [N=100] [fator=1.1]
 */
import { type Position, positionFactor, positionRating } from '../../src/engine/attributes';
import { FUTSAL_5 } from '../../src/engine/config';
import { species } from '../../src/engine/data';
import { aiDraftTeam } from '../../src/engine/draft';
import {
    EVO_THRESHOLD,
    evolutionTarget,
    evolveInstance,
    evoProgress,
    holdCharge,
    holdsEvolution,
} from '../../src/engine/evolution';
import { createInstance, type PokemonInstance, viewInstance } from '../../src/engine/instance';
import { EVERSTONE, EVIOLITE } from '../../src/engine/items';
import { playerLines } from '../../src/engine/match-stats';
import { cardAttributes } from '../../src/engine/modifiers';
import { Rng } from '../../src/engine/rng';
import { runMatch } from '../../src/engine/runners/batch-runner';
import type { TeamSetup } from '../../src/engine/state';
import { autoLineup } from '../../src/net/duel-state';

const N = Number(process.argv[2]) || 100;
EVERSTONE.factor = Number(process.argv[3]) || EVERSTONE.factor;
const RIVAL = [-2, -1, 0, 1, 2, 3, 4, 4];
const CARRIERS = [64, 93, 75, 67]; // Kadabra, Haunter, Graveler, Machoke
// formas do meio (evoluem e já jogam): o resto do time
const MIDS = [2, 5, 8, 17, 30, 33, 44, 61, 64, 67, 75, 93, 70, 148, 111, 82, 117, 147, 138, 140];

type Plan = 'nada' | 'eviolite' | 'pedra' | 'pedra-tira';
const PLANS: Plan[] = ['nada', 'eviolite', 'pedra', 'pedra-tira'];

function itemFor(plan: Plan, match: number): string | null {
    if (plan === 'eviolite') return 'eviolite';
    if (plan === 'pedra') return 'everstone';
    if (plan === 'pedra-tira') return match < RIVAL.length - 1 ? 'everstone' : null;
    return null;
}

function squad(i: number): PokemonInstance[] {
    const rng = new Rng(`pedra-sim-${i}`, 'A');
    const carrier = CARRIERS[i % CARRIERS.length];
    const ids = new Set<number>([carrier]);
    while (ids.size < 7) ids.add(rng.pick(MIDS));
    return [...ids].map((id) => createInstance(id, rng));
}

function team(picks: PokemonInstance[]): TeamSetup {
    const { lineup, bench } = autoLineup(picks, '1-2-1', null);
    return {
        name: 'A',
        lineup,
        bench,
        captainUid: lineup.reduce((b, p) => (viewInstance(p).overall > viewInstance(b).overall ? p : b)).uid,
        tactic: 'balanced',
        color: 0,
        formation: '1-2-1',
        manualSubs: true,
    };
}

/** A mesma conta do store depois da partida (recordResult): evoluiu segue evoluído; a pedra guarda carga. */
function afterMatch(picks: PokemonInstance[], m: ReturnType<typeof runMatch>): PokemonInstance[] {
    const lines = playerLines(m);
    const evolved = new Map(
        m.events.flatMap((e) => (e.type === 'evolve' && e.team === 0 ? [[e.uid, e] as const] : [])),
    );
    return picks.map((p) => {
        const evo = evolved.get(p.uid);
        if (evo) return { ...evolveInstance(p, evo.into, evo.role), evo: 0 };
        const line = lines.find((l) => l.team === 0 && l.uid === p.uid && l.minutes > 0);
        if (!line || evolutionTarget(p.speciesId, p.uid) === null) return p;
        const progress = Math.round(evoProgress(p, line.stats, line.role as Position) * 10) / 10;
        return holdsEvolution(p) ? holdCharge(p, progress, EVO_THRESHOLD) : { ...p, evo: progress };
    });
}

const score = (m: ReturnType<typeof runMatch>) => (m.winner === 0 ? 1 : m.winner === 1 ? 0 : 0.5);

function run(i: number, plan: Plan) {
    let picks = squad(i);
    const uid = picks[0].uid;
    const wins: number[] = [];
    let released = 0;
    for (let k = 0; k < RIVAL.length; k++) {
        picks = picks.map((p) => (p.uid === uid ? { ...p, item: itemFor(plan, k) } : p));
        const rival: TeamSetup = {
            name: 'B',
            ...aiDraftTeam(new Rng(`pedra-sim-${i}`, `B${k}`), RIVAL[k]),
            tactic: 'balanced',
            color: 1,
        };
        const m = runMatch(FUTSAL_5, team(picks), rival, `pedra-sim-${i}-${k}`);
        const ev = m.events.find((e) => e.type === 'evolve' && e.uid === uid);
        if (ev?.type === 'evolve') released += ev.held ?? 0;
        wins.push(score(m));
        picks = afterMatch(picks, m);
    }
    const carrier = picks.find((p) => p.uid === uid)!;
    return { wins, carrier: viewInstance(carrier).overall, released, evolved: carrier.evolved ?? 0 };
}

const pct = (x: number) => `${(x * 100).toFixed(1)}%`;
console.log(
    `Pedra x${EVERSTONE.factor} (teto ${EVERSTONE.maxCharge}) · Eviolite x${EVIOLITE.factor} · N=${N} Rotas de ${RIVAL.length}`,
);
console.log(['plano', 'vit. 1-7', 'vit. final', 'título*', 'nota portador fim', 'carga solta', 'evoluiu'].join('\t'));
const base: Record<string, number[]> = {};
for (const plan of PLANS) {
    const rs = Array.from({ length: N }, (_, i) => run(i, plan));
    const early = rs.reduce((s, r) => s + r.wins.slice(0, -1).reduce((a, b) => a + b, 0), 0) / (N * (RIVAL.length - 1));
    const final = rs.reduce((s, r) => s + r.wins.at(-1)!, 0) / N;
    // "título": venceu (ou empatou meio) as 8, pareado; só pra ordenar
    const title = rs.reduce((s, r) => s + r.wins.reduce((a, b) => a * b, 1), 0) / N;
    base[plan] = [early, final];
    console.log(
        [
            plan,
            pct(early),
            pct(final),
            pct(title),
            (rs.reduce((s, r) => s + r.carrier, 0) / N).toFixed(1),
            (rs.reduce((s, r) => s + r.released, 0) / N).toFixed(2),
            pct(rs.filter((r) => r.evolved > 0).length / N),
        ].join('\t'),
    );
}
// erro da medida (binomial) pra comparar
console.log(`± erro ~${pct(Math.sqrt(0.25 / (N * (RIVAL.length - 1))))} (1-7), ~${pct(Math.sqrt(0.25 / N))} (final)`);

// exemplos: nota na posição principal (a mesma conta da carta, PokeCard2)
const rating = (p: PokemonInstance) => {
    const v = viewInstance(p);
    const pos = v.naturalPosition;
    const { field } = cardAttributes(p);
    return Math.round(positionRating(field, pos) * positionFactor(v.positions, pos, field));
};
console.log('\nexemplo\tsem item\tPedra\tEviolite\tevoluído\t+1\t+2\t+3');
for (const id of CARRIERS) {
    const p = createInstance(id, new Rng('pedra-ex', String(id)));
    const into = evolutionTarget(id, p.uid)!;
    const evo = (n: number) => rating(evolveInstance({ ...p, ...(n && { held: n }) }, into));
    console.log(
        [
            `${species(id).name} → ${species(into).name}`,
            rating(p),
            rating({ ...p, item: 'everstone' }),
            rating({ ...p, item: 'eviolite' }),
            evo(0),
            evo(1),
            evo(2),
            evo(3),
        ].join('\t'),
    );
}
