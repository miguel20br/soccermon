// Teaser 06/12: a carta de Natal do Pikachu de gorro, a do jogo (PokeCard2 da galeria ?cards=1#natal da 0.10.1), em
// PNG transparente, em PT e EN (a língua do jogo vem do navigator.language), duas vezes cada: como sai do pacote e com
// os olhinhos de ponto do Ditto (o dittoEyes do DittoMask.tsx da 0.10.1 no 1º quadro do natal/25.gif, como o jogo faz
// no disfarce; o Pikachu não está no DITTO_FACES do jogo, as caixas dos olhos foram medidas aqui no mesmo quadro).
// A arte fica no 1º quadro do GIF e as animações da carta paradas no instante 0.
//   URL=http://localhost:<porta> node trailer/curtas/teaser-0612/carta.mjs   (servidor de dev do checkout v0101)
//   → midia/carta-<pt|en>.png, carta-<pt|en>-ditto.png e carta.js (a medida da carta e da arte, em px de CSS)
import { mkdirSync, writeFileSync } from 'node:fs';

const NPX_PLAYWRIGHT = '/home/bartolomeu/.npm/_npx/9833c18b2d85bc59/node_modules/playwright/index.mjs';
const { chromium } = await import(process.env.PLAYWRIGHT ?? NPX_PLAYWRIGHT).catch(() => import('playwright'));
// o Playwright do npx pede o headless_shell-1247; na máquina só tem o 1248
const CHROME = process.env.CHROME ?? '/home/bartolomeu/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell';
const URL_ = process.env.URL ?? 'http://localhost:8131';
const OUT = new URL('./midia/', import.meta.url).pathname;
// os olhos no natal/25.gif (x0, y0, x1, y1), medidos no 1º quadro: o da esquerda encosta no contorno e desce uma linha
const OLHOS = [[8, 14, 10, 17], [17, 13, 20, 16]];
mkdirSync(OUT, { recursive: true });

const browser = await chromium.launch({ headless: true, executablePath: CHROME });
let info = null;
for (const [lingua, locale] of [['pt', 'pt-BR'], ['en', 'en-US']]) {
    const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, deviceScaleFactor: 6, locale });
    await page.goto(`${URL_}/?cards=1#natal`);
    const carta = page.locator('#natal .cg-row').first().locator('figure').nth(1).locator('.pc2').first();
    await carta.waitFor();
    await page.evaluate(() => document.fonts.ready);
    await carta.scrollIntoViewIfNeeded();
    await page.waitForTimeout(800);
    info = await carta.evaluate(async (el) => {
        // a arte no 1º quadro (as caixas valem pra ele), as animações paradas no 0 e o fundo de trás transparente
        const img = el.querySelector('img.m-art');
        const src = img.getAttribute('src');
        const i = new Image();
        i.src = src;
        await i.decode();
        const c = document.createElement('canvas');
        c.width = i.naturalWidth;
        c.height = i.naturalHeight;
        c.getContext('2d').drawImage(i, 0, 0);
        img.src = c.toDataURL();
        await img.decode();
        for (const a of document.getAnimations()) {
            a.pause();
            a.currentTime = 0;
        }
        for (let p = el.parentElement; p; p = p.parentElement) p.style.setProperty('background', 'transparent', 'important');
        const r = el.getBoundingClientRect();
        const a = img.getBoundingClientRect();
        const fit = getComputedStyle(img);
        return { src, nome: el.querySelector('.pc2-name, [class*="name"]')?.textContent, w: r.width, h: r.height, art: { x: a.left - r.left, y: a.top - r.top, w: a.width, h: a.height }, nat: { w: i.naturalWidth, h: i.naturalHeight }, fit: fit.objectFit, pos: fit.objectPosition };
    });
    console.log(lingua, info);
    await page.waitForTimeout(200);
    await carta.screenshot({ path: `${OUT}carta-${lingua}.png`, omitBackground: true, animations: 'disabled' });
    await carta.evaluate(async (el, olhos) => {
        const { dittoEyes } = await import('/src/ui/components/DittoMask.tsx');
        const img = el.querySelector('img.m-art');
        const i = new Image();
        i.src = img.src;
        await i.decode();
        const c = document.createElement('canvas');
        c.width = i.naturalWidth;
        c.height = i.naturalHeight;
        const ctx = c.getContext('2d');
        ctx.drawImage(i, 0, 0);
        const d = ctx.getImageData(0, 0, c.width, c.height);
        for (const { pixels, dot } of dittoEyes(d.data, c.width, c.height, olhos)) {
            for (const p of pixels) d.data.set([...p.fill.match(/\d+/g).map(Number), 255], (p.y * c.width + p.x) * 4);
            for (let y = dot.y; y < dot.y + dot.s; y++) for (let x = dot.x; x < dot.x + dot.s; x++) d.data.set([16, 16, 24, 255], (y * c.width + x) * 4);
        }
        ctx.putImageData(d, 0, 0);
        img.src = c.toDataURL();
        await img.decode();
    }, OLHOS);
    await page.waitForTimeout(200);
    await carta.screenshot({ path: `${OUT}carta-${lingua}-ditto.png`, omitBackground: true, animations: 'disabled' });
    await page.close();
}
await browser.close();
writeFileSync(`${OUT}carta.js`, `window.CARTA = ${JSON.stringify(info)};\n`);
console.log('ok', OUT);
