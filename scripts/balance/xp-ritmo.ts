// Ritmo do XP do treinador e dos Dias de jogo (src/store/xp.ts), pro Miguel decidir os números antes de ligar a bandeira.
// Uso: npx tsx scripts/balance/xp-ritmo.ts [--md]
// Modelo: partida média de 45 XP (tabela 1), todo dia jogado (2x na 1ª, baú a cada 7), sem missões nem retroativo
// (jogador novo; com missões, cada uma adianta 100 XP). Fichas de hoje: revisao-ut/RELATORIO.md (casual 351/dia,
// regular 777/dia).
import { levelPrize, XP_RULES, xpLevel, xpToLevel } from '../../src/store/xp';

const AVG = 45;
const DAYS = 182;
const PROFILES = [
    { name: 'casual', perDay: 2, fichasHoje: 351 },
    { name: 'regular', perDay: 8, fichasHoje: 777 },
];
const TARGETS = [5, 10, 20, 30, 50];

const rows: string[][] = [];
for (const p of PROFILES) {
    let xp = 0;
    let matches = 0;
    const reached = new Map<number, { day: number; matches: number }>();
    let fichas = 0;
    let big = 0;
    const picks: string[] = [];
    let level = 1;
    for (let day = 1; day <= DAYS; day++) {
        xp += AVG * (p.perDay + 1) + (day % XP_RULES.cycle === 0 ? XP_RULES.chest : 0);
        if (day % XP_RULES.cycle === 0) big++;
        matches += p.perDay;
        const now = xpLevel(xp).level;
        for (let n = level + 1; n <= now; n++) {
            const pr = levelPrize(n);
            fichas += pr.fichas;
            big += pr.big;
            picks.push(...pr.picks);
        }
        level = now;
        for (const t of TARGETS) if (level >= t && !reached.has(t)) reached.set(t, { day, matches });
    }
    const xpDay = Math.round(xp / DAYS);
    const hoje = p.fichasHoje * DAYS;
    rows.push([
        `${p.name} (${p.perDay}/dia, ~${xpDay} XP/dia)`,
        ...TARGETS.map((t) => {
            const r = reached.get(t);
            return r ? `${r.matches} partidas (dia ${r.day})` : `> ${DAYS} dias`;
        }),
        `nível ${level}`,
        `+${fichas} (${((fichas / hoje) * 100).toFixed(1)}% de ${hoje})`,
        `${big}`,
        picks.join(', ') || '—',
    ]);
}

const head = ['perfil', ...TARGETS.map((t) => `nível ${t}`), 'em 6 meses', 'Fichas extras', 'Pacotes Grandes', 'Picks'];
if (process.argv.includes('--md')) {
    console.log(`| ${head.join(' | ')} |\n|${head.map(() => '---').join('|')}|`);
    for (const r of rows) console.log(`| ${r.join(' | ')} |`);
} else for (const r of rows) console.log(head.map((h, i) => `${h}: ${r[i]}`).join('\n'), '\n');
console.log(`\nXP pra chegar: ${TARGETS.map((t) => `${t} = ${xpToLevel(t)}`).join(' · ')}`);
