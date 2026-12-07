/**
 * Pedra Eterna no prêmio de item da Rota (0.11.1): em quantos prêmios de item ela aparece (a marcada no mapa e o 1 de 3,
 * no 1º sorteio e no "trocar", com e sem o Laboratório de Cinnabar). Times de 7 sorteados dos 151; separa time com
 * alguém que ainda evolui de time sem ninguém.
 *
 * Uso: npx tsx scripts/balance/pedra-rota-premio.ts [seeds=400]
 */
import { evolves } from '../../src/engine/evolution';
import { createInstance } from '../../src/engine/instance';
import { rewardOptions } from '../../src/engine/rewards';
import { Rng } from '../../src/engine/rng';
import { buildRotaMap, prizeItem } from '../../src/store/rota-map';

const N = Number(process.argv[2]) || 400;
type Row = { n: number; pin: number; offer: number; reroll: number; cinnabar: number };
const rows = { evolui: newRow(), 'sem evolução': newRow() };
function newRow(): Row {
    return { n: 0, pin: 0, offer: 0, reroll: 0, cinnabar: 0 };
}
const has = (o: { kind: string; item?: string }[]) => o.some((r) => r.kind === 'item' && r.item === 'everstone');

for (let i = 0; i < N; i++) {
    const seed = `pedra-rota-${i}`;
    const rng = new Rng(seed, 'time');
    const team = Array.from({ length: 7 }, (_, k) => ({
        ...createInstance(rng.int(1, 151), rng),
        uid: `t${i}-${k}`,
    }));
    for (const node of buildRotaMap(seed).nodes) {
        if (node.kind !== 'jogo' || node.prize !== 'item') continue;
        // metade dos times sem ninguém que evolua (todo mundo na forma final), pra ver a trava
        const mine = i % 2 ? team.filter((p) => !evolves(p)) : team;
        if (!mine.length) continue;
        const row = rows[mine.some(evolves) ? 'evolui' : 'sem evolução'];
        const pin = prizeItem(seed, node, mine);
        const long = { key: node.id, round: 4, prize: 'item' as const, types: node.types, pin };
        row.n++;
        if (pin === 'everstone') row.pin++;
        if (has(rewardOptions(seed, 3, 0, mine, undefined, 0, long))) row.offer++;
        if (has(rewardOptions(seed, 3, 1, mine, undefined, 0, { ...long, pin: undefined }))) row.reroll++;
        if (has(rewardOptions(seed, 3, 0, mine, undefined, 1, long))) row.cinnabar++;
    }
}

const pct = (a: number, n: number) => `${((100 * a) / Math.max(1, n)).toFixed(1)}%`;
console.log('time | prêmios | marcada no mapa | 1 de 3 (1º sorteio) | trocar | com Cinnabar');
for (const [k, r] of Object.entries(rows))
    console.log(
        `${k} | ${r.n} | ${pct(r.pin, r.n)} | ${pct(r.offer, r.n)} | ${pct(r.reroll, r.n)} | ${pct(r.cinnabar, r.n)}`,
    );
