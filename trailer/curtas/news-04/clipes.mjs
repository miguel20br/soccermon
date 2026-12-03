// News #4: monta, dos quadros do capturar.mjs (CAP=<pasta>), os clipes e as imagens que o index.html usa (midia/n4/):
//   gancho.mp4 (o pacote do draft abre e a câmera chega na carta do Pikachu de Natal com os olhinhos do Ditto, 1080x1920),
//   snorlax.mp4 (o VT na moldura: o chute do Snorlax de gorro e a comemoração dormindo de gorro, um corte no meio),
//   e as telas do telão (736x538): natal/NNNN.jpg (o pacote do draft com a carta de Natal), desafio/NNNN.jpg (a barra do
//   Desafio subindo), duelo.jpg, clube.jpg, disfarce.jpg e ditto.jpg (a carta antes e depois do toque).
//   CAP=<pasta> scripts/pesado.sh node trailer/curtas/news-04/clipes.mjs
// Os quadros de cada trecho foram escolhidos nas folhas numeradas das gravações.
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { CLIPES, SAIDA } from './linha.mjs';

const sharp = createRequire(import.meta.url)('sharp');

const CAP = process.env.CAP;
// N4=n4-en: a pasta de saída (o midia/n4 é um link pra n4-pt ou n4-en, trocado antes de cada render, como a voz)
const D = new URL(`./midia/${process.env.N4 ?? 'n4'}/`, import.meta.url).pathname;
mkdirSync(D, { recursive: true });
const ff = (...a) => execFileSync('ffmpeg', ['-v', 'error', '-y', '-threads', '2', ...a]);
const dur = (id) => CLIPES[id].z - CLIPES[id].s + SAIDA;
const TELAO = 'scale=736:538:flags=lanczos';
// o pedaço das 3 cartas do draft (gravado em 4x: 1620 x 2880), na proporção do telão
const CARTAS = `crop=1620:1184:0:1320,${TELAO}`;

// o gancho: do quadro 2 (o pacote aparece no 3), a tela inteira; do 33 ao 60 a câmera chega na carta do meio (z 1 → 2,2,
// devagar no começo e no fim) e segura. Cada quadro recortado e reduzido no sharp (o zoompan do ffmpeg tremia no zoom)
{
    const n = Math.round(dur('v-gancho') * 30) + 2;
    const tmp = `${D}gancho-q`;
    rmSync(tmp, { recursive: true, force: true });
    mkdirSync(tmp);
    const [CX, CY] = [810, 1940]; // o meio da carta do Pikachu (com o selo NOVO e o Escalar), no quadro gravado em 4x
    for (let k = 0; k < n; k++) {
        const u = Math.min(1, Math.max(0, (k - 31) / 27));
        const z = 1 + 1.2 * (0.5 - 0.5 * Math.cos(Math.PI * u));
        const w = 1620 / z;
        const h = 2880 / z;
        const x = Math.max(0, Math.min(1620 - w, CX - w / 2));
        const y = Math.max(0, Math.min(2880 - h, CY - h / 2));
        await sharp(`${CAP}/gancho/${String(k + 2).padStart(4, '0')}.jpg`)
            .extract({ left: Math.round(x), top: Math.round(y), width: Math.round(w), height: Math.round(h) })
            .resize(1080, 1920, { kernel: 'lanczos3' })
            .png({ compressionLevel: 1 })
            .toFile(`${tmp}/${String(k).padStart(4, '0')}.png`);
    }
    ff('-framerate', '30', '-i', `${tmp}/%04d.png`, '-vf', 'format=yuv420p', '-c:v', 'libx264', '-crf', '16', '-preset', 'medium', `${D}gancho.mp4`);
    rmSync(tmp, { recursive: true });
}
// o Snorlax: o chute (52 a 91) e, num corte, ele deitado dormindo de gorro (140 a 183); o último quadro segura
{
    const lista = `${D}snorlax.txt`;
    const q = (i) => `${CAP}/snorlax/${String(i).padStart(4, '0')}.jpg`;
    const A = Array.from({ length: 40 }, (_, k) => 52 + k);
    const B = Array.from({ length: 44 }, (_, k) => 140 + k);
    // cada trecho com o seu recorte (560 x 590 da quadra em 4x, na moldura 736 x 776)
    const parte = (qs, cx, cy, nome) => {
        const l = `${D}${nome}.txt`;
        writeFileSync(l, `${qs.map((i) => `file '${q(i)}'\nduration ${1 / 30}`).join('\n')}\nfile '${q(qs.at(-1))}'\n`);
        ff('-f', 'concat', '-safe', '0', '-i', l, '-vf', `crop=560:590:${cx - 280}:${cy - 295},scale=736:776:flags=neighbor,setsar=1,fps=30,format=yuv420p`, '-c:v', 'libx264', '-crf', '16', `${D}${nome}.mp4`);
        rmSync(l);
    };
    parte(A, 760, 860, 'sn-a');
    parte(B, 640, 880, 'sn-b');
    ff('-i', `${D}sn-a.mp4`, '-i', `${D}sn-b.mp4`, '-filter_complex', `[0][1]concat=n=2:v=1,tpad=stop_mode=clone:stop_duration=2`, '-t', String(dur('v-snorlax') + 0.1), '-c:v', 'libx264', '-crf', '16', '-pix_fmt', 'yuv420p', `${D}snorlax.mp4`);
    rmSync(`${D}sn-a.mp4`);
    rmSync(`${D}sn-b.mp4`);
    rmSync(lista, { force: true });
}
// o telão: as sequências (renumeradas do 0) e os quadros parados
const seq = (pasta, de, ate, vf, ext = 'jpg') => {
    rmSync(`${D}${pasta}`, { recursive: true, force: true });
    mkdirSync(`${D}${pasta}`);
    ff('-start_number', String(de), '-framerate', '30', '-i', `${CAP}/${pasta}/%04d.${ext}`, '-frames:v', String(ate - de + 1), '-vf', vf, '-q:v', '3', '-start_number', '0', `${D}${pasta}/%04d.jpg`);
};
seq('natal', 9, 50, CARTAS);
seq('desafio', 0, 44, `crop=974:710:53:533,${TELAO}`, 'png'); // a contagem, a barra e os degraus 1 e 2
const still = (src, vf, out) => ff('-i', src, '-frames:v', '1', '-vf', vf, '-q:v', '2', `${D}${out}`);
still(`${CAP}/duelo/0000.png`, `crop=1080:789:0:1000,${TELAO}`, 'duelo.jpg');
still(`${CAP}/clube/0000.png`, `crop=1080:789:0:347,${TELAO}`, 'clube.jpg');
still(`${CAP}/snorlax/0112.jpg`, `crop=740:540:170:590,${TELAO}`, 'snor.jpg'); // o Snorlax de gorro logo depois do gol, de frente
still(`${CAP}/revelado/0044.jpg`, CARTAS, 'disfarce.jpg');
still(`${CAP}/revelado/0074.jpg`, CARTAS, 'ditto.jpg');
console.log('clipes: gancho.mp4, snorlax.mp4, natal/ e desafio/ (telão), duelo, clube, disfarce e ditto');
