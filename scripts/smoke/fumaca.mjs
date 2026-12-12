#!/usr/bin/env node
// Fumaça headless (CI em toda branch, docs/planos/esteira.md). Contra um build servido (vite preview do dist):
//   node scripts/smoke/fumaca.mjs copa    <base> <pasta> <LxA>             copa curta: draft, 1ª partida, resultado
//   node scripts/smoke/fumaca.mjs paginas <base> <pasta> <LxA> <url>...    print de cada página (url|seletor;seletor
//                                                                          clica antes do print)
//   node scripts/smoke/fumaca.mjs abas    <base> <pasta> <LxA>             duas abas: a velha só lê, "Usar aqui" troca
//   node scripts/smoke/fumaca.mjs offline <base> <pasta> <LxA>             sem rede antes do pedaço do UT e da partida
// Falha (código 1) com erro de página/console, HTTP >= 400, texto quebrado (undefined, NaN, chave de i18n) ou rolagem
// lateral. Resultado em <pasta>/res-<copa|paginas>-<LxA>.json. Playwright: o pacote `playwright` se estiver instalado
// (CI), senão o do cache do npx (env PLAYWRIGHT muda o caminho). PW_CHANNEL=chrome usa o Chrome do sistema (CI).
import fs from 'node:fs';

const NPX_PLAYWRIGHT = '/home/bartolomeu/.npm/_npx/9833c18b2d85bc59/node_modules/playwright/index.mjs';
const pw = await import(process.env.PLAYWRIGHT ?? 'playwright').catch(() => import(NPX_PLAYWRIGHT));
const [cmd, base, dir, size, ...urls] = process.argv.slice(2);
if (!['copa', 'paginas', 'abas', 'offline'].includes(cmd) || !size) {
    console.error('uso: fumaca.mjs copa|paginas|abas|offline <base> <pasta> <LxA> [url...]');
    process.exit(2);
}
const [W, H] = size.split('x').map(Number);
fs.mkdirSync(dir, { recursive: true });
const T0 = Date.now();
const log = (...a) => console.log(`[${cmd} ${size} ${((Date.now() - T0) / 1000).toFixed(0)}s]`, ...a);
const oks = [];
const fails = [];
const errors = new Set();

const browser = await pw.chromium.launch({
    headless: true,
    channel: process.env.PW_CHANNEL || undefined,
    // PW_EXEC: o binário do navegador (no PC, quando a versão do Playwright não bate com a do cache)
    executablePath: process.env.PW_EXEC || undefined,
});
const mobile = W < 1000;
// `ctx`: outra aba no mesmo navegador (o mesmo IndexedDB e o mesmo BroadcastChannel)
const newPage = async (ctx = null) => {
    if (!ctx) {
        ctx = await browser.newContext({
            viewport: { width: W, height: H },
            locale: 'pt-BR',
            hasTouch: mobile,
            isMobile: mobile,
        });
        // balões do tutorial (Coach.tsx) cobrem a tela: a fumaça testa o jogo, então pula todos que aparecerem
        await ctx.addInitScript(() => {
            setInterval(() => document.querySelector('.coach-skip')?.click(), 300);
        });
    }
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.add(`pageerror: ${e.message}`));
    p.on('console', (m) => {
        // 404 do /_vercel (analytics) não existe fora da Vercel
        if (m.type() === 'error' && !/_vercel/.test(`${m.text()} ${m.location()?.url}`))
            errors.add(`console.error: ${m.text().slice(0, 300)}`);
    });
    p.on('response', (r) => {
        if (r.status() >= 400 && !r.url().includes('/_vercel/')) errors.add(`HTTP ${r.status()} ${r.url()}`);
    });
    return p;
};
const shot = async (p, name, fullPage = false) => {
    await p
        .screenshot({ path: `${dir}/${size}-${name}.png`, fullPage })
        .catch((e) => log('print falhou', name, e.message));
    const bad = await p
        .evaluate(() => {
            const t = document.body.innerText;
            const out = [];
            const key =
                /\b(?:common|home|team|match|result|reward|profile|settings|duel|stats|help|account|title|battle|shop)\.[a-z][\w.]+/g;
            for (const re of [/\bundefined\b/g, /\bNaN\b/g, /\{\w+\}/g, key]) {
                out.push(...(t.match(re) ?? []).slice(0, 3));
            }
            return out;
        })
        .catch(() => []);
    if (bad.length) fails.push(`texto suspeito em "${name}": ${[...new Set(bad)].join(' | ')}`);
    const ov = await p.evaluate(() => document.documentElement.scrollWidth - window.innerWidth).catch(() => 0);
    if (ov > 0) fails.push(`rolagem lateral em "${name}": +${ov}px`);
};
const vis = (p, sel) =>
    p
        .locator(sel)
        .first()
        .isVisible()
        .catch(() => false);
// o acento das maiúsculas (o É de MÉDIA) cabe no recorte? Mede no DOM: a linha de base do texto menos o topo do É
// (canvas com a fonte do elemento) contra o topo de cada ancestral que corta (overflow). A Galmuri põe o acento 2/12 em
// acima do ascent, e o ellipsis com line-height 1.15 cortava ele inteiro no cartaz do rival (MEDIA, 18/11).
const acentoCortado = (p, sel) =>
    p.locator(sel).evaluateAll(async (els) => {
        await document.fonts.ready;
        const out = [];
        for (const el of els) {
            const cs = getComputedStyle(el);
            const probe = document.createElement('span');
            probe.style.cssText = 'display:inline-block;width:0;height:0;vertical-align:baseline';
            el.prepend(probe);
            const baseline = probe.getBoundingClientRect().bottom;
            probe.remove();
            const g = document.createElement('canvas').getContext('2d');
            g.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
            const top = baseline - g.measureText('É').actualBoundingBoxAscent;
            for (let a = el; a && a !== document.body; a = a.parentElement) {
                const ac = getComputedStyle(a);
                if (ac.overflowY === 'visible' && ac.overflowX === 'visible') continue;
                const clip = a.getBoundingClientRect().top + Number.parseFloat(ac.borderTopWidth);
                if (top < clip - 0.01)
                    out.push(`"${el.textContent}" (${cs.fontSize}): o É passa ${(clip - top).toFixed(1)}px do recorte`);
            }
            // e não encosta no texto de cima: com o irmão por cima (o cartaz em coluna no deitado, o número no VS) o acento
            // colado no pé das letras vira um ponto embaixo do "s" (09/12); pede meio px de folga até o fundo da tinta do irmão (menos
            // que isso cai na mesma linha de pixels)
            const r = el.getBoundingClientRect();
            for (let s = el.previousElementSibling; s; s = s.previousElementSibling) {
                const sr = s.getBoundingClientRect();
                if (!(sr.left < r.right && r.left < sr.right && sr.top < r.top)) continue;
                const sc = getComputedStyle(s);
                const sp = probe.cloneNode();
                s.prepend(sp);
                const sBase = sp.getBoundingClientRect().bottom;
                sp.remove();
                g.font = `${sc.fontStyle} ${sc.fontWeight} ${sc.fontSize} ${sc.fontFamily}`;
                const ink = sBase + g.measureText(s.textContent).actualBoundingBoxDescent;
                if (top < ink + 0.5)
                    out.push(`"${el.textContent}": o É fica a ${(top - ink).toFixed(1)}px do pé de "${s.textContent}"`);
            }
        }
        return out;
    });
const step = async (p, name, fn) => {
    try {
        await fn();
        oks.push(name);
    } catch (e) {
        fails.push(`${name}: ${String(e).split('\n')[0]}`);
        await shot(p, `FALHA-${name.replace(/\W+/g, '_')}`);
        throw e;
    }
};

async function copa() {
    const p = await newPage();
    const btn = (re) => p.locator('button:visible', { hasText: re }).first();
    // ?vel=16: modo fumaça (só em dev, prévia e CI) acelera a quadra
    await step(p, 'home', async () => {
        await p.goto(`${base}/?vel=16`, { waitUntil: 'load' });
        await p
            .getByRole('button', { name: /Nova copa|Jogar Copa/ })
            .first()
            .waitFor({ timeout: 30000 });
        // a Home de todo mundo é o Estádio dos ambientes; save vazio = 1ª visita: o logo no lugar do placar
        await p.locator('.amb-panel.amb-estadio.on .es-logo').waitFor({ timeout: 10000 });
        await p.waitForTimeout(600);
        await shot(p, '01-home', true);
    });
    // celular: arrastar entre as abas da Home desliza com o dedo (o --pos acompanha, fracionário) e solta na vizinha,
    // sem o corte de TV (que é só do toque na aba e da troca de tela); vale pro toque (CDP) e pro ponteiro (mouse)
    if (mobile)
        await step(p, 'arrastar entre as abas', async () => {
            await p.evaluate(() => {
                window.__cuts = 0;
                new MutationObserver((ms) => {
                    for (const m of ms)
                        for (const n of m.addedNodes) if (n.classList?.contains('tv-cut')) window.__cuts++;
                }).observe(document.body, { childList: true });
            });
            const cdp = await p.context().newCDPSession(p);
            const pos = () =>
                p.evaluate(() => {
                    const r = document.querySelector('.amb');
                    return { pos: Number(r.style.getPropertyValue('--pos')), drag: r.classList.contains('amb-drag') };
                });
            const on = () => p.evaluate(() => document.querySelector('.amb-tab.on')?.id);
            const y = Math.round(H * 0.45);
            const drag = async (kind, from, to) => {
                const xs = Array.from({ length: 9 }, (_, k) => Math.round(from + ((to - from) * k) / 8));
                if (kind === 'toque') {
                    const tp = (type, x) =>
                        cdp.send('Input.dispatchTouchEvent', {
                            type,
                            touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
                        });
                    await tp('touchStart', xs[0]);
                    for (const x of xs.slice(1, 5)) await tp('touchMove', x);
                    const mid = await pos();
                    for (const x of xs.slice(5)) await tp('touchMove', x);
                    await tp('touchEnd');
                    return mid;
                }
                await p.mouse.move(xs[0], y);
                await p.mouse.down();
                for (const x of xs.slice(1, 5)) await p.mouse.move(x, y);
                const mid = await pos();
                for (const x of xs.slice(5)) await p.mouse.move(x, y);
                await p.mouse.up();
                return mid;
            };
            // save vazio: só o Estádio aceso (as outras abas acendem com o progresso, coach.ts `ambLit`), então o
            // arrasto estica (elástico) e volta pro Estádio; aba apagada não entra no arrasto
            for (const [kind, from, to, want] of [
                ['toque', W * 0.8, W * 0.15, 'amb-tab-estadio'],
                ['ponteiro', W * 0.15, W * 0.8, 'amb-tab-estadio'],
            ]) {
                const mid = await drag(kind, from, to);
                if (!mid.drag || mid.pos % 1 === 0)
                    throw new Error(`${kind}: no meio do arrasto a aba não acompanha o dedo (${JSON.stringify(mid)})`);
                await p.waitForTimeout(500);
                const tab = await on();
                if (tab !== want) throw new Error(`${kind}: o arrasto parou em ${tab}, esperado ${want}`);
            }
            const cuts = await p.evaluate(() => window.__cuts);
            if (cuts) throw new Error(`o arrasto disparou ${cuts} corte(s) de TV`);
        });
    await step(p, 'nova copa (a 1ª pula a formação)', async () => {
        await p
            .getByRole('button', { name: /Nova copa|Jogar Copa/ })
            .first()
            .click();
        // save novo: a 1ª Copa Relâmpago começa no capitão, no Losango (jornadas da 0.10.1); a formação é da escalação
        await p.locator('.fut-action:visible').first().waitFor({ timeout: 15000 });
        if (await vis(p, '.fc-choose')) throw new Error('a 1ª copa mostrou a tela de formação');
        await shot(p, '02-capitao');
    });
    await step(p, 'draft', async () => {
        for (let round = 0; round < 30; round++) {
            await p.waitForTimeout(500);
            if ((await vis(p, '.btn.primary.wide')) && !(await vis(p, '.draft-stage'))) break;
            for (let k = 0; k < 8 && (await vis(p, '.cpack-btn')); k++) {
                await p.locator('.cpack-btn').first().click();
                await p.waitForTimeout(400);
            }
            if (round === 1) await shot(p, '03-draft');
            await p
                .locator('.fut-action:visible')
                .first()
                .click({ timeout: 5000 })
                .catch(() => {});
            await p.waitForTimeout(300);
            if (await p.locator('.slot.target').count())
                await p
                    .locator('.slot.target')
                    .first()
                    .click()
                    .catch(() => {});
        }
        await p.locator('.btn.primary.wide').waitFor({ timeout: 15000 });
        await shot(p, '04-escalacao', true);
    });
    await step(p, 'acento da média no cartaz do rival', async () => {
        const cut = await acentoCortado(p, '.vt-rival small');
        if (cut.length) throw new Error(cut.join('; '));
    });
    await step(p, 'abandonar em sheet', async () => {
        // a confirmação ficava atrás da barra do Jogar (0.9.22): agora é sheet e tem que estar por cima de tudo
        await p.locator('.vt-rival').click();
        await p.locator('.vt-board-sheet .btn.ghost.danger').click();
        const danger = p.locator('.k-confirm .btn.danger');
        await danger.waitFor({ timeout: 5000 });
        await p.waitForTimeout(400);
        const onTop = await danger.evaluate((el) => {
            const r = el.getBoundingClientRect();
            return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
        });
        if (!onTop) throw new Error('o botão de abandonar está coberto');
        await shot(p, '04b-abandonar');
        await p.locator('.k-confirm .btn.ghost').click();
        await p.locator('.k-confirm').waitFor({ state: 'detached', timeout: 5000 });
    });
    await step(p, '1ª partida', async () => {
        await p.locator('.btn.primary.wide').click();
        await p.locator('button.vs-start:not([disabled])').waitFor({ timeout: 40000 });
        await shot(p, '05-versus');
        const cut = await acentoCortado(p, '.vsp-avg small');
        if (cut.length) throw new Error(`VS: ${cut.join('; ')}`);
        await p.locator('button.vs-start:not([disabled])').click();
        await p.locator('.phaser-container canvas').waitFor({ timeout: 30000 });
        await p
            .locator('.vs-overlay')
            .first()
            .waitFor({ state: 'detached', timeout: 15000 })
            .catch(() => {});
        await p.waitForTimeout(3000);
        await shot(p, '06-partida');
        // celular: o golpe máximo tem que estar à vista sem rolar (antes ficava na aba Tática, abaixo da quadra)
        if (mobile) {
            const inView = await p
                .locator('.bc-maxthumb')
                .evaluate((el) => el.getBoundingClientRect().bottom <= window.innerHeight)
                .catch(() => false);
            if (!inView) throw new Error('o golpe máximo não está à vista no celular');
        }
        await p.locator('.bc-skip:not([disabled])').click({ timeout: 15000 });
        for (let i = 0; i < 240 && !(await btn(/^Ver resultado/).isVisible()); i++) {
            if (await vis(p, '.ht-panel'))
                await p
                    .getByRole('button', { name: /2º tempo/ })
                    .click()
                    .catch(() => {});
            await p.waitForTimeout(500);
        }
        await shot(p, '07-fim');
    });
    await step(p, 'resultado', async () => {
        await btn(/^Ver resultado/).click({ timeout: 10000 });
        await p.waitForTimeout(1500);
        await shot(p, '08-resultado', true);
        const reward = btn(/Escolher recompensa/);
        if (await reward.isVisible().catch(() => false)) {
            await reward.click();
            await p.waitForTimeout(1500);
            await shot(p, '09-recompensa');
            // ganhou: a Relâmpago não tem Mercado desde 11/11/2026; pular a recompensa vai direto pra escalação
            await btn(/^Pular/).click({ timeout: 10000 });
            await p.locator('.btn.primary.wide').waitFor({ timeout: 15000 });
            await shot(p, '11-escalacao-2', true);
        }
    });
}

async function paginas() {
    for (const [i, u] of urls.entries()) {
        const [path, clicks] = u.split('|');
        const p = await newPage();
        await step(p, `página ${path}`, async () => {
            await p.goto(base + path, { waitUntil: 'load' });
            await p.waitForTimeout(3000);
            for (const sel of clicks ? clicks.split(';') : []) {
                await p.locator(sel).first().click({ timeout: 8000 });
                await p.waitForTimeout(1200);
            }
            await p.waitForTimeout(800);
            await shot(p, `p${i}-${path.replace(/\W+/g, '_').slice(0, 40)}`, true);
        }).catch(() => {});
        await p.context().close();
    }
}

const home = (p) =>
    p
        .getByRole('button', { name: /Nova copa|Jogar Copa/ })
        .first()
        .waitFor({ timeout: 30000 });

/** Duas abas com o jogo: a que abriu antes para de gravar e avisa; "Usar aqui" passa a gravação pra ela. */
async function abas() {
    const a = await newPage();
    await step(a, 'aba 1 abre', async () => {
        await a.goto(`${base}/`, { waitUntil: 'load' });
        await home(a);
    });
    const b = await newPage(a.context());
    await step(b, 'aba 2 abre: a 1 só lê', async () => {
        await b.goto(`${base}/`, { waitUntil: 'load' });
        await home(b);
        await a.locator('.app-notice').waitFor({ timeout: 8000 });
        if (await vis(b, '.app-notice')) throw new Error('a aba nova também ficou só leitura');
        await a.waitForTimeout(900);
        await shot(a, 'abas-1-outra-aba');
    });
    await step(a, 'Usar aqui: a 1 volta a gravar e a 2 só lê', async () => {
        await a.locator('.app-notice button').click();
        await a.waitForLoadState('load');
        await home(a);
        await b.locator('.app-notice').waitFor({ timeout: 8000 });
        if (await vis(a, '.app-notice')) throw new Error('a aba que tocou em Usar aqui continua só leitura');
        await b.waitForTimeout(900);
        await shot(b, 'abas-2-outra-aba');
    });
}

/** A rede cai antes do pedaço da tela baixar: aviso de sem conexão com "Tentar de novo", nunca a tela de erro. */
async function offline() {
    const cut = (ctx, re) => ctx.route(re, (r) => r.abort('internetdisconnected'));
    // `aviso`: o seletor do aviso esperado (o da escalação é a linha de erro embaixo do Jogar)
    const noCrash = async (p, aviso = '.app-notice') => {
        await p.locator(aviso).first().waitFor({ timeout: 10000 });
        if (await vis(p, '.crash-panel')) throw new Error('tela de erro genérica');
    };
    const p = await newPage();
    const ctx = p.context();
    await step(p, 'sem rede: entrada do Time Ultimate', async () => {
        await cut(ctx, /\/bundle\/Ultimate-/);
        await p.goto(`${base}/?lab=ultimate`, { waitUntil: 'load' });
        await p.waitForTimeout(3000);
        await p.locator('.mm-s-ultimate').first().click({ timeout: 15000 });
        await p.waitForTimeout(900);
        await ctx.setOffline(true);
        await p.locator('.mm-play:not(.off)').first().click({ timeout: 15000 });
        await noCrash(p);
        await p.waitForTimeout(900);
        await shot(p, 'offline-ut');
    });
    await step(p, 'Tentar de novo: sem rede fica no aviso; com rede recarrega', async () => {
        await p.locator('.app-notice button').click();
        await p.waitForTimeout(1500);
        await noCrash(p);
        await ctx.unroute(/\/bundle\/Ultimate-/);
        await ctx.setOffline(false);
        await p.locator('.app-notice button').click();
        await p.waitForLoadState('load');
        await p.waitForTimeout(3000);
        if (await vis(p, '.app-notice')) throw new Error('o aviso continuou depois da rede voltar');
    });
    // uma partida em andamento no save; o jogo abre de novo e a rede cai antes do pedaço da partida
    const q = await newPage();
    await step(q, 'sem rede: Voltar pra partida', async () => {
        await q.goto(`${base}/?demo=fim&res=vitoria`, { waitUntil: 'load' });
        await q.locator('.btn.primary.wide').first().click({ timeout: 60000 });
        await q.waitForTimeout(2500);
        const ctx2 = q.context();
        await q.close();
        await cut(ctx2, /PhaserCanvas|phaser/i);
        const r = await newPage(ctx2);
        await r.goto(`${base}/`, { waitUntil: 'load' });
        const back = r.getByRole('button', { name: /Voltar pra partida|Continuar/ }).first();
        await back.waitFor({ timeout: 30000 });
        await r.context().setOffline(true);
        await back.click();
        // a copa em andamento abre direto na escalação (resumeCupDue): sem rede, a simulação falha ali com o aviso dela
        await noCrash(r, '.app-notice, .error-text');
        await r.waitForTimeout(900);
        await shot(r, 'offline-partida');
    });
}

let code = 0;
await { copa, paginas, abas, offline }[cmd]().catch(() => {});
// sem rede os pedidos falham por querer (o teste corta a rede): os erros de console não contam
if (errors.size && cmd !== 'offline') fails.push(...errors);
if (fails.length) code = 1;
fs.writeFileSync(`${dir}/res-${cmd}-${size}.json`, JSON.stringify({ size, oks, fails }, null, 2));
log('OK:', oks.join(' | '));
log(fails.length ? `FALHAS:\n- ${fails.join('\n- ')}` : 'sem falhas');
await browser.close();
process.exit(code);
