// News #4 (Miguel, 03/12: "o Machoke de verdade entra sem terno"): o terno da bancada (news-01/teste-machoke/terno.mjs,
// azul-marinho) também de perfil, nos quadros com que o Machoke de verdade entra correndo no fecho: o Walk e o Idle 0
// virados pra esquerda (dir 6). Mesma técnica do terno de frente: a pele vira terno pelo brilho (tom()), do pescoço pra
// baixo; mãos e pés ficam lilás; a gola branca e a gravata dourada são pixels pintados embaixo do queixo.
// O Walk 6 tem 3 poses (os quadros 0 e 2 são o Idle 6/0; o 1 e o 3 são a passada, a cabeça 1 px mais baixa).
//   node trailer/curtas/news-04/terno-perfil.mjs   → midia/sp/67-terno-perfil.png (a 67-terno.png + o perfil vestido)
import { readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import { CORES, hex, tom } from '../news-01/teste-machoke/terno.mjs';

const sharp = createRequire(import.meta.url)('sharp');
const D = new URL('./midia/', import.meta.url).pathname;
const SPR = new Function('window', `${readFileSync(`${D}sprites.js`, 'utf8')}; return window.SPR;`)({});
const P = { W: '#f4f4ec', ...CORES.marinho };
const PELE = ['#d7c7ef', '#a797c7', '#7f6f97', '#5f4777', '#ff875f', '#d73f00'];
// por pose: dy = a cabeça desce 1 px na passada; fica = [col0, lin0, col1, lin1] das mãos e dos pés (ficam lilás)
const POSES = {
  parado: { dy: 0, fica: [[8, 18, 11, 20], [15, 21, 19, 23], [0, 27, 31, 31]] },
  passo1: { dy: 1, fica: [[10, 20, 13, 22], [5, 25, 12, 28], [16, 27, 23, 30]] },
  passo3: { dy: 1, fica: [[5, 18, 9, 21], [19, 21, 23, 23], [7, 26, 13, 30], [17, 25, 23, 28]] },
};
// a gola e a gravata, nas coordenadas da pose parada (a passada soma dy)
const PINTA = [[14, 14, 'W'], [14, 15, 'W'], [13, 15, 'K'], [12, 16, 'G'], [12, 17, 'G'], [13, 17, 'D']];
const QUADROS = [['Idle', 0, 'parado'], ['Walk', 0, 'parado'], ['Walk', 1, 'passo1'], ['Walk', 2, 'parado'], ['Walk', 3, 'passo3']];

const ENTRA = `${D}sp/67-terno.png`;
const SAI = `${D}sp/67-terno-perfil.png`;
const { data: b, info } = await sharp(ENTRA).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
for (const [nome, q, pose] of QUADROS) {
  const A = SPR[67].anims[nome];
  const [fx, fy] = A.rects[6][q];
  const { dy, fica } = POSES[pose];
  const at = (i, j) => ((fy + j) * info.width + fx + i) * 4;
  for (let j = 0; j < A.h; j++)
    for (let i = 0; i < A.w; i++) {
      const o = at(i, j);
      const c = `#${[0, 1, 2].map((k) => b[o + k].toString(16).padStart(2, '0')).join('')}`;
      if (!b[o + 3] || !PELE.includes(c)) continue;
      // o pescoço pra baixo: o ombro atrás da cabeça (col ≥ 17) desde a linha 10, a nuca (col ≥ 14) na 14, tudo da 15
      const r = j - dy;
      if (r < 10 || (r < 14 && i < 17) || (r === 14 && i < 14)) continue;
      // nas mãos e nos pés só a listra vermelha do braço vira punho do terno
      if (PELE.indexOf(c) < 4 && fica.some(([a, c0, z, c1]) => i >= a && i <= z && j >= c0 && j <= c1)) continue;
      b.set(hex(P[tom(c)]), o);
    }
  for (const [i, j, k] of PINTA) b.set(hex(P[k]), at(i, j + dy));
}
rmSync(SAI, { force: true });
await sharp(b, { raw: info }).png().toFile(SAI);
console.log(`ok: ${SAI}`);
