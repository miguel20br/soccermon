// News #3: monta os clipes do jogo (quadros do capturar.mjs, a quadra em 1620 x 1200) nos mp4 que o index.html toca, recortados
// em volta de quem comemora, e as 4 imagens das cartelas. Pela fila: scripts/pesado.sh node trailer/curtas/news-03/clipes.mjs
// Os quadros de cada trecho (QUADROS) foram escolhidos olhando as folhas numeradas; os instantes dos efeitos (o fogo, a
// água, as moedas, a explosão e o rabisco) saem daqui pro linha.mjs (VT), pra trilha cair no quadro certo.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { CLIPES, SAIDA } from './linha.mjs';

const D = new URL('./midia/n3/', import.meta.url).pathname;
const q = (pasta, i, ext = 'jpg') => `${D}${pasta}/${String(i).padStart(4, '0')}.${ext}`;
const seq = (a, z) => Array.from({ length: z - a + 1 }, (_, k) => a + k);
/** Repete cada quadro pra andar `vel` vezes mais devagar (0,25 = 4 quadros de vídeo por quadro gravado). */
const lento = (qs, vel) => qs.flatMap((f) => Array(Math.round(1 / vel)).fill(f));
/** O recorte do VT (a moldura grande, 736 x 776) com o centro em (cx, cy) da quadra gravada (1620 x 1200). */
const VT = (cx, cy, w = 740) => {
    const h = Math.round((w * 776) / 736);
    const x = Math.max(0, Math.min(1620 - w, Math.round(cx - w / 2)));
    const y = Math.max(0, Math.min(1200 - h, Math.round(cy - h / 2)));
    return `crop=${w}:${h}:${x}:${y},scale=736:776:flags=lanczos,setsar=1`;
};
function mp4(nome, quadros, vf) {
    const lista = `${D}${nome}.txt`;
    writeFileSync(lista, quadros.map((f) => `file '${f}'\nduration ${1 / 30}`).join('\n') + `\nfile '${quadros.at(-1)}'\n`);
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', lista, '-vf', `${vf},fps=30,format=yuv420p`, '-c:v', 'libx264', '-crf', '16', '-preset', 'medium', '-threads', '2', `${D}${nome}.mp4`]);
    console.log(`${nome}.mp4: ${quadros.length} quadros (${(quadros.length / 30).toFixed(2)} s)`);
}
const precisa = (id) => Math.round((CLIPES[id].z - CLIPES[id].s + SAIDA) * 30) + 2;
const corta = (qs, n) => {
    if (qs.length < n) throw new Error(`faltam ${n - qs.length} quadros`);
    return qs.slice(0, n);
};

// o gancho: a Jigglypuff e o Ekans rabiscado, em tela cheia (2x, pixel inteiro)
// (do 145 ao 209 e o último quadro segura 0,33 s: o rabisco começa em 188 e o bigode fecha em ~205)
const segura = (qs, n) => [...qs, ...Array(Math.max(0, n - qs.length)).fill(qs.at(-1))];
mp4('gancho', corta(segura(seq(145, 209), precisa('v-gancho')).map((i) => q('jiggly', i)), precisa('v-gancho')), 'crop=540:960:505:30,scale=1080:1920:flags=neighbor');
// o VT do caso: o chute, a canção, a veia e o rabisco
// (v2: entra na pergunta do Raichu: do 118 ao 189 em 1x, o GOOOL, a canção e a veia; o rabisco a 0,5x, do 190 ao 213,
// com o bigode pronto em 205; o fim segura ~0,7 s sob a tarja)
mp4('jiggly', corta(segura([...seq(118, 189), ...lento(seq(190, 213), 0.5)], precisa('v-jig')).map((i) => q('jiggly', i)), precisa('v-jig')), VT(775, 510, 440));
// o Estádio nevando (a gravação do menu inteira, o logo e a quadra)
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', `${D}menu-raw.mp4`, '-frames:v', String(precisa('v-menu')), '-vf', 'crop=1080:1139:0:60,scale=736:776:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-crf', '16', '-threads', '2', `${D}menu.mp4`]);
// as 3 comemorações do VT do Machoke (1,5 s cada): o fogo do Charizard, os óculos do Squirtle e as moedas do Meowth
// (o concat precisa do mesmo tamanho: cada trecho vira um mp4 e o vt.mp4 junta)
const TRECHO = Math.round(((CLIPES['v-vt'].z - CLIPES['v-vt'].s) / 3) * 30);
export const VT_TRECHOS = [
    ['charizard', 140, [640, 380], 600], // o fogo sobe em 145
    ['squirtle', 158, [435, 355], 380], // os óculos escuros de 165 a 190 (o Squirtle de cima)
    ['meowth', 148, [370, 430], 460], // as moedas a partir de 148 (v2: depois do "Só o capitão..." sumir)
];
if (import.meta.url === `file://${process.argv[1]}`) {
    VT_TRECHOS.forEach(([p, a, [x, y], w], k) => mp4(`vt${k}`, seq(a, a + TRECHO + (k === 2 ? 10 : 0) - 1).map((i) => q(p, i)), VT(x, y, w)));
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', `${D}vt0.mp4`, '-i', `${D}vt1.mp4`, '-i', `${D}vt2.mp4`, '-filter_complex', '[0][1][2]concat=n=3:v=1', '-c:v', 'libx264', '-crf', '16', '-preset', 'medium', '-threads', '2', `${D}vt.mp4`]);
    // o Voltorb: do GOOOL à explosão e de volta ("Ele tá bem")
    // (v2: a quadra volta pro meio de campo no 326: a volta do Voltorb, do 300 ao 325, a 0,5x, e segura o resto)
mp4('voltorb', corta(segura([...seq(243, 299), ...lento(seq(300, 325), 0.5)], precisa('v-volt')).map((i) => q('voltorb', i)), precisa('v-volt')), VT(830, 650, 540));
    // o Slowpoke: o gol em 1x e a comemoração a 0,25x (os "..." e o "!" bem devagar), o pulo em 1x
    mp4('slowpoke', corta([...seq(150, 182), ...lento(seq(183, 229), 0.25), ...seq(230, 259)].map((i) => q('slowpoke', i)), precisa('v-slow')), VT(810, 664, 520));
    // a sinergia secreta: a quadra inteira na moldura larga (856 x 634), só na 2ª página da f9: do 121 (antes do SINERGIA
    // SECRETA, em 135, e depois do "QUE DEFESA!") até antes do "ELÁSTICO" (222)
    mp4('secreta', corta(seq(121, 220).map((i) => q('secreta', i)), precisa('v-secreta')), 'scale=856:634:flags=lanczos');
    // as imagens das cartelas (600 x 520)
    const still = (src, vf, out) => execFileSync('ffmpeg', ['-v', 'error', '-y', ...src, '-frames:v', '1', '-vf', vf, `${D}${out}`]);
    still(['-ss', '2', '-i', `${D}menu-raw.mp4`], 'crop=1080:936:0:100,scale=600:520:flags=lanczos', 'c1.png');
    still(['-i', q('secreta', 185)], 'crop=1384:1200:118:0,scale=600:520:flags=lanczos', 'c2.png');
    still(['-i', q('charizard', 160)], 'crop=900:780:180:0,scale=600:520:flags=lanczos', 'c3.png');
    still(['-ss', '4', '-i', `${D}versus-raw.mp4`], 'crop=860:745:110:380,scale=600:520:flags=lanczos', 'c4.png');
    console.log('cartelas: c1–c4.png');
}
