// Prévia em quadros parados do Soccermon News #4, sem render de vídeo: abre a cena num Chromium headless, pausa a linha do
// tempo em cada instante e monta as folhas com o tempo escrito embaixo de cada quadro. Confere também cada página da
// caixa de fala (no máximo 2 linhas, nada saindo da caixa), na língua pedida.
//   scripts/pesado.sh node trailer/curtas/news-04/previa.mjs <pasta de saída> [pt|en] [--cada 0.5]
//   → <pasta>/news-04-<língua>-previa.png, -safezones.png, -capa.png e, com --cada, -cada.png
import { createRequire } from 'node:module';
import { BEATS, FALAS, FIM, M } from './linha.mjs';

const sharp = createRequire(import.meta.url)('sharp');
const NPX_PLAYWRIGHT = '/home/bartolomeu/.npm/_npx/9833c18b2d85bc59/node_modules/playwright/index.mjs';
const { chromium } = await import(process.env.PLAYWRIGHT ?? 'playwright').catch(() => import(NPX_PLAYWRIGHT));
const SAIDA = process.argv[2] ?? '.';
const LINGUA = process.argv[3] === 'en' ? 'en' : 'pt';
const V = `${LINGUA}`;
const HTML = new URL('./index.html', import.meta.url).pathname;
const F = Object.fromEntries(FALAS.map((f) => [f.id, f]));
const meio = (f) => +(f.paginas.at(-1).fim + 0.4).toFixed(2); // a fala inteira na caixa
const beat = (n, d = 0.55) => {
  const b = BEATS.find((x) => x.nome === n);
  return [`BEAT · ${n}`, +(b.s + Math.min(d, b.z - b.s - 0.05)).toFixed(2)];
};
/** O quadro da capa (s do vídeo): o gancho com a carta do Pikachu suspeito de perto, antes da vinheta. */
export const CAPA_S = 2.15;

const QUADROS = [
  ['gancho', 0.5], ['gancho', 1.3], ['gancho (capa)', CAPA_S], ['vinheta', M.vinheta + 1.95], ['f1', meio(F.f1)], ['f2', meio(F.f2)], ['f3 p1', F.f3.paginas[0].fim + 0.3], ['f3', meio(F.f3)],
  beat('ditto1', 0.2), ['ditto1 olhos', M.d1pisca + 0.05], beat('ditto1', 0.8),
  beat('bDraft', 0.3), beat('bDraft', 0.8), ['f4 p1', F.f4.paginas[0].fim + 0.3], ['f4 p2', F.f4.paginas[1].fim + 0.3], ['f4', meio(F.f4)],
  beat('bGorro', 0.3), beat('bGorro', 1.0), beat('bGorro', 1.8), beat('bGorro', 2.4), ['f5', meio(F.f5)],
  beat('bBarra', 0.3), beat('bBarra', 1.0), ['f6 p2', F.f6.paginas[1].fim + 0.3], ['f6', meio(F.f6)], ['f7', meio(F.f7)],
  ['f8 dividida', meio(F.f8)], beat('bCheia', 0.3), ['f9 p1', F.f9.paginas[0].fim + 0.3], ['f9', meio(F.f9)], ['f10', meio(F.f10)],
  beat('bOlha', 0.5), ['toca', M.toca + 0.05], ['derrete', M.derrete + 0.2], ['ditto', M.derrete + 0.45], ['boing', M.boing + 0.2], ['f11', meio(F.f11)],
  ['f12 p1', F.f12.paginas[0].fim + 0.3], ['f12', meio(F.f12)], ['f13 p1', F.f13.paginas[0].fim + 0.3], ['f13', meio(F.f13)], ['f14', meio(F.f14)], ['f15', meio(F.f15)],
  ['aceno', M.aceno + 0.3], ['vira', M.vira + 0.1], ['vira', M.vira + 0.6], ['corre', M.corre + 0.4], ['chega', M.chega + 0.3],
  ['f16 chutar', F.f16.a + 0.8], ['tela final 0,6', M.final + 0.6], ['tela final 1,8', M.final + 1.8],
];
// as safe zones (1080 x 1920, valores conservadores de TikTok, Reels e Shorts)
export const ZONAS = { cima: 120, baixo: 320, direita: 130, direitaDe: 640 };
const SAFE = [
  ['gancho', CAPA_S], ['f3 bancada', meio(F.f3)], ['bDraft telão', M.natal + 1.0], ['bGorro VT', M.bGorro + 1.0], ['f8 dividida', meio(F.f8)], ['f9 Loja', meio(F.f9)],
  ['f12', meio(F.f12)], ['f13 duelo', meio(F.f13)], ['f14 clube', meio(F.f14)], ['chega', M.chega + 0.3], ['f16 todos', F.f16.a + 0.8], ['tela final', M.final + 1.5],
];

// v3: o Chromium que estiver instalado (o npx do Playwright pedia a revisão 1247; a máquina tem a 1248). CHROME=<caminho> troca
const CHROME = process.env.CHROME ?? '/home/bartolomeu/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell';
const browser = await chromium.launch({ headless: true, ...((await import('node:fs')).existsSync(CHROME) ? { executablePath: CHROME } : {}) });
const page = await browser.newPage({ viewport: { width: 1080, height: 1920 } });
const erros = [];
page.on('pageerror', (e) => erros.push(e.message));
const abre = async (q = '') => {
  await page.goto(`file://${HTML}?lingua=${LINGUA}${q.replace('?', '&')}`);
  await page.waitForFunction(() => window.__timelines?.root && document.fonts.status === 'loaded');
  await page.evaluate(() => Promise.all([...document.images].map((i) => i.decode().catch(() => {}))));
  // v3: os clipes do jogo carregados antes do 1º seek (sem isso o gancho e a capa saíam no quadro 0 do clipe)
  await page.evaluate(() => Promise.all([...document.querySelectorAll('video')].map((v) => (v.readyState >= 2 ? 0 : new Promise((r) => {
    v.preload = 'auto';
    v.addEventListener('loadeddata', r, { once: true });
    setTimeout(r, 8000);
    v.load();
  })))));
};
const foto = async (t) => {
  await page.evaluate((t) => { window.__timelines.root.seek(t, false); }, t); // as chaves: sem elas o evaluate serializa a timeline
  // os clipes do jogo: fora do HyperFrames ninguém posiciona o <video>; aqui ele vai pro quadro certo do arquivo
  await page.evaluate(async (t) => {
    for (const v of document.querySelectorAll('video')) {
      const { start, duration, mediaStart } = v.dataset;
      const dentro = t >= +start && t < +start + +duration;
      v.style.visibility = dentro ? 'visible' : 'hidden';
      if (!dentro) continue;
      v.currentTime = t - +start + +mediaStart;
      await new Promise((r) => { v.onseeked = r; setTimeout(r, 1500); });
      // v3: e o quadro novo pintado (sem isso a folha saía com o quadro do seek anterior)
      await new Promise((r) => { v.requestVideoFrameCallback?.(() => r()); setTimeout(r, 400); });
    }
  }, t);
  await page.waitForTimeout(120);
  return page.screenshot();
};
const pequena = (b, w = 360) => sharp(b).resize(w, Math.round((w * 16) / 9)).png().toBuffer();

await abre();
// cada página da caixa inteira: quantas linhas e se alguma palavra passa da borda
const caixa = [];
for (const f of FALAS)
  for (const [n, p0] of f.paginas.entries()) {
    const p = LINGUA === 'en' ? { ...p0, texto: p0.en.texto, fim: p0.en.fim } : p0;
    await page.evaluate((t) => { window.__timelines.root.seek(t, false); }, p.fim + 0.05);
    const r = await page.evaluate(() => {
      const tx = [...document.querySelectorAll('#caixa .txt')].find((e) => getComputedStyle(e).opacity === '1');
      if (!tx) return null;
      const box = tx.getBoundingClientRect();
      const bs = [...tx.querySelectorAll('b')].map((b) => b.getBoundingClientRect()).filter((b) => b.width > 0);
      return { linhas: new Set(bs.map((b) => Math.round(b.top))).size, fora: bs.some((b) => b.right > box.right + 1 || b.bottom > box.bottom + 1) };
    });
    caixa.push(`${f.id} p${n + 1}: ${r ? `${r.linhas} linha(s)${r.fora ? ' FORA DA CAIXA' : ''}` : 'SEM TEXTO'} · ${(p.ate - p.fim).toFixed(2)} s inteira · "${p.texto}"`);
  }
console.log(caixa.join('\n'));
const ruins = caixa.filter((c) => /FORA|SEM TEXTO|[3-9] linha/.test(c));
if (ruins.length) console.log('PROBLEMAS NA CAIXA:', ruins);
const fotos = [];
for (const [rot, t] of QUADROS) fotos.push([`${t.toFixed(2)} s · ${rot}`, await pequena(await foto(t))]);
const safe = [];
for (const [rot, t] of SAFE) safe.push([`${t.toFixed(2)} s · ${rot}`, await foto(t)]);
// --cada 0.5: a folha de quadros a cada 0,5 s do vídeo inteiro (a conferência quadro a quadro)
const ci = process.argv.indexOf('--cada');
const todas = [];
if (ci > 0) {
  const passo = Number(process.argv[ci + 1] ?? 0.5);
  for (let t = 0; t < FIM; t += passo) todas.push([`${t.toFixed(1)} s`, await pequena(await foto(+t.toFixed(3)), 216)]);
}
await abre('?capa=1');
const capa = await foto(CAPA_S);
await browser.close();
if (erros.length) console.log('erros na página:', erros);

const txt = (t, w, tam = 22) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="44"><text x="${w / 2}" y="30" font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="${tam}" fill="#ffcb05" text-anchor="middle">${t.replace(/&/g, '&amp;')}</text></svg>`);
const folha = async (lista, cols, arq, W = 360, H = 640) => {
  const G = 16, R = H + 44;
  const linhas = Math.ceil(lista.length / cols);
  const camadas = lista.flatMap(([rot, img], k) => {
    const x = G + (k % cols) * (W + G);
    const y = G + Math.floor(k / cols) * (R + G);
    return [{ input: img, left: x, top: y }, { input: txt(rot, W), left: x, top: y + H }];
  });
  await sharp({ create: { width: G + cols * (W + G), height: G + linhas * (R + G), channels: 4, background: '#0e1430' } }).composite(camadas).png().toFile(arq);
  console.log(`ok: ${arq}`);
};
await folha(fotos, 8, `${SAIDA}/news-04-${V}-previa.png`);
if (todas.length) await folha(todas, 12, `${SAIDA}/news-04-${V}-cada.png`, 216, 384);

// as safe zones desenhadas por cima de cada quadro (em 1080 x 1920 e reduzido pra 540 x 960)
const Z = ZONAS;
const zonas = Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1080" height="1920">
  <g fill="rgb(255 40 40 / 32%)" stroke="#ff2a2a" stroke-width="5" stroke-dasharray="18 10">
    <rect x="0" y="0" width="1080" height="${Z.cima}"/><rect x="0" y="${1920 - Z.baixo}" width="1080" height="${Z.baixo}"/>
    <rect x="${1080 - Z.direita}" y="${Z.direitaDe}" width="${Z.direita}" height="${1920 - Z.baixo - Z.direitaDe}"/></g>
  <g font-family="DejaVu Sans, sans-serif" font-weight="bold" font-size="34" fill="#fff" stroke="#000" stroke-width="7" paint-order="stroke">
    <text x="20" y="80">${Z.cima} px: abas e busca</text><text x="20" y="${1920 - Z.baixo + 60}">${Z.baixo} px: legenda, @ e música</text>
    <text x="${1080 - Z.direita + 12}" y="${Z.direitaDe + 50}" font-size="28">${Z.direita} px</text><text x="${1080 - Z.direita + 12}" y="${Z.direitaDe + 86}" font-size="24">botões</text></g></svg>`);
const safeImgs = [];
for (const [rot, b] of safe) safeImgs.push([rot, await sharp(await sharp(b).composite([{ input: zonas }]).png().toBuffer()).resize(540, 960).png().toBuffer()]);
await folha(safeImgs, 3, `${SAIDA}/news-04-${V}-safezones.png`, 540, 960);

await sharp(capa).png().toFile(`${SAIDA}/news-04-${V}-capa.png`);
console.log(`ok: ${SAIDA}/news-04-${V}-capa.png (CAPA_MS=${Math.round(CAPA_S * 1000)})`);
