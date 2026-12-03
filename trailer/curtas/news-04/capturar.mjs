// Soccermon News #4 (03/12, a partir do capturar do News #3): grava as telas da 0.10.1 quadro a quadro, headless, com o
// relógio da página parado (page.clock do Playwright) e as animações CSS avançadas à mão. Tudo com o Natal ligado.
// Precisa do servidor de dev da v0101 (npx vite --config vite/config.dev.mjs --port <p> --strictPort).
//   BASE_URL=http://localhost:<p> node trailer/curtas/news-04/capturar.mjs <pasta-de-saida> [tomada ...]
// Tomadas: gancho (o pacote do draft abrindo, e a carta do meio é o Ditto disfarçado de Pikachu de Natal, com os olhinhos
// de ponto), natal (o pacote do draft com a carta do meio de Natal), snorlax (o Snorlax de gorro: o gol e a comemoração,
// ?demo=comemoracao&sp=143&natal=1), desafio (a folha do Desafio de Natal com a barra subindo), e os quadros parados
// duelo (o Mercado entre os jogos do melhor de 3), clube (o Clube do Time Ultimate) e revelado (o Ditto depois do toque).
import { mkdirSync } from 'node:fs';

const NPX_PLAYWRIGHT = '/home/bartolomeu/.npm/_npx/9833c18b2d85bc59/node_modules/playwright/index.mjs';
const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright').catch(() => import(NPX_PLAYWRIGHT));
const BASE = process.env.BASE_URL ?? 'http://localhost:8080';
const [OUT = 'trailer/curtas/news-04/midia/n4', ...so] = process.argv.slice(2);
const FPS = 30;
// a língua do jogo vem do navegador (detectLang): LOCALE=en-US grava as telas em inglês (a versão EN do vídeo)
const LOCALE = process.env.LOCALE ?? 'pt-BR';
const DT = 1000 / FPS;
// sem os balões e anéis de dica por cima, sem o controle do laboratório do menu
const LIMPA = '.tip-bubble,.tip-spot,.sl-ring,.sl-ring-target,.sl-cue-row,.coach,.coach-bubble,.mm-lab-ctl,[class*="lab-switch"],.help-fab,.mx-cue{display:none!important}';
const TELA = { x: 0, y: 0, w: 405, h: 720 };
mkdirSync(OUT, { recursive: true });

// v3: o Chromium que estiver instalado (o npx do Playwright pedia a revisão 1247; a máquina tem a 1248). CHROME=<caminho> troca
const CHROME = process.env.CHROME ?? '/home/bartolomeu/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell';
const browser = await chromium.launch({ headless: true, ...((await import('node:fs')).existsSync(CHROME) ? { executablePath: CHROME } : {}) });

/** Abre `url` com o relógio parado, roda `prep` e grava `seg` segundos do recorte `alvo`; `cada(i, page)` roda antes de cada quadro. */
async function tomada(nome, { url, dpr = 2.6667, prep, alvo = TELA, seg, cada, vp = { w: 405, h: 720 }, jpg = false }) {
    if (so.length && !so.includes(nome)) return;
    const ctx = await browser.newContext({ viewport: { width: vp.w, height: vp.h }, deviceScaleFactor: dpr, locale: LOCALE });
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
    // v4 (News #4): as animações da página paradas (taxa 0): só andam no `anda`, pelo relógio da gravação. Sem isso, a que
    // nascia durante um print (4x leva ~0,3 s) já começava adiantada no tempo real (o pacote do draft abria em 8 quadros)
    const cdp = await ctx.newCDPSession(page);
    await cdp.send('Animation.enable');
    await cdp.send('Animation.setPlaybackRate', { playbackRate: 0 });
    await page.clock.install();
    await page.goto(`${BASE}/${url}`);
    await page.addStyleTag({ content: LIMPA });
    const anda = async (ms) => {
        await page.clock.runFor(ms);
        await page.evaluate((d) => {
            for (const an of document.getAnimations()) {
                // v4 (News #4): animação nova começa do zero (nasceu no máximo um quadro antes) e a que alguém pôs pra rodar
                // de novo (o CardPack faz `startTime = agora` em cada carta) recomeça do zero: com a taxa 0 da página, o
                // currentTime dela vinha de um relógio que não é o da gravação
                if (an.__vt === undefined || an.playState === 'running') {
                    an.pause();
                    an.__vt = 0;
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

/** Partida de um demo que abre na escalação: "Voltar pra partida" e o resume (como no News #3), sem os nomes em quadra. */
const volta = async ({ page, ate, anda }) => {
    await ate(() => [...document.querySelectorAll('button')].some((b) => /Voltar pra partida/.test(b.textContent)));
    await page.evaluate(async () => {
        const { useGame } = await import('/src/store/game-store.ts');
        useGame.setState((s) => ({ settings: { ...s.settings, namesOnField: 'none' } }));
    });
    await page.getByText('Voltar pra partida').first().click();
    await anda(1500);
    await page.evaluate(() => window.__soccermonBus.emit('match:resume'));
    await ate(() => !!document.querySelector('canvas'));
};
// só a quadra (o celular em pé, 405 x 300 a partir de y 160) em 4x (1620 x 1200, JPEG); `K=snorlax=3` escolhe a semente (&k=)
const QUADRA = { dpr: 4, jpg: true, alvo: { x: 0, y: 160, w: 405, h: 300 } };
const K = Object.fromEntries((process.env.K ?? '').split(',').filter(Boolean).map((p) => p.split('=')));

// ===================== o draft (as 3 opções saem do pacote compacto, uma de cada vez) =====================
/** Monta a copa no draft na vaga de Ala (como o ?demo=draft&fase=opcoes) com as 3 opções `ids`; `natal` = os índices
 *  que são carta Evento de Natal; `ditto` = o índice que é um Ditto de Natal disfarçado de Pikachu. Só troca de tela
 *  (go('draft')) no começo da gravação, pra o pacote abrir do zero. */
const draft = (ids, natal = [], ditto = -1) => async ({ page, ate }) => {
    await ate(async () => document.querySelectorAll('button').length > 3 && (await import('/src/store/game-store.ts')).useGame.persist.hasHydrated());
    return page.evaluate(async ([ids, natal, ditto]) => {
        const { useGame } = await import('/src/store/game-store.ts');
        const { createInstance } = await import('/src/engine/instance.ts');
        const { Rng } = await import('/src/engine/rng.ts');
        const { NATAL_EVENT } = await import('/src/engine/specials.ts');
        const DM = await import('/src/ui/components/DittoMask.tsx');
        // o Ditto só se disfarça de quem tem os olhos medidos: aqui, só o Pikachu (as caixas medidas na arte da carta)
        for (const k of Object.keys(DM.DITTO_FACES)) delete DM.DITTO_FACES[k];
        DM.DITTO_FACES[25] = [[8, 14, 10, 17], [17, 13, 20, 16]]; // as caixas do teaser 06/12 (teaser-0612/carta.mjs)
        const g = () => useGame.getState();
        g().newRun('Pallet FC', 'news4-draft');
        g().chooseFormation('1-2-1');
        g().pick(g().run.options[0].uid, { zone: 'lineup', index: 1 });
        g().chooseSlot({ zone: 'lineup', index: 2 });
        const sp = { kind: 'evento', type: 'Ice', event: NATAL_EVENT };
        const rng = new Rng('news4', 'draft');
        let achou = null;
        const options = ids.map((id, i) => {
            if (i !== ditto) {
                const o = createInstance(id, rng, 1);
                return natal.includes(i) ? { ...o, special: sp } : o;
            }
            // um Ditto de Natal cujo disfarce é o Pikachu (a semente do disfarce é o uid; o metal tem que ser o do Pikachu)
            for (let k = 0; k < 400; k++) {
                const d = { ...createInstance(132, new Rng(`news4-ditto-${k}`, 'x'), 1 + (k % 5) * 10), special: sp };
                if (DM.dittoDisguise(d).speciesId === 25) return (achou = d);
            }
            throw new Error('nenhum Ditto vira Pikachu');
        });
        useGame.setState({ run: { ...g().run, options } });
        window.__vaiDraft = () => g().go('draft');
        return achou && `ditto ${achou.uid} nível ${achou.level}`;
    }, [ids, natal, ditto]);
};
const vai = (i, page) => (i === 0 ? page.evaluate(() => window.__vaiDraft()) : null);
await tomada('gancho', { url: '?natal=1', dpr: 4, jpg: true, seg: Number(process.env.SEG ?? 3.5), prep: draft([1, 25, 7], [], 1), cada: vai });
await tomada('natal', { url: '?natal=1', dpr: 4, jpg: true, seg: Number(process.env.SEG ?? 3), prep: draft([4, 133, 54], [1]), cada: vai });
// o Ditto depois do toque (o disfarce derrete e a carta é o Ditto): o mesmo pacote, tocado no fim
await tomada('revelado', {
    url: '?natal=1',
    dpr: 4,
    jpg: true,
    seg: Number(process.env.SEG ?? 2.6),
    prep: draft([1, 25, 7], [], 1),
    cada: async (i, page) => {
        if (i === 0) await page.evaluate(() => window.__vaiDraft());
        if (i === 45) await page.evaluate(() => document.querySelectorAll('.ditto-swap')[0]?.click());
    },
});
// o Snorlax de gorro: o gol e a comemoração (o time todo de carta de Natal), só a quadra
await tomada('snorlax', { ...QUADRA, url: `?demo=comemoracao&sp=143&natal=1&k=${K.snorlax ?? 0}`, seg: Number(process.env.SEG ?? 10), prep: volta });
// o Desafio de Natal: a folha aberta, a barra subindo de 0 a 1.240 gols (acende os degraus de 500 e de 1.000)
await tomada('desafio', {
    url: '?natal=1&desafio=aberto&gols=0&meus=0',
    seg: Number(process.env.SEG ?? 2.5),
    prep: async ({ page, ate, anda }) => {
        await ate(async () => document.querySelectorAll('button').length > 3 && (await import('/src/store/game-store.ts')).useGame.persist.hasHydrated());
        await page.evaluate(async () => {
            const { useGame } = await import('/src/store/game-store.ts');
            useGame.setState((s) => ({ records: { ...s.records, cups: Math.max(1, s.records.cups ?? 0) } }));
        });
        await ate(() => !!document.querySelector('.dn-strip'));
        await page.evaluate(() => document.querySelector('.dn-strip').click());
        await anda(600);
    },
    cada: async (i, page) => {
        const t = i / 30;
        const total = Math.round(1240 * Math.min(1, Math.max(0, (t - 0.2) / 1.0)) ** 0.8);
        await page.evaluate(async (total) => {
            const { useDesafio } = await import('/src/cloud/desafio.ts');
            useDesafio.setState({ total, meus: Math.round(total / 60) });
        }, total);
    },
});
// o Mercado do Duelo: a escalação entre os jogos do melhor de 3, com a vitrine igual pros dois (quem perdeu tem ₽13)
await tomada('duelo', {
    url: '?natal=1',
    seg: 1 / 30,
    prep: async ({ page, ate, anda }) => {
        await ate(async () => document.querySelectorAll('button').length > 3 && (await import('/src/store/game-store.ts')).useGame.persist.hasHydrated());
        await page.evaluate(async () => {
            const { useGame } = await import('/src/store/game-store.ts');
            const { createInstance } = await import('/src/engine/instance.ts');
            const { Rng } = await import('/src/engine/rng.ts');
            const { newShared, duelShop } = await import('/src/net/duel-state.ts');
            const { useDuel, makePeer } = await import('/src/net/session.ts');
            const rng = new Rng('news4-duelo', 'demo');
            const team = (name, ids, color) => {
                const lineup = ids.map((id) => createInstance(id, rng));
                const bench = [createInstance(16, rng), createInstance(19, rng)];
                return { name, lineup, bench, tactic: 'balanced', color, formation: '1-2-1', captainUid: lineup[4].uid };
            };
            const host = team('Pallet Rival', [143, 68, 149, 142, 6], 0x8e44ad);
            const guest = team('Pallet FC', [95, 26, 7, 1, 25], 0x3a7bd5);
            const peer = (id, name, clubName, clubColor) => makePeer({ id, name, avatar: '', avatarGoogle: false, trainer: '', title: '', clubName, clubTag: '', clubColor });
            const base = newShared('NEWS4', peer('h', 'Gary', host.name, host.color), 'disputa', 1, 'news4-duelo', undefined, 'normal', false, 3);
            const last = { score: [2, 1], shootout: null, winner: 'host' };
            const s0 = { ...base, peers: { host: base.peers.host, guest: peer('g', 'Miguel', guest.name, guest.color) }, teams: { host, guest } };
            const shop = duelShop(s0, 2, last);
            useGame.setState({ screen: 'duel' });
            useDuel.setState({
                status: 'live', room: 'NEWS4', local: true, role: 'guest', online: { host: true, guest: true },
                shared: { ...s0, game: 2, phase: 'preview', series: [last], result: last, shop, choice: { seal: { host: null, guest: null }, opened: { host: false, guest: false }, until: Date.now() + 38000 } },
            });
        });
        await anda(1500);
    },
});
// o Clube do Time Ultimate (um time cheio, como o ?demo=ut-meta)
await tomada('clube', {
    url: '?natal=1',
    seg: 1 / 30,
    prep: async ({ page, ate, anda }) => {
        await ate(async () => document.querySelectorAll('button').length > 3 && (await import('/src/store/game-store.ts')).useGame.persist.hasHydrated());
        await page.evaluate(async () => {
            const { useGame } = await import('/src/store/game-store.ts');
            const { createInstance } = await import('/src/engine/instance.ts');
            const { Rng } = await import('/src/engine/rng.ts');
            const { newUltimate, fillTeam } = await import('/src/store/ultimate/ultimate.ts');
            const rng = new Rng('news4-ut', 'demo');
            const cards = [25, 6, 9, 68, 94, 65, 130, 143, 26, 52].map((id) => createInstance(id, rng));
            const { seasonN } = await import('/src/store/ultimate/season.ts');
            let u = newUltimate('news4-ut', Date.now());
            // na temporada de agora (senão o rollSeason zera o save novo na entrada)
            u = { ...u, season: seasonN(Date.now()), cards, team: fillTeam(u.team, cards) };
            useGame.setState({ ultimate: u });
            useGame.getState().go('ultimate');
        });
        await anda(1500);
        await page.getByRole('button', { name: /^Club/ }).first().click().catch((e) => console.log('clube:', e.message));
        await anda(1200);
    },
});
await browser.close();
