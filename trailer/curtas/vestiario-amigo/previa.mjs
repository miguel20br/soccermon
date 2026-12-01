// Amigo secreto: a folha de contato sem render (Chromium headless, a linha do tempo pausada em cada instante, o tempo
// embaixo de cada quadro). Também confere se toda letra dos textos existe na Galmuri (o subconjunto do jogo).
//   node trailer/curtas/vestiario-amigo/previa.mjs <folha.png> [pt|en] [passo=0.5 | t1,t2,...] [largura=216] [colunas=10]
import { createRequire } from 'node:module';

const NPX_PLAYWRIGHT = '/home/bartolomeu/.npm/_npx/9833c18b2d85bc59/node_modules/playwright/index.mjs';
const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright').catch(() => import(NPX_PLAYWRIGHT));
const [SAIDA = 'folha.png', LINGUA = 'pt', PASSO = '0.5', LARG = '216', COLS = '10'] = process.argv.slice(2);
const HTML = new URL('./index.html', import.meta.url).pathname;

// o Chromium que estiver baixado (a versão do playwright do npx às vezes pede um build que não está no cache)
import { existsSync, readdirSync } from 'node:fs';
const CACHE = `${process.env.HOME}/.cache/ms-playwright`;
const shell = existsSync(CACHE) ? readdirSync(CACHE).filter((d) => d.startsWith('chromium_headless_shell-')).sort().at(-1) : null;
const executablePath = shell ? `${CACHE}/${shell}/chrome-headless-shell-linux64/chrome-headless-shell` : undefined;
const browser = await chromium.launch({ headless: true, executablePath });
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
const erros = [];
page.on('pageerror', (e) => erros.push(e.message));
await page.goto(`file://${HTML}?lingua=${LINGUA}`, { waitUntil: 'commit' });
for (let k = 0; ; k++) {
  if (await page.evaluate(() => !!window.__timelines?.root && document.fonts.status === 'loaded')) break;
  if (k > 80) {
    console.log('A PÁGINA NÃO CARREGOU:', erros);
    process.exit(1);
  }
  await new Promise((r) => setTimeout(r, 500));
}
const fim = await page.evaluate(() => window.TEMPOS.fim);
const faltam = await page.evaluate(async () => {
  const txt = [...document.querySelectorAll('.sub, .nome, .etq, .ep, .epi, .fita, .tag, .site, .selo, .credito')].map((e) => e.textContent).join('');
  const cv = document.createElement('canvas').getContext('2d');
  const larg = (c, fam) => { cv.font = `700 40px ${fam}`; return cv.measureText(c).width; };
  return [...new Set(txt)].filter((c) => c.trim() && larg(c, '"Galmuri11", serif') === larg(c, 'serif') && larg(c, '"Galmuri11", monospace') === larg(c, 'monospace'));
});
const ts = PASSO.includes(',') ? PASSO.split(',').map(Number) : Array.from({ length: Math.floor(fim / +PASSO) + 1 }, (_, k) => +(k * +PASSO).toFixed(3)).filter((t) => t < fim);
const W = +LARG;
const H = Math.round((W * 16) / 9);
const fotos = [];
for (const t of ts) {
  await page.evaluate((t) => void window.__timelines.root.seek(t, false), t); // void: devolver a timeline serializa o objeto inteiro (trava)
  await new Promise((r) => setTimeout(r, 40));
  fotos.push([`${t.toFixed(2)} s`, await page.screenshot()]);
}
await browser.close();
const sharp = createRequire(import.meta.url)('sharp');
for (const f of fotos) f[1] = await sharp(f[1]).resize(W, H).png().toBuffer();
if (erros.length) console.log('ERROS NA PÁGINA:', erros);
console.log(faltam.length ? `LETRAS FORA DA GALMURI: ${faltam.join(' ')}` : 'fonte: todas as letras estão na Galmuri');

const G = 14;
const R = H + 34;
const cols = +COLS;
const txt = (t) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="30"><text x="${W / 2}" y="22" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="18" fill="#ffcb05" text-anchor="middle">${t}</text></svg>`);
const camadas = fotos.flatMap(([rot, img], k) => {
  const x = G + (k % cols) * (W + G);
  const y = G + Math.floor(k / cols) * (R + G);
  return [{ input: img, left: x, top: y }, { input: txt(rot), left: x, top: y + H + 2 }];
});
await sharp({ create: { width: G + cols * (W + G), height: G + Math.ceil(fotos.length / cols) * (R + G), channels: 4, background: '#0e1430' } }).composite(camadas).png().toFile(SAIDA);
console.log(`ok: ${SAIDA} (${fotos.length} quadros)`);
