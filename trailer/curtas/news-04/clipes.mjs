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

const V2 = import.meta.url === `file://${process.argv[1]}` && !['v3', 'v4'].includes(process.argv[2]); // v3: os quadros gravados da v2 já foram apagados
const segura = (qs, n) => [...qs, ...Array(Math.max(0, n - qs.length)).fill(qs.at(-1))];
if (V2) {
// o gancho: a Jigglypuff e o Ekans rabiscado, em tela cheia (2x, pixel inteiro)
// (do 145 ao 209 e o último quadro segura 0,33 s: o rabisco começa em 188 e o bigode fecha em ~205)
mp4('gancho', corta(segura(seq(145, 209), precisa('v-gancho')).map((i) => q('jiggly', i)), precisa('v-gancho')), 'crop=540:960:505:30,scale=1080:1920:flags=neighbor');
// o VT do caso: o chute, a canção, a veia e o rabisco
// (v2: entra na pergunta do Raichu: do 118 ao 189 em 1x, o GOOOL, a canção e a veia; o rabisco a 0,5x, do 190 ao 213,
// com o bigode pronto em 205; o fim segura ~0,7 s sob a tarja)
mp4('jiggly', corta(segura([...seq(118, 189), ...lento(seq(190, 213), 0.5)], precisa('v-jig')).map((i) => q('jiggly', i)), precisa('v-jig')), VT(775, 510, 440));
// o Estádio nevando (a gravação do menu inteira, o logo e a quadra)
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', `${D}menu-raw.mp4`, '-frames:v', String(precisa('v-menu')), '-vf', 'crop=1080:1139:0:60,scale=736:776:flags=lanczos,format=yuv420p', '-c:v', 'libx264', '-crf', '16', '-threads', '2', `${D}menu.mp4`]);
}
// as 3 comemorações do VT do Machoke (1,5 s cada): o fogo do Charizard, os óculos do Squirtle e as moedas do Meowth
// (o concat precisa do mesmo tamanho: cada trecho vira um mp4 e o vt.mp4 junta)
const TRECHO = 32; // v2 (o v-vt saiu na v3)
export const VT_TRECHOS = [
    ['charizard', 140, [640, 380], 600], // o fogo sobe em 145
    ['squirtle', 158, [435, 355], 380], // os óculos escuros de 165 a 190 (o Squirtle de cima)
    ['meowth', 148, [370, 430], 460], // as moedas a partir de 148 (v2: depois do "Só o capitão..." sumir)
];
if (V2) {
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

// ===================== v3 (01/12): um VT por comemoração, o Slowpoke parado, o caso limpo e a faixa que para =====================
//   scripts/pesado.sh node trailer/curtas/news-03/clipes.mjs v3   → c-*.mp4, slow3, jiggly3, secreta3, t-menu/t-gorro, slowq/, efeitos.json
// Cada comemoração: [nome, 1º quadro gravado, centro do recorte, largura, quadro do efeito] (os quadros vistos nas folhas).
export const V3 = [
    ['charizard', 150, [630, 330], 600, 150], // o GOOOOL! some no 150; o fogo sobe do 141 ao 171
    ['meowth', 152, [380, 430], 460, 152], // as moedas do 147 ao 190
    ['cubone', 156, [450, 260], 460, 156], // o osso no ar (o GOOOOL! some no 150)
    ['kadabra', 132, [1340, 600], 420, 140], // o Kadabra fora do GOOOOL! (a câmera da quadra anda: ele fica à direita)
];
if (process.argv[2] === 'v3') {
    const { mkdirSync, readdirSync, rmSync } = await import('node:fs');
    const EF = {};
    const dur = (id) => CLIPES[id].z - CLIPES[id].s + SAIDA;
    const nq = (id) => Math.round(dur(id) * 30) + 2;
    const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-threads', '2', ...a]);
    for (const [nome, a, [x, y], w, efq] of V3) {
        mp4(`c-${nome}`, segura(seq(a, a + nq(`v-${nome}`) - 1).filter((i) => i < readdirSync(`${D}${nome}`).length), nq(`v-${nome}`)).map((i) => q(nome, i)), VT(x, y, w));
        EF[nome] = +((efq - a) / 30).toFixed(3);
    }
    // o Squirtle: o VT da v2 (os óculos descendo, sem texto) e o último quadro segura
    ff('-i', `${D}vt1.mp4`, '-vf', 'tpad=stop_mode=clone:stop_duration=2', '-t', String(dur('v-squirtle') + 0.1), '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', `${D}c-squirtle.mp4`);
    EF.squirtle = +((166 - 158) / 30).toFixed(3);
    // o gancho: do fim do GOOOOL! (0,75 s do gancho.mp4) em diante, o bigode pronto segura
    ff('-ss', '0.75', '-i', `${D}gancho.mp4`, '-vf', 'tpad=stop_mode=clone:stop_duration=2', '-t', '2.7', '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', `${D}gancho3.mp4`);
    // o Voltorb: o trecho do voltorb.mp4 em volta da explosão (o boom no quadro VOLT_BOOM do arquivo)
    const VOLT_DE = Number(process.env.VOLT_DE ?? 0.35);
    ff('-ss', String(VOLT_DE), '-i', `${D}voltorb.mp4`, '-t', String(dur('v-voltorb') + 0.1), '-vf', 'tpad=stop_mode=clone:stop_duration=2', '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', `${D}c-voltorb.mp4`);
    EF.voltorb = +(Number(process.env.VOLT_BOOM ?? 0.8) - VOLT_DE).toFixed(3); // a explosão: 0,8 s do voltorb.mp4
    // o Slowpoke: o gol (SLOW_GOL s do slowpoke.mp4) e depois os "..." parados num quadro só (SLOW_PARA s do arquivo)
    const SLOW_GOL = Number(process.env.SLOW_GOL ?? 1.6);
    const SLOW_PARA = Number(process.env.SLOW_PARA ?? 2.3);
    const gol = CLIPES['v-slow'];
    ff('-ss', String(SLOW_GOL), '-i', `${D}slowpoke.mp4`, '-t', String(SLOW_PARA - SLOW_GOL), '-vf', `tpad=stop_mode=clone:stop_duration=${(dur('v-slow') + 0.5).toFixed(2)}`, '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', `${D}slow3.mp4`);
    // os quadros do pulo atrasado, em loop no telão (o fim do slowpoke.mp4)
    rmSync(`${D}slowq`, { recursive: true, force: true });
    mkdirSync(`${D}slowq`);
    ff('-sseof', '-1.0', '-i', `${D}slowpoke.mp4`, '-vf', 'fps=30,scale=736:536:force_original_aspect_ratio=increase,crop=736:536', '-frames:v', '30', `${D}slowq/%04d.png`);
    readdirSync(`${D}slowq`).sort().forEach((f, k) => execFileSync('mv', [`${D}slowq/${f}`, `${D}slowq/${String(k).padStart(4, '0')}.png.tmp`]));
    readdirSync(`${D}slowq`).forEach((f) => execFileSync('mv', [`${D}slowq/${f}`, `${D}slowq/${f.replace('.tmp', '')}`]));
    // a Jigglypuff: o VT inteiro até o olhar (o resto é desenhado no index.html)
    const JIG_DE = Number(process.env.JIG_DE ?? 1.0);
    ff('-ss', String(JIG_DE), '-i', `${D}jiggly.mp4`, '-t', String(dur('v-jig') + 0.1), '-vf', 'crop=600:636:68:140,scale=736:776:flags=neighbor,tpad=stop_mode=clone:stop_duration=2', '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', `${D}jiggly3.mp4`);
    EF.jigglyCanta = Number(process.env.JIG_CANTA ?? 1.1) - JIG_DE;
    EF.jigglyDorme = Number(process.env.JIG_DORME ?? 1.8) - JIG_DE;
    EF.jigglyRabisco = Number(process.env.JIG_RAB ?? 2.8) - JIG_DE;
    // a faixa da sinergia secreta: roda SEC_PARA s e para no quadro com a faixa inteira (fica parada debaixo da fala)
    const SEC_DE = Number(process.env.SEC_DE ?? 1.2);
    const SEC_PARA = Number(process.env.SEC_PARA ?? 2.0);
    ff('-ss', String(SEC_DE), '-i', `${D}secreta.mp4`, '-t', String(SEC_PARA - SEC_DE), '-vf', `tpad=stop_mode=clone:stop_duration=${(dur('v-secreta') + 0.5).toFixed(2)}`, '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', `${D}secreta3.mp4`);
    // o telão: o menu nevando e o Estádio com o capitão de gorro (recortes da gravação do menu)
    ff('-ss', '2', '-i', `${D}menu-raw.mp4`, '-frames:v', '1', '-vf', process.env.T_MENU ?? 'crop=1080:787:0:110,scale=736:536:flags=lanczos', `${D}t-menu.png`);
    ff('-ss', '2', '-i', `${D}menu-raw.mp4`, '-frames:v', '1', '-vf', process.env.T_GORRO ?? 'crop=560:408:260:830,scale=736:536:flags=neighbor', `${D}t-gorro.png`);
    writeFileSync(`${D}efeitos.json`, JSON.stringify(EF, null, 1));
    console.log('v3:', EF);
}

// ===================== v4 (01/12): o Squirtle regravado limpo, de perto =====================
//   SQ_DIR=<quadros> scripts/pesado.sh node trailer/curtas/news-03/clipes.mjs v4   → c-squirtle.mp4 e o efeito no efeitos.json
// Os quadros vêm do capturar.mjs com SEM_TEXTO=1 (sem o GOOOOL! nem o aviso do golpe máximo). O recorte (276 x 290 da quadra
// em 4x, 2,7x na moldura) segue o Squirtle: o centro em cada quadro sai do rastro do triângulo e do anel vermelhos dele
// (SQ_X/SQ_Y, [quadro desde SQ_DE, px]); os óculos descem do alto do recorte e ele fica na pose.
export const SQ_DE = 126;
export const SQ_OCULOS = 146; // o quadro em que os óculos chegam no rosto
export const SQ_X = [[0, 379], [9, 361], [12, 363], [15, 406], [18, 479], [21, 474], [24, 433], [27, 431]];
export const SQ_Y = [[0, 369], [12, 368], [18, 350], [24, 338]]; // o centro do recorte: 85 px acima do anel (os óculos caem de cima)
if (process.argv[2] === 'v4') {
    const { readFileSync } = await import('node:fs');
    const SQ = process.env.SQ_DIR ?? `${D}squirtle`;
    const n = Math.round((CLIPES['v-squirtle'].z - CLIPES['v-squirtle'].s + SAIDA) * 30) + 2;
    // interpolação linear entre os pontos, na expressão do crop do ffmpeg (n = o quadro do clipe)
    const lerp = (kf) => kf.slice(1).reduceRight((acc, [n1, v1], k) => {
        const [n0, v0] = kf[k];
        return `if(lt(n\\,${n1})\\,${v0}+(${v1 - v0})*(n-${n0})/${n1 - n0}\\,${acc})`;
    }, String(kf.at(-1)[1]));
    mp4('c-squirtle', seq(SQ_DE, SQ_DE + n - 1).map((i) => `${SQ}/${String(i).padStart(4, '0')}.jpg`), `crop=276:290:${lerp(SQ_X)}-138:${lerp(SQ_Y)}-145,scale=736:776:flags=neighbor,setsar=1`);
    const EF = JSON.parse(readFileSync(`${D}efeitos.json`, 'utf8'));
    EF.squirtle = +((SQ_OCULOS - SQ_DE) / 30).toFixed(3);
    writeFileSync(`${D}efeitos.json`, JSON.stringify(EF, null, 1));
    console.log('v4: c-squirtle', n, 'quadros; óculos em', EF.squirtle, 's');
}
