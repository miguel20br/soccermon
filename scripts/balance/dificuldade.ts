/**
 * Dificuldade (Miguel, 04/12/2026: "o jogo em geral tá MUITO DIFÍCIL"). Só mede, não muda o jogo.
 *
 *   curva <n> <saida.json>        partidas IA x IA de força variada (sem torcida, os dois com técnico IA): quanto o mais forte ganha
 *                                 por diferença de nota na vaga, e de onde saem os gols da zebra
 *   copa <copas.json>...          resumo das copas do `cup.ts`: queda na 1ª, título e vitória por fase, por faixa da nota
 *   dia <dump.json> [k]           Copa do Dia de verdade (k = 0: só as notas) (`dia-banco.ts`): nota de quem caiu na 1ª x do campeão do dia e
 *                                 a chance que o time tinha na 1ª (a mesma partida refeita com k seeds; padrão 10)
 *
 *   ar <dump-partidas.json>       partidas de verdade (`match_end`): vitória por fase e por Δ nota, por modo
 *
 * Alavancas do motor só na memória (MAX_BEHIND, N3_SAVE, PRESSAO): `applyKnobs` em lib.ts.
 * Uso: scripts/pesado.sh npx tsx scripts/balance/dificuldade.ts curva 1000 /tmp/curva.json
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { buildCupOpponents, CLUBS, cupRival } from '../../src/engine/cup';
import { FORMATIONS, type FormationId } from '../../src/engine/formations';
import { dailySeed } from '../../src/store/daily';
import { aiDraftTeam, applyKnobs, FUTSAL_5, goalKinds, Rng, runMatch, slotAvg, type TeamSetup } from './lib';

const [mode, ...args] = process.argv.slice(2);
const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const pc = (x: number) => `${(100 * x).toFixed(0)}%`;
const band = (r: number) => (r < 70 ? '<70' : r < 75 ? '70–74' : r < 80 ? '75–79' : r < 85 ? '80–84' : '85+');
const BANDS = ['<70', '70–74', '75–79', '80–84', '85+'];
type Kinds = ReturnType<typeof goalKinds>;

if (mode === 'curva') curva(Number(args[0]) || 400, args[1]);
else if (mode === 'copa') copa(args);
else if (mode === 'ar') ar(args[0]);
else if (mode === 'dia') dia(args[0], Number(args[1] ?? 10));
else console.error('modo: curva | copa | dia');

function curva(n: number, out?: string) {
    console.log(`motor: ${applyKnobs()}`);
    const forms = Object.keys(FORMATIONS) as FormationId[];
    const rows: {
        d: number;
        strongWon: boolean;
        so: boolean;
        gf: number;
        ga: number;
        kS: Kinds;
        kW: Kinds;
    }[] = [];
    for (let i = 0; i < n; i++) {
        const rng = new Rng(`curva-${i}`, 'times');
        const mk = (side: string): TeamSetup => {
            const formation = rng.pick(forms);
            return {
                name: side,
                ...aiDraftTeam(rng, rng.pick([-2, -1, 0, 1, 2, 3, 4]), [], formation),
                tactic: 'balanced',
                color: 0,
                formation,
                // os dois com técnico IA (o golpe máximo só sai com técnico ou com o toque do jogador)
                coach: rng.pick(CLUBS).leader,
            };
        };
        const [A, B] = [mk('A'), mk('B')];
        const [home, away] = i % 2 ? [B, A] : [A, B];
        const m = runMatch(FUTSAL_5, home, away, `curva-${i}`, { snapshots: false });
        const d = slotAvg(home) - slotAvg(away);
        const s: 0 | 1 = d >= 0 ? 0 : 1;
        rows.push({
            d: Math.abs(d),
            strongWon: m.winner === s,
            so: !!m.shootout,
            gf: m.score[s],
            ga: m.score[1 - s],
            kS: goalKinds(m, s),
            kW: goalKinds(m, (1 - s) as 0 | 1),
        });
    }
    if (out) writeFileSync(out, JSON.stringify(rows));
    const cuts = [0, 2, 4, 6, 9, 13, 99];
    console.log(
        'Δ nota | jogos | mais forte ganha | pênaltis | forte ganha nos pênaltis | gols/jogo | 3+ de diferença',
    );
    for (let k = 0; k + 1 < cuts.length; k++) {
        const r = rows.filter((x) => x.d >= cuts[k] && x.d < cuts[k + 1]);
        console.log(
            `${cuts[k]}–${cuts[k + 1]} | ${r.length} | ${pc(mean(r.map((x) => +x.strongWon)))} | ${pc(mean(r.map((x) => +x.so)))} | ${pc(mean(r.filter((x) => x.so).map((x) => +x.strongWon)))} | ${mean(r.map((x) => x.gf + x.ga)).toFixed(2)} | ${pc(mean(r.map((x) => +(Math.abs(x.gf - x.ga) >= 3))))}`,
        );
    }
    const so = rows.filter((x) => x.so);
    console.log(
        `pênaltis: ${so.length} disputas, o mais forte ganha ${pc(mean(so.map((x) => +x.strongWon)))}; gols/jogo ${mean(rows.map((x) => x.gf + x.ga)).toFixed(2)}`,
    );
    const big = rows.filter((x) => x.d >= 4);
    const zebra = big.filter((x) => !x.strongWon);
    const normal = big.filter((x) => x.strongWon);
    console.log(
        `\nΔ ≥ 4: ${big.length} jogos, zebra ${pc(zebra.length / big.length)}; zebras nos pênaltis ${pc(mean(zebra.map((x) => +x.so)))}`,
    );
    const per = (rs: typeof rows, side: 'kS' | 'kW') =>
        (Object.keys(rs[0]?.[side] ?? {}) as (keyof Kinds)[])
            .map((k) => `${k} ${mean(rs.map((x) => x[side][k])).toFixed(2)}`)
            .join(' · ');
    console.log(`gols do fraco por jogo, quando ganha:  ${per(zebra, 'kW')}`);
    console.log(`gols do fraco por jogo, quando perde:  ${per(normal, 'kW')}`);
    console.log(`gols do forte por jogo, quando perde:  ${per(zebra, 'kS')}`);
    console.log(`gols do forte por jogo, quando ganha:  ${per(normal, 'kS')}`);
    // contrafactual: tirando os gols de golpe máximo dos dois, a zebra ainda ganha?
    const noMax = zebra.filter((x) => x.gf - x.kS.max > x.ga - x.kW.max || x.so).length;
    const noMaxSo = zebra.filter((x) => !x.so && x.gf - x.kS.max >= x.ga - x.kW.max).length;
    console.log(
        `zebras (fora pênaltis) que não aconteceriam sem os gols de golpe máximo: ${pc(noMaxSo / Math.max(1, zebra.length))} (vira empate ou vitória do forte); com pênaltis, viram ${pc(noMax / Math.max(1, zebra.length))}`,
    );
}

type Cup = any;
function copa(files: string[]) {
    const cups: Cup[] = files.flatMap((f) => JSON.parse(readFileSync(f, 'utf8')));
    const first = (c: Cup) => c.stages.find((x: Cup) => x.stage === 0);
    const lostFirst = (c: Cup) => !c.stages.some((x: Cup) => x.stage === 0 && x.won);
    const fell1st = (c: Cup) => !first(c).won; // perdeu a 1ª partida (mesmo que tenha repescagem)
    const games = cups.flatMap((c) => c.stages);
    console.log(
        `copas ${cups.length} · cai na 1ª fase ${pc(mean(cups.map((c) => +lostFirst(c))))} · perde a 1ª partida ${pc(mean(cups.map((c) => +fell1st(c))))} · título ${pc(mean(cups.map((c) => +c.champion)))} · gols/jogo ${mean(games.map((x: Cup) => x.gf + x.ga)).toFixed(2)} · pênaltis ${pc(mean(games.map((x: Cup) => +x.so)))} · nota do time ${mean(cups.map((c) => first(c).rTeam)).toFixed(1)}`,
    );
    console.log(
        `por fase (vitória · nota rival): ${[0, 1, 2, 3]
            .map((s) => {
                const st = games.filter((x: Cup) => x.stage === s && !x.retry);
                return `${s}: ${pc(mean(st.map((x: Cup) => +x.won)))} · ${mean(st.map((x: Cup) => x.rOpp)).toFixed(1)}`;
            })
            .join(' | ')}`,
    );
    console.log('faixa (nota na 1ª) | copas | cai na 1ª fase | título | vitória por fase');
    for (const b of BANDS) {
        const cs = cups.filter((c) => band(first(c).rTeam) === b);
        if (!cs.length) continue;
        const ph = [0, 1, 2, 3]
            .map((s) => {
                const st = cs.flatMap((c) => c.stages.filter((x: Cup) => x.stage === s && !x.retry));
                return st.length ? pc(mean(st.map((x: Cup) => +x.won))) : '-';
            })
            .join('/');
        console.log(
            `${b} | ${cs.length} | ${pc(mean(cs.map((c) => +lostFirst(c))))} | ${pc(mean(cs.map((c) => +c.champion)))} | ${ph}`,
        );
    }
    const bk = new Map<number, number[]>();
    for (const x of games) {
        const k = Math.max(-10, Math.min(25, Math.floor((x.rTeam - x.rOpp) / 5) * 5));
        bk.set(k, [...(bk.get(k) ?? []), +x.won]);
    }
    console.log(
        'vitória por Δ nota (time − rival, com a torcida e o técnico do rival):',
        [...bk]
            .sort((a, b) => a[0] - b[0])
            .map(([k, xs]) => `${k}..${k + 5}: ${pc(mean(xs))} (${xs.length})`)
            .join(' · '),
    );
}

function dia(file: string, k: number) {
    const runs: any[] = JSON.parse(readFileSync(file, 'utf8')).filter((r: any) => r.matches?.[0]?.team?.lineup);
    const opps = new Map<string, TeamSetup[]>();
    const oppOf = (day: string) => {
        if (!opps.has(day)) opps.set(day, buildCupOpponents(dailySeed(day)));
        return opps.get(day)!;
    };
    const rows = runs.map((r) => {
        const team: TeamSetup = { ...r.matches[0].team, manualSubs: true };
        const opp = oppOf(r.day)[0];
        const won0 = r.wins > 0;
        // a mesma 1ª partida com k seeds: a chance que esse time tinha contra esse rival
        let w = 0;
        for (let i = 0; i < k; i++)
            w += +(
                runMatch(FUTSAL_5, team, cupRival(opp, true), `${dailySeed(r.day)}-stage-0-alt${i}`, {
                    snapshots: false,
                }).winner === 0
            );
        return {
            day: r.day,
            engine: r.engine_version,
            wins: r.wins,
            champion: r.champion,
            won0,
            rTeam: slotAvg(team),
            rOpp: slotAvg(opp),
            p: k ? w / k : Number.NaN, // k = 0: sem refazer (rápido, fora da fila)
        };
    });
    console.log(
        `tentativas com time: ${rows.length} · caiu na 1ª ${pc(mean(rows.map((r) => +!r.won0)))} · título ${pc(mean(rows.map((r) => +r.champion)))} · nota média ${mean(rows.map((r) => r.rTeam)).toFixed(1)} x rival da 1ª ${mean(rows.map((r) => r.rOpp)).toFixed(1)}`,
    );
    const lost = rows.filter((r) => !r.won0);
    console.log(
        `quem caiu na 1ª: nota ${mean(lost.map((r) => r.rTeam)).toFixed(1)}, chance que tinha (refeita ${k}x) ${pc(mean(lost.map((r) => r.p)))}; quem passou: nota ${mean(rows.filter((r) => r.won0).map((r) => r.rTeam)).toFixed(1)}, chance ${pc(mean(rows.filter((r) => r.won0).map((r) => r.p)))}`,
    );
    console.log(`chance média de passar da 1ª (todos, refeita): ${pc(mean(rows.map((r) => r.p)))}`);
    // dias com campeão: quem caiu na 1ª tinha time melhor que o campeão?
    const days = [...new Set(rows.map((r) => r.day))];
    let pares = 0;
    let melhor = 0;
    for (const d of days) {
        const champs = rows.filter((r) => r.day === d && r.champion);
        const out = rows.filter((r) => r.day === d && !r.won0);
        for (const c of champs)
            for (const o of out) {
                pares++;
                melhor += +(o.rTeam > c.rTeam);
            }
    }
    console.log(
        `pares (caiu na 1ª, campeão do mesmo dia): ${pares}; o que caiu tinha nota maior em ${pc(melhor / Math.max(1, pares))}`,
    );
    console.log('faixa | tentativas | caiu na 1ª (real) | chance de cair (refeita)');
    for (const b of BANDS) {
        const rs = rows.filter((r) => band(r.rTeam) === b);
        if (rs.length)
            console.log(
                `${b} | ${rs.length} | ${pc(mean(rs.map((r) => +!r.won0)))} | ${pc(1 - mean(rs.map((r) => r.p)))}`,
            );
    }
}

function ar(file: string) {
    const ms: { stage: number; delta: number | null; won: boolean; so: boolean; mode: string | null }[] = JSON.parse(
        readFileSync(file, 'utf8'),
    );
    for (const mo of [...new Set(ms.map((m) => m.mode ?? 'copa'))]) {
        const rs = ms.filter((m) => (m.mode ?? 'copa') === mo);
        console.log(`\n${mo}: ${rs.length} partidas`);
        const st = [...new Set(rs.map((m) => m.stage))].sort((a, b) => a - b);
        console.log(
            `por fase (vitória · Δ médio · pênaltis): ${st
                .map((s) => {
                    const x = rs.filter((m) => m.stage === s);
                    const d = x.filter((m) => m.delta !== null).map((m) => m.delta as number);
                    return `${s}: ${pc(mean(x.map((m) => +m.won)))} · ${mean(d).toFixed(1)} · ${pc(mean(x.map((m) => +m.so)))} (${x.length})`;
                })
                .join(' | ')}`,
        );
        const cuts = [-99, -5, 0, 5, 10, 15, 20, 99];
        console.log(
            `vitória por Δ (seu time − rival): ${cuts
                .slice(0, -1)
                .map((c, k) => {
                    const x = rs.filter((m) => m.delta !== null && m.delta >= c && m.delta < cuts[k + 1]);
                    return `${c}..${cuts[k + 1]}: ${pc(mean(x.map((m) => +m.won)))} (${x.length})`;
                })
                .join(' · ')}`,
        );
    }
}
