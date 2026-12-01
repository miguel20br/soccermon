// Soccermon News #3 (28/11, a partir do capturar da edição especial): grava as telas da 0.10.0 quadro a quadro, headless,
// com o relógio da página parado (page.clock do Playwright) e as animações CSS avançadas à mão. Tudo com o Natal ligado.
// Precisa do servidor de dev da v010 (npx vite --config vite/config.dev.mjs --port <p> --strictPort).
//   BASE_URL=http://localhost:<p> node trailer/curtas/news-03/capturar.mjs <pasta-de-saida> [tomada ...]
// Tomadas: menu (o Estádio nevando, ?natal=1), titulo (o "Natal 2026" de gelo da galeria ?lab=titulos), jiggly, slowpoke,
// voltorb, charizard, squirtle, meowth, cubone, kadabra (v3) (as comemorações próprias, ?demo=comemoracao&sp=N), secreta (a faixa REVANCHE DE
// VERMILION, ?demo=secreta&id=vermilion), versus (o VERSUS da final da Copa de Natal com o Snorlax de capitão) e desafio
// (a folha do Desafio de Natal com os 8 degraus, ?desafio=aberto).
import { mkdirSync } from 'node:fs';

const NPX_PLAYWRIGHT = '/home/bartolomeu/.npm/_npx/9833c18b2d85bc59/node_modules/playwright/index.mjs';
const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright').catch(() => import(NPX_PLAYWRIGHT));
const BASE = process.env.BASE_URL ?? 'http://localhost:8080';
const [OUT = 'trailer/curtas/news-03/midia/n3', ...so] = process.argv.slice(2);
const FPS = 30;
const DT = 1000 / FPS;
// sem os balões e anéis de dica por cima, sem o controle do laboratório do menu
const LIMPA = '.sl-ring,.sl-ring-target,.sl-cue-row,.coach,.coach-bubble,.mm-lab-ctl,[class*="lab-switch"],.help-fab,.mx-cue{display:none!important}';
const TELA = { x: 0, y: 0, w: 405, h: 720 };
mkdirSync(OUT, { recursive: true });

// v3: o Chromium que estiver instalado (o npx do Playwright pedia a revisão 1247; a máquina tem a 1248). CHROME=<caminho> troca
const CHROME = process.env.CHROME ?? '/home/bartolomeu/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell';
const browser = await chromium.launch({ headless: true, ...((await import('node:fs')).existsSync(CHROME) ? { executablePath: CHROME } : {}) });

/** Abre `url` com o relógio parado, roda `prep` e grava `seg` segundos do recorte `alvo`; `cada(i, page)` roda antes de cada quadro. */
async function tomada(nome, { url, dpr = 2.6667, prep, alvo = TELA, seg, cada, vp = { w: 405, h: 720 }, jpg = false }) {
    if (so.length && !so.includes(nome)) return;
    const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: dpr, locale: 'pt-BR' });
    await ctx.addInitScript(() => localStorage.setItem('soccermon-packs-opened', '10'));
    const page = await ctx.newPage();
    page.on('pageerror', (e) => console.error(`[${nome}] erro na página:`, e.message));
    // os GIFs andam no relógio da gravação (o mesmo do capturar da edição especial)
    await page.addInitScript(() => {
        const gifs = new Map();
        const carrega = (src) => {
            if (!gifs.has(src))
                gifs.set(src, (async () => {
                    const dec = new ImageDecoder({ data: await (await fetch(src)).arrayBuffer(), type: 'image/gif' });
                    await dec.tracks.ready;
                    const c = document.createElement('canvas');
                    const urls = [];
                    const durs = [];
                    for (let i = 0; i < dec.tracks.selectedTrack.frameCount; i++) {
                        const { image } = await dec.decode({ frameIndex: i });
                        c.width = image.displayWidth;
                        c.height = image.displayHeight;
                        const cx = c.getContext('2d');
                        cx.clearRect(0, 0, c.width, c.height);
                        cx.drawImage(image, 0, 0);
                        urls.push(c.toDataURL());
                        durs.push(Math.max(20, (image.duration ?? 100000) / 1000));
                        image.close();
                    }
                    return { urls, durs, total: durs.reduce((a, b) => a + b, 0) };
                })());
            return gifs.get(src);
        };
        let agora = 0;
        window.__gifTick = (ms) => {
            agora += ms;
            return Promise.all([...document.querySelectorAll('img')].map(async (im) => {
                const attr = im.getAttribute('src') || '';
                if (!attr.startsWith('data:') && attr !== im.dataset.gifSrc) {
                    if (!/\.gif(\?|$)/.test(attr)) return;
                    im.dataset.gifSrc = attr;
                    im.dataset.gifT0 = String(agora);
                }
                if (!im.dataset.gifSrc || !im.checkVisibility({ visibilityProperty: true })) return;
                const g = await carrega(new URL(im.dataset.gifSrc, location.href).href);
                let t = (agora - Number(im.dataset.gifT0)) % g.total;
                let i = 0;
                while (i < g.durs.length - 1 && t >= g.durs[i]) t -= g.durs[i++];
                if (im.dataset.gifFrame !== String(i)) {
                    im.dataset.gifFrame = String(i);
                    im.src = g.urls[i];
                    await im.decode().catch(() => {});
                }
            }));
        };
    });
    await page.clock.install();
    await page.goto(`${BASE}/${url}`);
    await page.addStyleTag({ content: LIMPA });
    const anda = async (ms) => {
        await page.clock.runFor(ms);
        await page.evaluate((d) => {
            for (const an of document.getAnimations()) {
                if (an.__vt === undefined) {
                    an.pause();
                    an.__vt = Number(an.currentTime ?? 0);
                }
                an.__vt += d;
                an.currentTime = an.__vt;
            }
            return window.__gifTick(d);
        }, ms);
    };
    /** Anda o relógio até `ok()` dar verdade (a rede e os módulos chegam no tempo real). */
    const ate = async (ok, max = 60000) => {
        for (let t = 0; t < max; t += 100) {
            if (await page.evaluate(ok).catch(() => false)) return;
            await anda(100);
            await page.waitForTimeout(30);
        }
        throw new Error(`[${nome}] não chegou: ${ok}`);
    };
    const r = (await prep?.({ page, anda, ate })) ?? {};
    if (seg) {
        await page.clock.pauseAt(Math.max(await page.evaluate(() => Date.now()), Date.now()) + 2000);
        const dir = `${OUT}/${nome}`;
        mkdirSync(dir, { recursive: true });
        const n = Math.round(seg * FPS);
        const a = r.alvo ?? alvo;
        for (let i = 0; i < n; i++) {
            if (cada) await cada(i, page);
            await page.screenshot({ path: `${dir}/${String(i).padStart(4, '0')}.${jpg ? 'jpg' : 'png'}`, clip: { x: a.x, y: a.y, width: a.w, height: a.h }, ...(jpg ? { type: 'jpeg', quality: 92 } : {}) });
            await anda(DT);
        }
        console.log(`${nome}: ${n} quadros → ${dir}`);
    }
    await ctx.close();
}

/** Partida de um demo que abre na escalação: "Voltar pra partida" e o resume (como no News #2). */
const volta = async ({ page, ate, anda }) => {
    await ate(() => [...document.querySelectorAll('button')].some((b) => /Voltar pra partida/.test(b.textContent)));
    // v2: sem os nomes em quadra (o "Ekans" ficava em cima da Jigglypuff): a opção Nomes na quadra = nenhum
    await page.evaluate(async () => {
        const { useGame } = await import('/src/store/game-store.ts');
        useGame.setState((s) => ({ settings: { ...s.settings, namesOnField: 'none' } }));
    });
    await page.getByText('Voltar pra partida').first().click();
    await anda(1500);
    await page.evaluate(() => window.__soccermonBus.emit('match:resume'));
    await ate(() => !!document.querySelector('canvas'));
};

// o Estádio no Natal: a neve, as luzes, o logo de gorrinho e o Pikachu de gorro
await tomada('menu', {
    url: '?natal=1',
    seg: Number(process.env.SEG ?? 5),
    prep: async ({ page }) => {
        await page.locator('.dn-strip').first().waitFor({ timeout: 60000 });
        await page.waitForTimeout(2500);
    },
});
// o título "Natal 2026" de gelo, o maior da galeria (?lab=titulos), no painel escuro
await tomada('titulo', {
    url: '?lab=titulos&natal=1',
    dpr: 4,
    seg: Number(process.env.SEG ?? 4),
    prep: async ({ page }) => {
        const el = page.locator('.title-ice').nth(2);
        await el.waitFor({ timeout: 60000 });
        await page.waitForTimeout(1500);
        const b = await el.boundingBox();
        const m = 14;
        return { alvo: { x: b.x - m, y: b.y - m, w: b.width + 2 * m, h: b.height + 2 * m } };
    },
});
// as comemorações próprias da 0.10.0, com a neve na quadra
// só a quadra (o celular em pé, 405 x 300 a partir de y 160) em 4x (1620 x 1200, JPEG: o disco é curto): o canvas do jogo
// desenha no devicePixelRatio (sharp-canvas.ts), então o clipes.mjs recorta em volta de quem comemora sem perder pixel.
// (deitado, 720 x 405, a quadra fica menor: o painel do lado come a tela.). `K=jiggly=3,...` escolhe a semente (&k=)
const QUADRA = { dpr: 4, jpg: true, alvo: { x: 0, y: 160, w: 405, h: 300 } };
const K = Object.fromEntries((process.env.K ?? '').split(',').filter(Boolean).map((p) => p.split('=')));
// a Jigglypuff só rabisca rival a menos de 4 m (headsNear do MatchScene): o demo pega o 1º gol dela, que quase sempre sai
// longe de todo mundo. Aqui a mesma montagem do ?demo=comemoracao, mas a semente só serve se o rival mais perto fica a
// menos de 3 m dela de 0,5 a 2,2 s depois do gol (o rabisco começa em 1,6 s)
const jigglyPerto = async (o) => {
    const { page } = o;
    await page.locator('.dn-strip').first().waitFor({ timeout: 60000 });
    const achou = await page.evaluate(async ([k0, dmin]) => {
        const { useGame, playerTeam } = await import('/src/store/game-store.ts');
        const { createInstance } = await import('/src/engine/instance.ts');
        const { Rng } = await import('/src/engine/rng.ts');
        const { runMatch } = await import('/src/engine/runners/batch-runner.ts');
        const { ENGINE_VERSION, FUTSAL_5 } = await import('/src/engine/config.ts');
        const { cupRival } = await import('/src/engine/cup.ts');
        const { SNAP_STRIDE } = await import('/src/engine/state.ts');
        const store = useGame.getState();
        for (let k = k0; k < k0 + 300; k++) {
            store.newRun('Demo FC', `jig-${k}`);
            const base = useGame.getState().run;
            const rng = new Rng(`jig-${k}`, 'demo');
            const lineup = [95, 68, 39, 39, 39].map((id) => createInstance(id, rng));
            const run = { ...base, formation: '1-2-1', picks: lineup, lineup: lineup.map((p) => p.uid), bench: [], captainUid: lineup[4].uid, draftRound: 7, status: 'lineup' };
            const team = { ...playerTeam(run), manualSubs: true };
            const r = runMatch(FUTSAL_5, team, cupRival(run.opponents[0], true), `${run.seed}-stage-0`, {});
            const goal = r.events.find((e) => e.type === 'goal' && e.team === 0 && !e.ownGoal && r.roster[e.by]?.speciesId === 39);
            if (!goal) continue;
            const perto = r.snapshots.filter((sn) => sn.tick >= goal.tick + 10 && sn.tick <= goal.tick + 44).every((sn) => {
                const [x, y] = [sn.p[goal.by * SNAP_STRIDE], sn.p[goal.by * SNAP_STRIDE + 1]];
                return r.roster.some((q, i) => {
                    const d = Math.hypot(sn.p[i * SNAP_STRIDE] - x, sn.p[i * SNAP_STRIDE + 1] - y);
                    return q.team === 1 && d < 3 && d > dmin;
                });
            });
            if (!perto) continue;
            const live = { stage: 0, orders: [], tick: Math.max(1, goal.tick - 60), engine: ENGINE_VERSION };
            useGame.setState({ run: { ...run, lockedTeam: team, live }, screen: 'lineup' });
            return `jig-${k}: gol no tick ${goal.tick}`;
        }
        return null;
    }, [Number(process.env.JIG_K ?? 0), Number(process.env.JIG_MIN ?? 1.2)]);
    console.log('jiggly:', achou);
    await volta(o);
};
await tomada('jiggly', { ...QUADRA, url: '?natal=1', seg: Number(process.env.SEG ?? 9), prep: jigglyPerto });
// v4: SEM_TEXTO=1 apaga o GOOOOL! e o aviso "Só o capitão solta o golpe máximo" da quadra (o Squirtle põe os óculos
// bem embaixo deles): o dicionário do jogo é o mesmo objeto, então trocar os textos por um espaço basta
const semTexto = async (o) => {
    await o.ate(() => [...document.querySelectorAll('button')].some((b) => /Voltar pra partida/.test(b.textContent)));
    await o.page.evaluate(async () => {
        const { dict } = await import('/src/i18n/index.ts');
        const d = dict();
        d.battle.goal = ' ';
        d.match.agency.maxCaptainOnly = ' ';
    });
    await volta(o);
};
for (const [nome, sp, s] of [ ['slowpoke', 79, 10], ['voltorb', 100, 12], ['charizard', 6, 10], ['squirtle', 7, 10], ['meowth', 52, 10], ['cubone', 104, 10], ['kadabra', 64, 10]])
    await tomada(nome, { ...QUADRA, url: `?demo=comemoracao&sp=${sp}&natal=1&k=${K[nome] ?? 0}`, seg: Number(process.env.SEG ?? s), prep: process.env.SEM_TEXTO ? semTexto : volta });
// a sinergia secreta REVANCHE DE VERMILION (Pikachu contra Raichu) se revelando em quadra
await tomada('secreta', { ...QUADRA, url: '?demo=secreta&id=vermilion&natal=1', seg: Number(process.env.SEG ?? 9), prep: volta });
// o VERSUS da final da Copa de Natal: a Copa do Dia de 24/12 (rivais de Gelo) na fase 4, com o Snorlax de capitão
await tomada('versus', {
    url: '?natal=1',
    seg: Number(process.env.SEG ?? 6),
    prep: async ({ page }) => {
        await page.locator('.dn-strip').first().waitFor({ timeout: 60000 });
        await page.evaluate(async () => {
            const { useGame } = await import('/src/store/game-store.ts');
            const { createInstance } = await import('/src/engine/instance.ts');
            const { Rng } = await import('/src/engine/rng.ts');
            useGame.getState().newRun('Pallet FC', 'natal-news3', '2026-12-24');
            await new Promise((r) => setTimeout(r, 1200));
            const base = useGame.getState().run;
            const rng = new Rng('natal-news3', 'demo');
            const lineup = [95, 68, 26, 25, 52].map((id) => createInstance(id, rng));
            const bench = [39, 79].map((id) => createInstance(id, rng));
            useGame.setState({
                run: {
                    ...base,
                    formation: '1-2-1',
                    picks: [...lineup, ...bench],
                    lineup: lineup.map((p) => p.uid),
                    bench: bench.map((p) => p.uid),
                    captainUid: lineup[3].uid,
                    draftRound: 7,
                    stage: 3,
                    results: [0, 1, 2].map((stage) => ({ stage, opponent: base.opponents[stage].name, score: [2, 1], shootout: null, won: true, final: false })),
                    status: 'lineup',
                },
                screen: 'lineup',
            });
            console.log('final:', base.opponents[3].name, base.opponents[3].lineup.map((p) => p.speciesId).join(','));
        });
        await page.waitForTimeout(1500);
        await page.locator('button', { hasText: /^Jogar/ }).first().click();
        await page.waitForTimeout(150);
    },
});
// a folha do Desafio de Natal (aberto, 4.210 de 10.000 gols) com os 8 degraus
await tomada('desafio', {
    url: '?natal=1&desafio=aberto&gols=4210&meus=37',
    seg: Number(process.env.SEG ?? 3),
    prep: async ({ page }) => {
        await page.locator('.dn-strip').first().waitFor({ timeout: 60000 });
        await page.waitForTimeout(1500);
        await page.locator('.dn-strip').first().click();
        await page.waitForTimeout(100);
    },
});
await browser.close();
