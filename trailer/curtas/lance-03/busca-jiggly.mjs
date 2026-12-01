// Lance #3: acha o &k= do ?demo=comemoracao&sp=39 em que a Jigglypuff tem rival perto no gol (o rabisco só sai com rival
// a menos de 4 m, headsNear do MatchScene). Mesma montagem do demo (sementes com39-k, time 95, 68, 39, 39, 39) e o mesmo
// critério do capturar.mjs do News #3: rival a menos de 3 m de 0,5 a 2,2 s depois do gol.
//   BASE_URL=http://localhost:<p> node trailer/curtas/lance-03/busca-jiggly.mjs [k0] [quantos]
import puppeteer from 'puppeteer-core';

const [k0 = 0, n = 5] = process.argv.slice(2).map(Number);
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ['--no-sandbox'] });
const page = await browser.newPage();
await page.goto(process.env.BASE_URL ?? 'http://localhost:8080', { waitUntil: 'networkidle0', timeout: 120000 });
const achados = await page.evaluate(
    async (k0, n) => {
        const { useGame, playerTeam } = await import('/src/store/game-store.ts');
        const { createInstance } = await import('/src/engine/instance.ts');
        const { Rng } = await import('/src/engine/rng.ts');
        const { runMatch } = await import('/src/engine/runners/batch-runner.ts');
        const { FUTSAL_5 } = await import('/src/engine/config.ts');
        const { cupRival } = await import('/src/engine/cup.ts');
        const { SNAP_STRIDE } = await import('/src/engine/state.ts');
        const store = useGame.getState();
        const out = [];
        for (let k = k0; k < k0 + 400 && out.length < n; k++) {
            store.newRun('Demo FC', `com39-${k}`);
            const base = useGame.getState().run;
            const rng = new Rng(`com39-${k}`, 'demo');
            const lineup = [95, 68, 39, 39, 39].map((id) => createInstance(id, rng));
            const run = { ...base, formation: '1-2-1', picks: lineup, lineup: lineup.map((p) => p.uid), bench: [], captainUid: lineup[4].uid, draftRound: 7, status: 'lineup' };
            const r = runMatch(FUTSAL_5, { ...playerTeam(run), manualSubs: true }, cupRival(run.opponents[0], true), `${run.seed}-stage-0`, {});
            // o demo pega o 1º gol da espécie: só ele conta
            const goal = r.events.find((e) => e.type === 'goal' && e.team === 0 && !e.ownGoal && r.roster[e.by]?.speciesId === 39);
            if (!goal) continue;
            const dists = r.snapshots
                .filter((sn) => sn.tick >= goal.tick + 10 && sn.tick <= goal.tick + 44)
                .map((sn) => {
                    const [x, y] = [sn.p[goal.by * SNAP_STRIDE], sn.p[goal.by * SNAP_STRIDE + 1]];
                    return Math.min(...r.roster.map((q, i) => (q.team === 1 ? Math.hypot(sn.p[i * SNAP_STRIDE] - x, sn.p[i * SNAP_STRIDE + 1] - y) : 99)));
                });
            if (dists.every((d) => d < 3 && d > 1.2)) out.push({ k, tick: goal.tick, perto: Math.max(...dists).toFixed(2) });
        }
        return out;
    },
    k0,
    n,
);
console.log(JSON.stringify(achados));
await browser.close();
