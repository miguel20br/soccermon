/**
 * Por que o jogador perde mais do que ganha no Time Ultimate com rival de força igual? Só mede, não muda o jogo.
 * Cada variante mexe numa coisa só, com as MESMAS seeds e os mesmos times (comparação pareada); lado alterna a cada
 * partida. Fases do time como em `niveis-ut.ts` (2, 15 e 60 pacotes, 7 melhores pela nota), juntas.
 *
 * Uso: scripts/pesado.sh npx tsx scripts/balance/ut-assimetria.ts --n 200 [--niveis] [--so base,espelho]
 *   --n       partidas por fase (3 fases: a linha tem 3n partidas)
 *   --niveis  roda os 4 níveis (senão só o Normal)
 *   --nivel   só estes níveis (ex.: dificil,mestre)
 * Ressalva: o "jogador" aqui é o robô: não toca no golpe máximo nem pede tempo, como quem joga sem a beira da quadra.
 */

import { positionRating } from '../../src/engine/attributes';
import { FUTSAL_5 } from '../../src/engine/config';
import { CLUBS, CROWD, cupRival } from '../../src/engine/cup';
import { aiDraftTeam } from '../../src/engine/draft';
import { FORMATIONS } from '../../src/engine/formations';
import { viewInstance } from '../../src/engine/instance';
import { cardAttributes } from '../../src/engine/modifiers';
import { Rng } from '../../src/engine/rng';
import { runMatch } from '../../src/engine/runners/batch-runner';
import type { TeamSetup } from '../../src/engine/state';
import { LEVEL_GAP, LEVELS, type Level, RIVAL_TOLERANCE } from '../../src/store/ultimate/rules';
import {
    fillTeam,
    homeTeam,
    isKeeperSpecies,
    matchRival,
    newUltimate,
    openPack,
    outcomeOf,
    teamStrength,
    type UltimateSave,
    ultimateRival,
} from '../../src/store/ultimate/ultimate';

const args = process.argv.slice(2);
const N = Number(args[args.indexOf('--n') + 1]) || 200;
const ALL_LEVELS = args.includes('--niveis');
const LEVEL_ONLY = args.includes('--nivel') ? (args[args.indexOf('--nivel') + 1].split(',') as Level[]) : null;
const ONLY = args.includes('--so') ? args[args.indexOf('--so') + 1].split(',') : null;
const SAVES = 20;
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

/** Cópia do time com uids novos (o espelho). */
function clone(t: TeamSetup, tag: string): TeamSetup {
    const re = (p: TeamSetup['lineup'][number]) => ({ ...p, uid: `${tag}${p.uid}` });
    return {
        ...t,
        name: `${t.name} ${tag}`,
        lineup: t.lineup.map(re),
        bench: t.bench.map(re),
        captainUid: t.captainUid ? `${tag}${t.captainUid}` : t.captainUid,
        cornerTakerUid: t.cornerTakerUid ? `${tag}${t.cornerTakerUid}` : t.cornerTakerUid,
    };
}

type Pair = { home: TeamSetup; rival: TeamSetup };
/**
 * `rival` chega como `ultimateRival` devolvia antes da opção 1 (sem técnico nem torcida); `raw` é o que ele devolve
 * hoje (com a torcida gravada); `home` como `homeTeam`.
 */
type Variant = {
    id: string;
    label: string;
    make: (home: TeamSetup, rival: TeamSetup, u: UltimateSave, lv: Level, raw: TeamSetup) => Pair;
};

const coached = (r: TeamSetup) => cupRival(r, true);
/**
 * Capitão no seu time: o titular de melhor nota (a regra do rival). Nos saves do script o capitão fica o do 1º pacote,
 * que com 15+ pacotes já saiu do time: o time joga sem a aura (+3%/+6%), como o jogador que tirou o capitão do time.
 */
const withCaptain = (t: TeamSetup): TeamSetup => ({
    ...t,
    captainUid: t.lineup.reduce((b, p) => (viewInstance(p).overall > viewInstance(b).overall ? p : b)).uid,
});
/** Variante com o capitão arrumado no seu time, por cima de outra. */
const capped = (v: Variant): Variant => ({
    id: `cap+${v.id}`,
    label: `Capitão escalado + ${v.label}`,
    make: (home, r, u, lv, raw) => v.make(withCaptain(home), r, u, lv, raw),
});
/** Mesmo clube, alvo de força deslocado (opção de conserto: mexer no LEVEL_GAP). */
const shifted = (d: number) => (home: TeamSetup, _r: TeamSetup, u: UltimateSave, lv: Level) => ({
    home,
    rival: coached(ultimateRival(u.salt, u.played, lv, teamStrength(home) + d)),
});

/**
 * Força em campo (opção D): a média, na vaga, da nota calculada com os atributos que valem em campo (`cardAttributes`
 * com capitão, sinergias, habilidade e vaga: a regra única de bônus). `teamStrength` usa nota x química e deixa a aura
 * do capitão e a habilidade de fora.
 */
function fieldStrength(t: TeamSetup): number {
    const slots = FORMATIONS[t.formation ?? '1-2-1'].slots;
    const captain = t.lineup.find((p) => p.uid === t.captainUid) ?? null;
    const sum = t.lineup.reduce((acc, p, i) => {
        const { field } = cardAttributes(p, { lineup: t.lineup, rest: t.bench, captain, role: slots[i] });
        return acc + positionRating(field, slots[i]);
    }, 0);
    return sum / t.lineup.length;
}
/** `ultimateRival` com outra medida de força (cópia da regra de lá: 12 times por clube, primeiro clube a ±tolerância). */
function rivalBy(strength: (t: TeamSetup) => number, salt: string, n: number, target: number): TeamSetup {
    let pick: { club: (typeof CLUBS)[number]; team: ReturnType<typeof aiDraftTeam>; gap: number } | null = null;
    for (const club of new Rng(salt, `ut-club-${n}`).shuffle([...CLUBS])) {
        let best: { team: ReturnType<typeof aiDraftTeam>; gap: number } | null = null;
        for (const d of [-2, -1, 0, 1, 2, 3])
            for (const k of [0, 1]) {
                const team = aiDraftTeam(new Rng(salt, `ut-rival-${n}-${d}-${k}`), d, club.types, club.formation);
                const g = Math.abs(
                    strength({ ...team, formation: club.formation, name: '', tactic: club.tactic, color: 0 }) - target,
                );
                if (!best || g < best.gap) best = { team, gap: g };
            }
        if (!pick || best!.gap < pick.gap) pick = { club, ...best! };
        if (best!.gap <= RIVAL_TOLERANCE) break;
    }
    const { club, team: t } = pick!;
    return {
        name: club.name,
        lineup: t.lineup.map((p) => ({ ...p, evo: -1e6 })),
        bench: t.bench.map((p) => ({ ...p, evo: -1e6 })),
        tactic: club.tactic,
        color: club.color,
        formation: club.formation,
        captainUid: t.captainUid,
    };
}
const byField = (d: number) => (home: TeamSetup, _r: TeamSetup, u: UltimateSave, lv: Level) => ({
    home,
    rival: coached(rivalBy(fieldStrength, u.salt, u.played, fieldStrength(home) + LEVEL_GAP[lv] + d)),
});

const VARIANTS: Variant[] = [
    {
        id: 'base',
        label: 'Como no ar (rival com técnico e troca no intervalo)',
        make: (home, r) => ({ home, rival: coached(r) }),
    },
    { id: 'semtecnico', label: 'Rival sem técnico', make: (home, r) => ({ home, rival: r }) },
    {
        id: 'subs',
        label: 'Seu time também troca no intervalo',
        make: (home, r) => ({ home: { ...home, manualSubs: false }, rival: coached(r) }),
    },
    {
        id: 'semsubsrival',
        label: 'Rival também sem troca no intervalo',
        make: (home, r) => ({ home, rival: { ...coached(r), manualSubs: true } }),
    },
    {
        id: 'iguais',
        label: 'Regras iguais (sem técnico, ninguém troca)',
        make: (home, r) => ({ home, rival: { ...r, manualSubs: true } }),
    },
    {
        id: 'tecnico2',
        label: 'Técnico IA nos dois lados (o seu = Giovanni)',
        make: (home, r) => ({ home: { ...home, coach: 'giovanni' }, rival: coached(r) }),
    },
    {
        id: 'espelho',
        label: 'Espelho: seu time x cópia dele, regras do jogador',
        make: (home) => ({ home, rival: clone(home, 'x') }),
    },
    {
        id: 'espelhorival',
        label: 'Espelho: cópia com as regras do rival (técnico + troca)',
        make: (home, r) => ({ home, rival: { ...clone(home, 'x'), coach: coached(r).coach, manualSubs: false } }),
    },
    {
        id: 'tatica',
        label: 'Regras iguais + rival na tática equilibrada',
        make: (home, r) => ({ home, rival: { ...r, manualSubs: true, tactic: 'balanced' } }),
    },
    {
        id: 'semcap',
        label: 'Regras iguais + nenhum dos dois com capitão',
        make: (home, r) => ({
            home: { ...home, captainUid: null },
            rival: { ...r, manualSubs: true, captainUid: null },
        }),
    },
    // opções de conserto (nenhuma aplicada no jogo)
    { id: 'gap-2', label: 'Conserto B: alvo −2 (técnico mantido)', make: shifted(-2) },
    { id: 'gap-3', label: 'Conserto B: alvo −3 (técnico mantido)', make: shifted(-3) },
    { id: 'gap-4', label: 'Conserto B: alvo −4 (técnico mantido)', make: shifted(-4) },
    {
        id: 'torcida',
        label: 'Conserto C: torcida a favor (rival x0,96, como a Copa)',
        make: (home, r) => ({ home, rival: { ...coached(r), crowd: CROWD } }),
    },
    {
        id: 'semsubs-torcida',
        label: 'Conserto A+C: rival sem troca no intervalo + torcida 0,96',
        make: (home, r) => ({ home, rival: { ...coached(r), manualSubs: true, crowd: CROWD } }),
    },
    { id: 'campo', label: 'Conserto D: rival pela força em campo (com aura e habilidade)', make: byField(0) },
    {
        id: 'campo-semtec',
        label: 'Conserto A+D: força em campo + rival sem técnico',
        make: (home, r, u, lv) => {
            const p = byField(0)(home, r, u, lv);
            return { home, rival: { ...p.rival, coach: undefined } };
        },
    },
    {
        id: 'semtec-torcida',
        label: 'Conserto A+C: rival sem técnico + torcida 0,96',
        make: (home, r) => ({ home, rival: { ...r, crowd: CROWD } }),
    },
    {
        id: 'semtec-gap-3',
        label: 'Conserto A+B: rival sem técnico + alvo −3',
        make: (home, r, u, lv) => ({ home, rival: { ...shifted(-3)(home, r, u, lv).rival, coach: undefined } }),
    },
    { id: 'campo-2', label: 'Conserto D: força em campo, alvo −2', make: byField(-2) },
    {
        id: 'semsubs-gap-2',
        label: 'Conserto A+B: rival sem troca no intervalo + alvo −2',
        make: (home, r, u, lv) => {
            const p = shifted(-2)(home, r, u, lv);
            return { home, rival: { ...p.rival, manualSubs: true } };
        },
    },
    // aplicadas (opção 1, 01/12/2026): o caminho do jogo, `ultimateRival` + `matchRival`, como o chute faz
    {
        id: 'jogo',
        label: 'No jogo (opção 1: rival sem técnico + torcida)',
        make: (home, _r, _u, _lv, raw) => ({ home, rival: matchRival(raw) }),
    },
    {
        id: 'jogo+1',
        label: 'No jogo + alvo +1 (Difícil +5)',
        make: (home, _r, u, lv) => ({
            home,
            rival: matchRival(ultimateRival(u.salt, u.played, lv, teamStrength(home) + 1)),
        }),
    },
    {
        id: 'jogo+2',
        label: 'No jogo + alvo +2 (Difícil +6, Mestre +10)',
        make: (home, _r, u, lv) => ({
            home,
            rival: matchRival(ultimateRival(u.salt, u.played, lv, teamStrength(home) + 2)),
        }),
    },
];

for (const v of [...VARIANTS]) VARIANTS.push(capped(v));

const STAGES = [
    { label: '2 pacotes', packs: 2 },
    { label: '15 pacotes', packs: 15 },
    { label: '60 pacotes', packs: 60 },
];
const stageSaves = STAGES.map((s) => Array.from({ length: SAVES }, (_, i) => saveAfter(`ut-niveis-${i}`, s.packs)));

function run(v: Variant, level: Level) {
    const r = { win: 0, draw: 0, loss: 0, gf: 0, ga: 0, gap: 0, fgap: 0, n: 0 };
    STAGES.forEach((stage, si) => {
        for (let i = 0; i < N; i++) {
            // `played` muda o rival sorteado: cada partida pega um clube diferente, como no jogo
            const u = { ...stageSaves[si][i % SAVES], played: i };
            const home0 = homeTeam(u, 'Eu', 0);
            const raw = ultimateRival(u.salt, i, level, teamStrength(home0));
            const { coach: _c, crowd: _t, ...rival0 } = raw;
            const { home, rival } = v.make(home0, rival0, u, level, raw);
            const flip = i % 2 === 1;
            const m = runMatch(FUTSAL_5, flip ? rival : home, flip ? home : rival, `${stage.label}-${level}-${i}`, {
                snapshots: false,
            });
            const score: [number, number] = flip ? [m.score[1], m.score[0]] : [m.score[0], m.score[1]];
            r[outcomeOf(score)]++;
            r.gf += score[0];
            r.ga += score[1];
            r.gap += teamStrength(rival) - teamStrength(home);
            r.fgap += fieldStrength(rival) - fieldStrength(home);
            r.n++;
        }
    });
    return r;
}

const pct = (x: number, n: number) => `${((x / n) * 100).toFixed(0)}%`;
console.log(
    `UT: assimetria jogador x rival. ${N} partidas por fase x ${STAGES.length} fases = ${N * STAGES.length} por linha (erro ±${((196 * 0.5) / Math.sqrt(N * STAGES.length)).toFixed(1)} pp)`,
);
console.log('| Variante | Nível | V | E | D | V−D | Gols | Força rival − sua | Em campo rival − sua |');
console.log('|---|---|---|---|---|---|---|---|---|');
for (const v of VARIANTS) {
    if (ONLY && !ONLY.includes(v.id)) continue;
    for (const level of LEVEL_ONLY ?? (ALL_LEVELS ? LEVELS : (['normal'] as Level[]))) {
        const t0 = Date.now();
        const r = run(v, level);
        console.log(
            `| ${v.id}: ${v.label} | ${level} (${LEVEL_GAP[level] >= 0 ? '+' : ''}${LEVEL_GAP[level]}) | ${pct(r.win, r.n)} | ${pct(r.draw, r.n)} | ${pct(r.loss, r.n)} | ${(((r.win - r.loss) / r.n) * 100).toFixed(0)} pp | ${(r.gf / r.n).toFixed(2)} x ${(r.ga / r.n).toFixed(2)} | ${(r.gap / r.n).toFixed(1)} | ${(r.fgap / r.n).toFixed(1)} |`,
        );
        console.error(`  ${v.id} ${level}: ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    }
}
