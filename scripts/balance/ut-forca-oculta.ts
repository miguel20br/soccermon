/**
 * O que a força do UT (`teamStrength` = média na vaga x química) deixa de fora, jogador x rival do Normal: aura do
 * capitão (+3% ou +6% pra quem divide tipo com ele), habilidade, Fada, e os atributos que valem em campo. Sem partida:
 * só monta os times (rápido, não precisa da fila pesada).
 *
 * Uso: npx tsx scripts/balance/ut-forca-oculta.ts
 */

import { species } from '../../src/engine/data';
import { FORMATIONS } from '../../src/engine/formations';
import { instanceBase, viewInstance } from '../../src/engine/instance';
import { applyModifiers, attributeModifiers, captainFactor } from '../../src/engine/modifiers';
import type { TeamSetup } from '../../src/engine/state';
import {
    fillTeam,
    homeTeam,
    isKeeperSpecies,
    newUltimate,
    openPack,
    teamAverage,
    teamStrength,
    type UltimateSave,
    ultimateRival,
} from '../../src/store/ultimate/ultimate';

const NOW = Date.UTC(2026, 11, 1);
function saveAfter(salt: string, packs: number): UltimateSave {
    let u = { ...newUltimate(salt, NOW), extraPacks: packs };
    for (let i = 0; i < packs; i++) {
        const r = openPack(u, NOW);
        if (!r) throw new Error(`pacote ${i} não abriu`);
        u = { ...r.u, pending: [] };
    }
    const byNote = [...u.cards].sort((a, b) => viewInstance(b).overall - viewInstance(a).overall);
    const keeper = byNote.find((c) => isKeeperSpecies(c.speciesId));
    const best = (keeper ? [keeper, ...byNote.filter((c) => c !== keeper)] : byNote).slice(0, 7);
    return { ...u, team: fillTeam({ ...u.team, order: [] }, best) };
}

const KEYS = ['pace', 'dribble', 'shooting', 'passing', 'tackling', 'strength', 'positioning', 'stamina'] as const;
/** Por time: aura média do capitão, média dos atributos de linha sem e com todos os bônus, fôlego do banco. */
function hidden(t: TeamSetup) {
    const slots = FORMATIONS[t.formation ?? '1-2-1'].slots;
    const captain = [...t.lineup, ...t.bench].find((p) => p.uid === t.captainUid) ?? null;
    let aura = 0;
    let raw = 0;
    let field = 0;
    let line = 0;
    let fadas = 0;
    t.lineup.forEach((p, i) => {
        aura += p.uid === captain?.uid ? 1.03 : captainFactor(captain, species(p.speciesId).types);
        if (species(p.speciesId).types.includes('Fairy')) fadas++;
        if (slots[i] === 'GK') return;
        const base = instanceBase(p);
        const mods = attributeModifiers(p, { lineup: t.lineup, rest: t.bench, captain, role: slots[i] });
        const f = applyModifiers(base, mods, slots[i]);
        raw += KEYS.reduce((s, k) => s + base[k], 0) / KEYS.length;
        field += KEYS.reduce((s, k) => s + f[k], 0) / KEYS.length;
        line++;
    });
    const bench = t.bench.reduce((s, p) => s + viewInstance(p).overall, 0) / (t.bench.length || 1);
    return { aura: aura / t.lineup.length, raw: raw / line, field: field / line, bench, fadas };
}

const STAGES = [2, 15, 60];
console.log(
    '| Fase | Lado | Força | Média na vaga | Aura do capitão | Atributos de linha (carta) | Em campo (todos os bônus) | Banco (nota) |',
);
console.log('|---|---|---|---|---|---|---|---|');
for (const packs of STAGES) {
    const acc = { home: [0, 0, 0, 0, 0, 0], rival: [0, 0, 0, 0, 0, 0] };
    const N = 120;
    for (let i = 0; i < N; i++) {
        const u = { ...saveAfter(`ut-niveis-${i % 20}`, packs), played: i };
        const home = homeTeam(u, 'Eu', 0);
        const rival = ultimateRival(u.salt, i, 'normal', teamStrength(home));
        for (const [side, t] of [
            ['home', home],
            ['rival', rival],
        ] as const) {
            const h = hidden(t);
            const a = acc[side];
            a[0] += teamStrength(t);
            a[1] += teamAverage(t);
            a[2] += h.aura;
            a[3] += h.raw;
            a[4] += h.field;
            a[5] += h.bench;
        }
    }
    for (const side of ['home', 'rival'] as const) {
        const a = acc[side].map((x) => x / N);
        console.log(
            `| ${packs} pacotes | ${side === 'home' ? 'jogador' : 'rival'} | ${a[0].toFixed(1)} | ${a[1].toFixed(1)} | ${((a[2] - 1) * 100).toFixed(1)}% | ${a[3].toFixed(1)} | ${a[4].toFixed(1)} | ${a[5].toFixed(1)} |`,
        );
    }
}
