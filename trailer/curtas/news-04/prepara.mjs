// News #4: o que a cena usa além do midia/ do News #3 (que é cópia por hard link dele). Não escreve por cima de arquivo
// existente sem apagar antes (o hard link mudaria o arquivo do #3 também).
//   JOGO=<checkout da v0101> node trailer/curtas/news-04/prepara.mjs
//   → midia/gorro.js (as âncoras e os quadros do gorro do jogo: src/data/gorro-ancoras.json e gorro-quadros.json),
//     midia/sp/25-ditto.png e midia/sp/67-terno-ditto.png (o Idle de frente com os olhinhos de ponto do Ditto) e o retrato
//     midia/25-ditto.png (o Pikachu disfarçado) e midia/67-determined-g-ditto.png, com a dittoEyes() do jogo (ditto-olhos.mjs).
// Depois: node trailer/curtas/news-04/terno-perfil.mjs → midia/sp/67-terno-perfil.png (o Machoke de verdade de terno, de perfil).
import { copyFileSync, existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { pintaOlhos } from './ditto-olhos.mjs';

const sharp = createRequire(import.meta.url)('sharp');
const JOGO = process.env.JOGO ?? '/home/bartolomeu/Projects/soccermon/.claude/worktrees/v0101';
const D = new URL('./midia/', import.meta.url).pathname;
const novo = (arq) => rmSync(arq, { force: true }) ?? arq;

// o gorro do jogo, só das espécies do episódio
const IDS = ['25', '26', '52', '67', '132', '143'];
const A = JSON.parse(readFileSync(`${JOGO}/src/data/gorro-ancoras.json`, 'utf8'));
const Q = JSON.parse(readFileSync(`${JOGO}/src/data/gorro-quadros.json`, 'utf8'));
const so = (o) => Object.fromEntries(IDS.map((i) => [i, o[i]]));
writeFileSync(novo(`${D}gorro.js`), `// o gorro do jogo (v0101): âncoras e deslocamentos por quadro, ids ${IDS.join(', ')}\nwindow.GORRO_A = ${JSON.stringify(so(A))};\nwindow.GORRO_Q = ${JSON.stringify(so(Q))};\n`);

// os olhinhos de ponto (caixas medidas à mão no quadro; no PMD o ponto é de 1 px, como o olho do Ditto da quadra)
const SPR = new Function('window', `${readFileSync(`${D}sprites.js`, 'utf8')}; return window.SPR;`)({});
/** Repinta os olhos em cada quadro de `quadros` ([anim, dir, i, caixas]) da folha `src` e grava em `out`. */
async function folha(id, src, out, quadros) {
    const { data, info } = await sharp(`${D}${src}`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    for (const [anim, dir, i, boxes] of quadros) {
        const An = SPR[id].anims[anim];
        const [x0, y0] = An.rects[dir][i];
        const q = Buffer.alloc(An.w * An.h * 4);
        for (let y = 0; y < An.h; y++) data.copy(q, y * An.w * 4, ((y0 + y) * info.width + x0) * 4, ((y0 + y) * info.width + x0 + An.w) * 4);
        pintaOlhos(q, An.w, An.h, boxes, 1);
        for (let y = 0; y < An.h; y++) q.copy(data, ((y0 + y) * info.width + x0) * 4, y * An.w * 4, (y + 1) * An.w * 4);
    }
    await sharp(data, { raw: info }).png().toFile(novo(`${D}${out}`));
}
await folha(25, 'sp/25.png', 'sp/25-ditto.png', [['Idle', 0, 0, [[15, 19, 16, 20], [22, 19, 23, 20]]]]);
// v2 (03/12): o Machoke fica com os olhinhos do DUELO até virar o Ditto, de frente e em 3/4 (o quadro 0 de cada um)
await folha(67, 'sp/67-terno.png', 'sp/67-terno-ditto.png', [['Idle', 0, 0, [[12, 11, 13, 12], [17, 11, 18, 12]]], ['Idle', 7, 0, [[10, 11, 10, 12], [14, 11, 15, 13]]]]);
// e o retrato da fala dele no DUELO (o de gorro do #3)
{
    const { data, info } = await sharp(`${D}67-determined-g.png`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    pintaOlhos(data, info.width, info.height, [[15, 14, 19, 17], [28, 15, 32, 17]]);
    await sharp(data, { raw: info }).png().toFile(novo(`${D}67-determined-g-ditto.png`));
}
{
    const { data, info } = await sharp(`${JOGO}/public/assets/portraits/25.png`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    pintaOlhos(data, info.width, info.height, [[13, 12, 19, 18], [27, 12, 32, 18]]);
    await sharp(data, { raw: info }).png().toFile(novo(`${D}25-ditto.png`));
}
// os retratos que o #3 não tinha
for (const r of ['132-joyous', '132-happy', '52-surprised', '26-sigh', '25', '67-surprised']) if (!existsSync(`${D}${r}.png`)) copyFileSync(`${JOGO}/public/assets/portraits/${r}.png`, `${D}${r}.png`);
console.log('prepara: gorro.js, 25-ditto, 67-terno-ditto e os retratos 25-ditto e 67-determined-g-ditto');
