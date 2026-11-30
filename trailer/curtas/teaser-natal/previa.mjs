// Teaser de Natal: a folha de quadros sem render (Chromium headless, a linha do tempo pausada em cada instante, o tempo
// escrito embaixo de cada quadro, com espaço entre eles).
//   scripts/pesado.sh node trailer/curtas/teaser-natal/previa.mjs <arquivo.png> [t1 t2 ...]
import { createRequire } from 'node:module';

const sharp = createRequire(import.meta.url)('sharp');
const NPX_PLAYWRIGHT = '/home/bartolomeu/.npm/_npx/9833c18b2d85bc59/node_modules/playwright/index.mjs';
const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright').catch(() => import(NPX_PLAYWRIGHT));
const [SAIDA = 'folha.png', ...ts] = process.argv.slice(2);
const HTML = new URL('./index.html', import.meta.url).pathname;

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
const erros = [];
page.on('pageerror', (e) => erros.push(e.message));
await page.goto(`file://${HTML}`);
await page.waitForFunction(() => window.__timelines?.root && document.fonts.status === 'loaded');
await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
const T = await page.evaluate(() => window.TEMPOS);
// a Galmuri do jogo é um subconjunto: confere se cada letra da cartela existe nela (senão cai na fonte reserva)
const faltam = await page.evaluate(async () => {
  const txt = [...document.querySelectorAll('#fim .txt, #clube')].map((e) => e.textContent).join('');
  const cv = document.createElement('canvas').getContext('2d');
  const larg = (c, fam) => { cv.font = `700 40px ${fam}`; return cv.measureText(c).width; };
  return [...new Set(txt)].filter((c) => c.trim() && larg(c, '"Galmuri11", serif') === larg(c, 'serif') && larg(c, '"Galmuri11", monospace') === larg(c, 'monospace'));
});
const QUADROS = ts.length
  ? ts.map((t) => [`${(+t).toFixed(2)} s`, +t])
  : [
      ['o Estádio normal', 1.2], ['o cordão descendo', T.cai + 0.2], ['as luzes acesas', T.treno + 0.6], ['a neve', T.neve + 1.0],
      ['gorro no Pikachu', T.gorros[0] + 0.05], ['na Jigglypuff', T.gorros[1] + 0.25], ['no Squirtle', T.gorros[2] + 0.25], ['no Snorlax (dormindo)', T.gorros[3] + 0.4],
      ['o gorrinho no logo', T.logo + 0.3], ['HOJE ÀS 18H', T.fim + 0.9], ['a cartela inteira', T.fim + 2.6], ['último quadro', 13.05],
    ].map(([r, t]) => [`${t.toFixed(2)} s · ${r}`, t]);
const fotos = [];
for (const [rot, t] of QUADROS) {
  await page.evaluate((t) => { window.__timelines.root.seek(t, false); }, t);
  await page.waitForTimeout(80);
  fotos.push([rot, await sharp(await page.screenshot()).resize(360, 640).png().toBuffer()]);
}
await browser.close();
if (erros.length) console.log('ERROS NA PÁGINA:', erros);
console.log(faltam.length ? `LETRAS FORA DA GALMURI: ${faltam.join(' ')}` : 'fonte: todas as letras da cartela estão na Galmuri');

const W = 360, H = 640, G = 24, R = H + 50, cols = 6;
const txt = (t) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="46"><text x="${W / 2}" y="32" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="21" fill="#ffcb05" text-anchor="middle">${t.replace(/&/g, '&amp;')}</text></svg>`);
const camadas = fotos.flatMap(([rot, img], k) => {
  const x = G + (k % cols) * (W + G);
  const y = G + Math.floor(k / cols) * (R + G);
  return [{ input: img, left: x, top: y }, { input: txt(rot), left: x, top: y + H + 2 }];
});
await sharp({ create: { width: G + cols * (W + G), height: G + Math.ceil(fotos.length / cols) * (R + G), channels: 4, background: '#0e1430' } }).composite(camadas).png().toFile(SAIDA);
console.log(`ok: ${SAIDA}`);
