// Lance da semana #3 (01/12): monta as 3 opções a partir dos quadros do gravar.sh e da trilha do musica.mjs.
// Cada trecho de quadros cai num compasso da trilha (o "ta-DÁ" na rede, o HMPF no rabisco, o "!" na ficha caindo, o
// BOING na defesa); por cima, a faixa do lance no estilo da faixa do jogo (cinematics.ts superBanner: diagonal, retrato,
// nome grande e a placa embaixo), entrando e saindo deslizando; no fim, a tela SOCCERMON.COM do Lance #1.
//   scripts/pesado.sh node trailer/curtas/lance-03/montar.mjs <quadros> <trilhas> <saída> [jigglypuff|bicuda|slowpoke ...]
// (CHROME_PATH: o Chromium que desenha a faixa, a tela final e a folha.) Sai <saída>/lance-03-<x>.mp4, -celular.mp4,
// -capa.png e lance-03-folha.png.
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import puppeteer from 'puppeteer-core';

const [Q, SOM, OUT, ...so] = process.argv.slice(2);
const R = new URL('../../../', import.meta.url).pathname;
const BARS = JSON.parse(readFileSync(join(SOM, 'musica.json'), 'utf8'));
const FPS = 30;
const u = (f) => pathToFileURL(f).href;

// trechos: [pasta, 1º quadro, último quadro, fim do trecho no vídeo (s, ou {bar: n} = início do compasso n)]
// (os quadros contam do 0, como nas folhas; o arquivo é o quadro + 1)
const OPCOES = {
    jigglypuff: {
        letra: 'a',
        faixa: { nome: 'COMEMORAÇÃO NOVA', quem: 'JIGGLYPUFF', retrato: '39-happy', de: 3.9, ate: 7.45 },
        capa: 6.75,
        trechos: [
            // o chute de longe e a bola entrando (102) no "ta-DÁ" do tema
            ['jiggly', 16, 102, 102 / FPS - 16 / FPS],
            ['jiggly', 102, 138, { bar: 2 }],
            // a canção de ninar e a veia | o rabisco nos dois rivais (o HMPF) | ela vira pra câmera (o FLASH)
            ['jiggly', 138, 178, { bar: 3 }],
            ['jiggly', 178, 228, { bar: 4 }],
            ['jiggly', 228, 266, { bar: 5 }],
        ],
    },
    bicuda: {
        letra: 'b',
        faixa: { nome: 'BICUDA DO GOLEIRO', quem: 'CHARMANDER', retrato: '4-determined', de: 4.1, ate: 7.4 },
        capa: 5.05,
        trechos: [
            // o Charizard com a bola e o N3 dele (sem a faixa vazia do golpe, sem o texto, e sem o corte escuro)
            ['bicuda-a', 0, 10, 0.3333],
            ['bicuda-a', 30, 46, 0.8667],
            ['bicuda-a', 53, 132, 3.3333],
            // o Charmander segura (o clarão da defesa cai no BOING, compasso 1)
            ['bicuda-a', 134, 154, { bar: 1 }],
            ['bicuda-a', 158, 187, 4.9667],
            // a bicuda atravessa a quadra (sem a cutscene e os cortes escuros), a rede, e ele lá atrás no próprio gol
            ['bicuda-b', 42, 105, 6.7667],
            ['bicuda-b', 105, 136, 7.7],
            ['bicuda-b', 142, 176, 8.8333],
            ['bicuda-b', 210, 226, { bar: 3 }],
        ],
    },
    slowpoke: {
        letra: 'c',
        faixa: { nome: 'COMEMORAÇÃO NOVA', quem: 'SLOWPOKE', retrato: '79', de: 4.5, ate: 8.3 },
        capa: 6.2,
        trechos: [
            // o chute e o gol (a fanfarra do compasso 1)
            ['slowpoke', 20, 148, { bar: 2 }],
            // o "..." com o grilo, o "!" na linha 8 (a ficha cai), o pulo atrasado no "tan-tan-TAAN"
            ['slowpoke', 148, 185, 4.4444 + 1.1111],
            ['slowpoke', 185, 215, { bar: 3 }],
            ['slowpoke', 215, 262, { bar: 4 }],
        ],
    },
};

const run = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-threads', '2', ...a], { stdio: 'inherit' });
const TMP = mkdtempSync(join(tmpdir(), 'lance03-'));
const FONTE = `@font-face{font-family:G;src:url("${u(R + `public/fonts/Galmuri11-Bold.woff2`)}")}`;
// (um Chromium por imagem: aberto durante os ffmpeg ele morria e levava a montagem junto)
async function png(html, w, h, out) {
    const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, headless: true, args: ['--no-sandbox'] });
    const page = await browser.newPage();
    await page.setViewport({ width: w, height: h });
    // (de arquivo: o about:blank do setContent não carrega fonte nem imagem file://)
    const f = join(TMP, 'pagina.html');
    writeFileSync(f, html);
    await page.goto(u(f), { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => window.ajusta?.());
    await page.screenshot({ path: out, omitBackground: true });
    await browser.close();
}

// a faixa do jogo, 1,6x a largura da tela (como no superBanner), pra entrar e sair inteira
const FW = 1728;
const FH = 440;
const faixaHtml = ({ nome, quem, retrato }) => `<!doctype html><meta charset="utf-8"><style>${FONTE}
html,body{margin:0;width:${FW}px;height:${FH}px;background:transparent;overflow:hidden}
.rot{position:absolute;inset:0;transform:rotate(-5.73deg)}
.band{position:absolute;left:0;width:${FW}px}
.sombra{top:${FH / 2 - 75 + 12 - 9}px;height:168px;background:rgb(13 16 36/95%);clip-path:polygon(0 0,100% 0,calc(100% - 32px) 100%,-32px 100%)}
.cor{top:${FH / 2 - 75}px;height:150px;background:#e5413e;clip-path:polygon(0 0,100% 0,calc(100% - 32px) 100%,-32px 100%)}
.cor::before{content:"";position:absolute;left:0;right:0;top:0;height:7px;background:rgb(255 255 255/30%)}
.cor::after{content:"";position:absolute;left:0;right:0;bottom:0;height:16px;background:rgb(13 16 36/30%)}
.grupo{position:absolute;left:50%;top:50%;display:flex;align-items:center;gap:28px;transform-origin:0 50%}
.ret{position:relative;width:150px;height:150px;flex:none}
.ret::before{content:"";position:absolute;left:7px;top:7px;width:150px;height:150px;background:#0d1024}
.ret div{position:absolute;inset:-5px;background:#fff}
.ret img{position:absolute;inset:0;width:150px;height:150px;background:#a82b29;image-rendering:pixelated}
.txt{display:flex;flex-direction:column;align-items:flex-start;gap:6px;font-family:G;font-weight:700}
.big{font-size:86px;line-height:1;color:#fff;-webkit-text-stroke:14px #0d1024;paint-order:stroke fill;letter-spacing:2px;white-space:nowrap;margin-top:-26px}
.tag{font-size:38px;line-height:1;color:#fff;background:#0d1024;border-radius:7px;padding:9px 18px 7px;margin-left:16px;letter-spacing:2px}
</style><div class="rot"><div class="band sombra"></div><div class="band cor"></div>
<div class="grupo" id="g"><div class="ret"><div></div><img src="${u(R + `public/assets/portraits/${retrato}.png`)}"></div>
<div class="txt"><div class="big">${nome}</div><div class="tag">${quem}</div></div></div></div>
<script>window.ajusta=()=>{const g=document.getElementById('g');const w=g.getBoundingClientRect().width;const k=Math.min(1,${1080 * 0.84}/w);
g.style.transform='translate('+(-w*k/2)+'px,-50%) scale('+k+')'}</script>`;

// a tela final do Lance #1: logo, SOCCERMON.COM e "jogue grátis no navegador"
const fimHtml = `<!doctype html><meta charset="utf-8"><style>${FONTE}
html,body{margin:0;width:1080px;height:1920px;overflow:hidden;background:radial-gradient(circle at 50% 45%,#2a3a7a,#070a18 75%)}
img{position:absolute;left:90px;top:708px;width:900px}
.site{position:absolute;left:0;right:0;top:985px;text-align:center;font:700 100px G;color:#fff;letter-spacing:2px;-webkit-text-stroke:14px #0d1024;paint-order:stroke fill}
.tag{position:absolute;left:0;right:0;top:1125px;text-align:center;font:700 52px G;color:#ffcb05;letter-spacing:3px;text-shadow:0 6px 0 #0d1024}
</style><img src="${u(R + `trailer/arte/logo/final/logo-horizontal.svg`)}"><div class="site">SOCCERMON.COM</div><div class="tag">JOGUE GRÁTIS NO NAVEGADOR</div>`;
await png(fimHtml, 1080, 1920, join(TMP, 'fim.png'));

const quais = so.length ? so : Object.keys(OPCOES);
for (const nome of quais) {
    const o = OPCOES[nome];
    const bars = BARS[nome];
    const fimT = bars.at(-2); // a tela final é o último compasso
    const total = Math.min(12, bars.at(-1) + 0.45);
    // os quadros, cada trecho esticado ou encolhido (vizinho mais próximo) até o fim dele no vídeo
    const lista = [];
    for (const [pasta, a, b, fim] of o.trechos) {
        const t = typeof fim === 'number' ? fim : bars[fim.bar];
        const n = Math.round(t * FPS) - lista.length;
        if (n <= 0) throw new Error(`${nome}: trecho ${pasta} ${a}-${b} sem espaço (${t} s)`);
        for (let i = 0; i < n; i++) lista.push(join(Q, pasta, `${String(Math.round(a + ((b - a) * i) / n) + 1).padStart(5, '0')}.png`));
    }
    if (Math.abs(lista.length - fimT * FPS) > 1) throw new Error(`${nome}: ${lista.length} quadros, a tela final é no ${fimT * FPS}`);
    // segura o último quadro na fusão com a tela final
    for (let i = 0; i < 6; i++) lista.push(lista.at(-1));
    writeFileSync(join(TMP, `${nome}.txt`), lista.map((f) => `file '${f}'\nduration ${1 / FPS}`).join('\n') + `\nfile '${lista.at(-1)}'\n`);
    const clip = join(TMP, `${nome}.mp4`);
    run('-f', 'concat', '-safe', '0', '-i', join(TMP, `${nome}.txt`), '-vf', `fps=${FPS},format=yuv420p`, '-c:v', 'libx264', '-crf', '12', '-preset', 'medium', clip);
    console.log(`${nome}: ${(lista.length / FPS).toFixed(2)} s de jogo, tela final em ${fimT} s, total ${total.toFixed(2)} s`);

    const fx = join(TMP, `faixa-${nome}.png`);
    await png(faixaHtml(o.faixa), FW, FH, fx);
    const { de, ate } = o.faixa;
    // entra em 200 ms (desacelerando) e sai pro outro lado em 220 ms (acelerando), como a do jogo
    const x0 = (1080 - FW) / 2;
    const xin = `${x0}-${FW + x0}*pow(1-clip((t-${de})/0.2,0,1),3)`;
    const xout = `${x0}+${1080 - x0}*pow(clip((t-${ate})/0.22,0,1),3)`;
    const x = `if(lt(t,${ate}),${xin},${xout})`;
    const render = join(TMP, `${nome}-render.mp4`);
    run(
        '-i', clip,
        '-loop', '1', '-framerate', String(FPS), '-t', String(total - fimT + 0.2), '-i', join(TMP, 'fim.png'),
        '-loop', '1', '-framerate', String(FPS), '-t', String(total), '-i', fx,
        '-i', join(SOM, `${nome}.wav`),
        '-filter_complex',
        `[1]fps=${FPS},settb=AVTB,format=yuv420p,setsar=1[f];[0]fps=${FPS},settb=AVTB,setsar=1[c];[c][f]xfade=transition=fade:duration=0.2:offset=${(fimT - 0.1).toFixed(3)}[v];` +
            `[v][2]overlay=x='${x}':y=1090:enable='between(t,${de},${ate + 0.25})':format=auto,format=yuv420p[vo];` +
            `[3]atrim=0:${total},afade=t=out:st=${(total - 0.35).toFixed(3)}:d=0.35[a]`,
        '-map', '[vo]', '-map', '[a]', '-t', String(total), '-r', String(FPS),
        '-c:v', 'libx264', '-crf', '14', '-preset', 'medium', '-c:a', 'pcm_s16le', render.replace('.mp4', '.mov'),
    );
    const base = join(OUT, `lance-03-${o.letra}-${nome === 'bicuda' ? 'bicuda' : nome}`);
    execFileSync(join(R, 'trailer/curtas/finalizar.sh'), [render.replace('.mp4', '.mov'), base], { stdio: 'inherit' });
    run('-ss', String(o.capa), '-i', `${base}.mp4`, '-frames:v', '1', `${base}-capa.png`);
}

// a folha: as 3 capas lado a lado, com a letra e o nome
if (quais.length === 3) {
    const caps = Object.entries(OPCOES).map(([n, o]) => [o.letra, n, join(OUT, `lance-03-${o.letra}-${n}-capa.png`)]);
    const html = `<!doctype html><meta charset="utf-8"><style>${FONTE}
html,body{margin:0;width:1740px;height:1100px;background:#070a18;font:700 40px G;color:#fff}
.f{position:absolute;top:30px;width:540px}.f img{width:540px;height:960px;display:block;border-radius:10px}
.f div{margin-top:24px;text-align:center;letter-spacing:2px}.f b{color:#ffcb05}</style>
${caps.map(([l, n, f], i) => `<div class="f" style="left:${30 + i * 570}px"><img src="${u(f)}"><div><b>${l.toUpperCase()}</b> · ${n.toUpperCase()}</div></div>`).join('')}`;
    await png(html, 1740, 1100, join(OUT, 'lance-03-folha.png'));
}
rmSync(TMP, { recursive: true, force: true });
