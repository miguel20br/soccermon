// Prepara a mídia da cena (estrelas do nível e cartas de Natal em PNG) com o dev server ligado na porta PORTA.
// Uso: PORTA=8192 node trailer/natal-011/capturar.mjs midia
import { chromium } from '/home/bartolomeu/.npm/_npx/9833c18b2d85bc59/node_modules/playwright/index.mjs';
const P = process.env.PORTA ?? '8192';
const out = new URL('./midia/', import.meta.url).pathname;
const b = await chromium.launch({
    headless: true,
    executablePath:
        '/home/bartolomeu/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell',
});
const p = await b.newPage({ viewport: { width: 1600, height: 400 }, deviceScaleFactor: 1, locale: 'pt-BR' });
await p.goto(`http://localhost:${P}/trailer/natal-011/estrelas.html`);
await p.waitForSelector('#lv50 .res-lv');
await p.evaluate(() => document.fonts.ready);
for (const l of [5, 10, 20, 30, 40, 50]) await p.locator(`#lv${l}`).screenshot({ path: `${out}lv${l}.png`, omitBackground: true });
// cartas Evento de Natal: as 3 opções do draft com &natal=1
const c = await b.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, locale: 'pt-BR' });
await c.goto(`http://localhost:${P}/?demo=draft&fase=opcoes&natal=1`);
await c.waitForTimeout(5000);
await c.addStyleTag({ content: '[class*=coach]{display:none!important}' });
// as 3 opções viram Tauros de Natal (o presente da mãe no trailer): mesmo módulo do jogo pelo servidor do Vite
await c.evaluate(async () => {
    const { useGame } = await import('/src/store/game-store.ts');
    const { createInstance } = await import('/src/engine/instance.ts');
    const { Rng } = await import('/src/engine/rng.ts');
    const run = useGame.getState().run;
    const rng = new Rng('trailer-tauros', 'demo');
    useGame.setState({
        run: {
            ...run,
            options: run.options.map((o, i) => ({ ...createInstance(128, rng), uid: `tauros-${i}`, special: o.special })),
        },
    });
});
await c.waitForTimeout(1500);
// a carta é o maior elemento com o nome do Pokémon e os atributos (VEL) dentro, mais estreito que 400 px
const n = await c.evaluate(() => {
    const els = [...document.querySelectorAll('*')].filter((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 150 && r.width < 320 && r.height > 250 && e.innerText?.includes('VEL');
    });
    const tops = els.filter((e) => !els.some((o) => o !== e && o.contains(e) && o.getBoundingClientRect().height < 420));
    tops.forEach((e, i) => {
        // só a carta: o maior pedaço de dentro sem o botão Escalar nem a etiqueta NOVO
        const inner = [...e.querySelectorAll('*')]
            .filter((d) => d.innerText?.includes('VEL') && !d.innerText.includes('Escalar') && !d.innerText.includes('NOVO'))
            .sort((a, b) => b.getBoundingClientRect().height - a.getBoundingClientRect().height)[0];
        (inner ?? e).setAttribute('data-carta', String(i));
    });
    return tops.length;
});
console.log('cartas', n);
for (let i = 0; i < Math.min(n, 3); i++) await c.locator(`[data-carta="${i}"]`).screenshot({ path: `${out}tauros${i}.png`, omitBackground: true });
await b.close();
