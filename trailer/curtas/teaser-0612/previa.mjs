// Teaser 06/12: a folha de quadros sem render (Chromium headless, a linha do tempo pausada em cada instante, o tempo
// escrito embaixo de cada quadro). Também confere se toda letra do letreiro existe na Galmuri do jogo (é um subconjunto)
// e se alguma linha do letreiro passa da tela.
//   ../../scripts/pesado.sh node teaser-0612/previa.mjs <arquivo.png> [pt|en] [t1 t2 ...]
import { createRequire } from 'node:module';

const sharp = createRequire(import.meta.url)('sharp');
const NPX_PLAYWRIGHT = '/home/bartolomeu/.npm/_npx/9833c18b2d85bc59/node_modules/playwright/index.mjs';
const { chromium } = await import(process.env.PLAYWRIGHT ?? NPX_PLAYWRIGHT).catch(() => import('playwright'));
const CHROME = process.env.CHROME ?? '/home/bartolomeu/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell';
const [SAIDA = 'folha.png', LINGUA = 'pt', ...ts] = process.argv.slice(2);
const HTML = new URL('./index.html', import.meta.url).pathname;

const browser = await chromium.launch({ headless: true, executablePath: CHROME });
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
const erros = [];
page.on('pageerror', (e) => erros.push(e.message));
page.on('crash', () => console.log('A PÁGINA CAIU'));
page.on('console', (m) => m.type() === 'error' && console.log('console:', m.text()));
await page.goto(`file://${HTML}?lingua=${LINGUA}`);
await page.waitForFunction(() => window.__timelines?.root && document.fonts.status === 'loaded');
await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
const T = await page.evaluate(() => window.TEMPOS);
await page.evaluate((t) => window.__timelines.root.seek(t, false), T.fecho + 0.5);
const conf = await page.evaluate(async () => {
  const els = [...document.querySelectorAll('#fim-tx .txt')];
  const txt = els.map((e) => e.textContent).join('');
  const cv = document.createElement('canvas').getContext('2d');
  const larg = (c, fam) => { cv.font = `700 40px ${fam}`; return cv.measureText(c).width; };
  const faltam = [...new Set(txt)].filter((c) => c.trim() && larg(c, '"Galmuri11", serif') === larg(c, 'serif') && larg(c, '"Galmuri11", monospace') === larg(c, 'monospace'));
  const largas = els.map((e) => {
    const r = (e.querySelector('span') ?? e).getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(e);
    const q = range.getBoundingClientRect();
    return [e.id, Math.round(Math.min(r.left, q.left)), Math.round(Math.max(r.right, q.right))];
  }).filter(([, l, r]) => l < 60 || r > 1020);
  return { faltam, largas };
});
const QUADROS = ts.length
  ? ts.map((t) => [`${(+t).toFixed(2)} s`, +t])
  : [
      ['o vestiário', 0.05], ['treme', T.treme[1] + 0.12], ['treme mais', T.treme[3] + 0.4], ['rasga', T.rasga + 0.12], ['a carta sobe', T.rasga + 0.6],
      ['o brilho', T.brilho + 0.3], ['a carta', T.zoom - 0.1], ['zoom', T.zoom + 0.6], ['os olhos: BOING', T.olhos + 0.1], ['os olhos do Ditto', T.olhos + 1.2],
      ['AMANHÃ', T.letreiro + 0.4], ['EVENTO', T.evento + 0.35], ['a data', T.data + 0.4], ['o site', T.site + 0.4], ['o acorde', T.fecho + 0.2], ['o fim', T.fim - 0.05],
    ].map(([r, t]) => [`${t.toFixed(2)} s · ${r}`, t]);
const W = +(process.env.W ?? 300);
const H = Math.round((W * 16) / 9);
const fotos = [];
for (const [rot, t] of QUADROS) {
  await page.evaluate((t) => window.__timelines.root.seek(t, false), t);
  await page.waitForTimeout(80);
  fotos.push([rot, await sharp(await page.screenshot()).resize(W, H).png().toBuffer()]);
}
await browser.close();
if (erros.length) console.log('ERROS NA PÁGINA:', erros);
console.log(conf.faltam.length ? `LETRAS FORA DA GALMURI: ${conf.faltam.join(' ')}` : 'fonte: todas as letras do letreiro estão na Galmuri');
console.log(conf.largas.length ? `PASSA DA TELA (id, esq, dir): ${JSON.stringify(conf.largas)}` : 'letreiro: tudo entre 60 e 1020 px');

const G = 20;
const R = H + 46;
const cols = 8;
const txt = (t) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="42"><text x="${W / 2}" y="29" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="18" fill="#ffcb05" text-anchor="middle">${t.replace(/&/g, '&amp;')}</text></svg>`);
const camadas = fotos.flatMap(([rot, img], k) => {
  const x = G + (k % cols) * (W + G);
  const y = G + Math.floor(k / cols) * (R + G);
  return [{ input: img, left: x, top: y }, { input: txt(rot), left: x, top: y + H + 2 }];
});
await sharp({ create: { width: G + cols * (W + G), height: G + Math.ceil(fotos.length / cols) * (R + G), channels: 4, background: '#0e1430' } }).composite(camadas).png().toFile(SAIDA);
console.log(`ok: ${SAIDA}`);
