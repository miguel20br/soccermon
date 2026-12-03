#!/usr/bin/env node
// Conferência do "nada teleporta" (docs/planos/nada-teleporta.md), como o `pnpm teleporte` do Tutti. Headless: abre
// as telas, toca em cada aba, seletor e botão de abrir, e acusa o que APARECE, SOME ou PULA sem animação.
//   node scripts/teleporte.mjs <base> [LxA]        (npm run teleporte -- http://localhost:8080)
//   CHROMIUM=<caminho do chrome-headless-shell> quando o Playwright do projeto pede um navegador que não está instalado
// Heurística (pode dar falso positivo): conta como animado o que tem animação/transição rodando nele ou num pai, ou
// uma View Transition ou o corte de TV na tela. Sai com 1 se achou algo; a lista vai pro console. Ainda não roda no CI.
const NPX_PLAYWRIGHT = '/home/bartolomeu/.npm/_npx/9833c18b2d85bc59/node_modules/playwright/index.mjs';
const pw = await import(process.env.PLAYWRIGHT ?? 'playwright').catch(() => import(NPX_PLAYWRIGHT));
const [base = 'http://localhost:8080', size = '390x844'] = process.argv.slice(2);
const [W, H] = size.split('x').map(Number);

// telas (url) e o que tocar nelas (seletores; cada elemento achado é tocado uma vez, Esc depois)
const PAGES = [
    // a Home (ambientes): as 5 abas da barra
    ['/?motion=1', ['.amb-tab', '.news-fab']],
    // o Perfil (cartão): o personagem, o nome e o Editar cartão (Sheet); o nível abre as Metas
    ['/?demo=colecao&motion=1', ['.pf-hero', '.pf-name', '.pf-editcard-open', '.pf-level']],
    // a Sala em tela cheia: o ? e a lista, as setas de parede
    ['/?demo=sala&motion=1', ['.tr-ic', '.room-wall:not(:disabled)']],
    ['/?demo=album&motion=1', ['[role=tab]']],
    ['/?demo=amigos&motion=1', ['.fr-open', '.fr-more']],
    // Copa do Dia e Liga no palco: o "?" e as linhas que abrem Sheet (ranking, seu time)
    ['/?demo=dia&motion=1', ['.k-info', '.k-sheetrow']],
    ['/?demo=liga&motion=1', ['.k-info', '.k-sheetrow']],
    // Mercado em palco: comprar, as setas das prateleiras, as vagas de Patrocínio e o "?" do que a vitória rendeu. Os
    // Patrocínios antes da vitrine: o pacote da vitrine abre o momento por cima e o resto da tela fica inerte
    [
        '/?demo=mercado&motion=1',
        [
            '.shop-sponsor-rail .shop-buy',
            '.shop-rack .shop-buy',
            '.shop-rail-arrow.on',
            '.shop-sponsor-row',
            '.shop-head .k-info',
        ],
    ],
    // Escalação: o cartaz do rival (abre a chave); tática e formação ficam abertas na tela
    ['/?demo=vestiario&motion=1', ['.vt-obj']],
    // Rota em cena: o Treino (Pokémon e colchonete), o Evento (opções do diálogo) e o Grupo (o "?")
    ['/?demo=treino&motion=1', ['.tr-mon:not(.still)', '.tr-bed']],
    ['/?demo=evento&motion=1', ['.ev-opt']],
    ['/?demo=grupo&motion=1', ['.k-info']],
    // draft: o carrossel de formações e o "?" dela; o 1 de 3 (o time na sheet)
    ['/?demo=draft&motion=1', ['.fc-arrow', '.fc .k-info']],
    // as peças de cara de jogo (seletor ‹ ›, bloco de escolha, Info "?", linha que abre Sheet)
    ['/?lab=kit&motion=1', ['.k-step-btn', '.k-option', '.k-info', '.k-sheetrow']],
    // a partida (vestiário: o intervalo chega 2 s depois do Jogar): as 4 sheets da barra, o placar do intervalo
    // entrando e saindo no "Começar o 2º tempo"
    ['/?demo=vestiario&motion=1', ['.btn.primary.wide', '.bc-hudbtn', '.ht-panel .btn.primary']],
    // Time Ultimate (só no dev: a entrada monta um time pelo store): as abas, os segmentos e, no Clube, as vagas e o
    // Capitão (Sheet); o Início por último (a quadra e o JOGAR)
    [
        '/?lab=ultimate&motion=1',
        [
            '.ut-tab',
            '.bc-seg button',
            '#ut-tab-goals',
            '.ut-grp-head',
            '#ut-tab-club',
            '.slot',
            '.ut-captain-box .k-sheetrow',
            '#ut-tab-home',
        ],
        'ut',
    ],
];

/** Preparos que a URL não faz: entra no Time Ultimate com 7 cartas (dev server: importa o store pelo /src). */
const SETUP = {
    ut: async () => {
        const src = (p) =>
            performance
                .getEntriesByType('resource')
                .map((e) => e.name)
                .find((n) => n.includes(`${p}?`) || n.endsWith(p)) ?? p;
        const g = await import(src('/src/store/game-store.ts'));
        g.useGame.setState({ ultimate: { ...g.useGame.getState().ultimate, fichas: 99999 } });
        for (const id of [25, 6, 131, 143, 94, 9, 65]) g.useGame.getState().ultimateBuyCard(id);
        g.useGame.getState().go('ultimate');
    },
};

/** Roda dentro da página: vigia o que aparece, some e pula. */
function watch() {
    const events = [];
    const name = (el) =>
        `${el.tagName.toLowerCase()}${el.id ? `#${el.id}` : ''}${[...el.classList]
            .slice(0, 3)
            .map((c) => `.${c}`)
            .join('')}`;
    // View Transition ou o corte de TV (src/ui/tv.ts) na tela: a troca acontece por baixo da faixa, não teleporta
    const vt = () =>
        !!document.querySelector('.tv-cut') ||
        document.getAnimations().some((a) => String(a.effect?.pseudoElement ?? '').startsWith('::view-transition'));
    const moving = (el) => {
        // a caixa nova cujo conteúdo entra animado (ex.: .ht-wrap com o .ht-panel) também não teleporta
        const finite = (a) =>
            a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Number.POSITIVE_INFINITY;
        if (el.getAnimations({ subtree: true }).some(finite)) return true;
        for (let e = el; e; e = e.parentElement)
            if (e.getAnimations().some((a) => a.playState === 'running')) return true;
        return vt();
    };
    const big = (r) => r.width > 24 && r.height > 16;
    new MutationObserver((list) => {
        for (const m of list) {
            for (const n of m.addedNodes) {
                if (!(n instanceof HTMLElement) || n.classList.contains('is-leaving')) continue;
                requestAnimationFrame(() => {
                    if (n.isConnected && big(n.getBoundingClientRect()) && !moving(n))
                        events.push({ kind: 'aparece', el: name(n) });
                });
            }
            for (const n of m.removedNodes) {
                if (!(n instanceof HTMLElement) || n.classList.contains('is-leaving')) continue;
                const ghost = [...m.addedNodes, ...m.target.children].some((c) => c.classList?.contains('is-leaving'));
                // a aba nova entra com fade no lugar da velha (decidido): troca de conteúdo de aba não conta
                const tab = m.target.closest?.('[role=tabpanel]');
                if (!ghost && !tab && n.matches('.modal-backdrop, [role=dialog], section, li, .panel') && !vt())
                    events.push({ kind: 'some', el: name(n) });
            }
        }
    }).observe(document.body, { childList: true, subtree: true });
    // pulo: o mesmo elemento muda de lugar de um quadro pro outro sem nada animando (nem ele, nem algo da página que
    // mexe no layout, como uma linha abrindo a altura; laço infinito de enfeite não conta)
    const pos = new WeakMap();
    const layoutMoving = () =>
        document
            .getAnimations()
            .some(
                (a) =>
                    a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Number.POSITIVE_INFINITY,
            );
    const tick = () => {
        const busy = layoutMoving();
        for (const el of document.querySelectorAll('button, .panel, li, h1, h2, .slot, .tr-obj')) {
            const r = el.getBoundingClientRect();
            // posição na tela e na página: pulo é mudar nas duas (a rolagem mexe só numa; o fixo/sticky, só na outra)
            const p = [r.left, r.top, scrollX, scrollY];
            const old = pos.get(el);
            const d = (dx, dy) => Math.hypot(dx, dy) > 6;
            const jumped =
                old &&
                d(p[0] - old[0], p[1] - old[1]) &&
                d(p[0] + p[2] - old[0] - old[2], p[1] + p[3] - old[1] - old[3]);
            if (jumped && !busy && big(r) && !moving(el)) events.push({ kind: 'pula', el: name(el) });
            pos.set(el, p);
        }
        requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
    window.__teleporte = events;
}

// CHROMIUM=<caminho>: o navegador instalado quando o Playwright do projeto pede outra versão (01/12: pedia o 1247 e
// só o 1248 estava na máquina)
const browser = await pw.chromium.launch({ headless: true, executablePath: process.env.CHROMIUM || undefined });
const found = [];
for (const [url, sels, setup] of PAGES) {
    const page = await browser.newPage({ viewport: { width: W, height: H }, locale: 'pt-BR' });
    await page.addInitScript(() => localStorage.setItem('soccermon-onboarded', '1'));
    await page.goto(base + url, { waitUntil: 'networkidle' });
    await page.waitForTimeout(800);
    if (setup) {
        await page.evaluate(SETUP[setup]);
        await page.waitForTimeout(1200);
    }
    await page.evaluate(watch);
    for (const sel of sels) {
        const n = await page.locator(sel).count();
        for (let i = 0; i < n; i++) {
            const el = page.locator(sel).nth(i);
            if (!(await el.isVisible().catch(() => false))) continue;
            // com um momento aberto por cima (o pacote do Mercado) ninguém toca no que está atrás; o Playwright,
            // tentando, rolava a prateleira de um lado pro outro e isso aparecia como "pula" (QA da 0.10.1)
            const behind = (e) =>
                !!e.closest('[inert]') ||
                [...document.querySelectorAll('[aria-modal="true"]')].some((m) => !m.contains(e));
            if (await el.evaluate(behind).catch(() => true)) continue;
            const label = `${url} ${sel}[${i}]`;
            await page.evaluate(() => {
                window.__teleporte.length = 0;
            });
            await el.click({ timeout: 2000 }).catch(() => {});
            await page.waitForTimeout(450);
            await page.keyboard.press('Escape');
            await page.waitForTimeout(350);
            const ev = await page.evaluate(() => window.__teleporte.splice(0));
            const uniq = [...new Set(ev.map((e) => `${e.kind} ${e.el}`))];
            for (const u of uniq) found.push(`${label}: ${u}`);
        }
    }
    await page.close();
}
await browser.close();
if (found.length) {
    console.log(`${found.length} teleporte(s):\n${found.join('\n')}`);
    process.exit(1);
}
console.log('ok: nada teleporta');
