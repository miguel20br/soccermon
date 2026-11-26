// Edição especial v6 (26/11/2026): a trilha nova, sem recapturar o vídeo. O Miguel não curtiu a "musiquinha de Natal" da
// v5 (os sininhos FM e o glockenspiel por cima da bancada: "tem um som irritante nela e nada natalino"). Fica:
//   0–4,5 s   o gancho e a vinheta C da bancada (especial-bancada.mjs) até o logo montar, sem sino, sininho nem
//             glockenspiel, e sem o baixo que puxava pro Mi♭ (a vinheta para no Mi♭maj7, o IV do Si♭: cai plagal no
//             verso, com a varrida do corte);
//   4,5–54 s  a Trenó (menu-natal-treno.mjs, Jingle Bells em funk, já aprovada no jogo) editada na partitura em 23
//             compassos inteiros a 111,5 BPM (era 112): o verso | o refrão | a decolagem (galope, chicote, Fá#7♭9) nos
//             8 líderes | o refrão meio tom acima no VEM AÍ;
//   54–56,4 s o pouso da Trenó na tela final: o SOC-CER-MON em Si com a torcida e um acorde de Si6 pra fechar.
// A banda abaixa com a mesma regra da bancada (abaixamento(): −3 dB com a caixa digitando, −2 dB debaixo das falas).
// Os efeitos de cena saem de uma faixa à parte (o rasgo do pacote, o clarão, o chiado do telão, as varridas, as moedas,
// os carimbos e a tuba do Magikarp), sem a música antiga.
//   scripts/pesado.sh node trailer/curtas/news-especial/trilha.mjs <pasta> [video-v5.mp4 <saida-sem-extensao>]
//   → <pasta>/especial-v6.wav (a trilha a −14,4 LUFS, como o especial-14.wav da v5) e, com o vídeo, o mp4 com a
//     imagem copiada e o áudio novo (trilha + midia/som/especial-voz.wav), passado pelo finalizar.sh (−14 LUFS e o
//     -celular de até 10 MB).
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import bancada, { abaixamento, chiado } from '../../../scripts/musica/pecas/especial-bancada.mjs';
import treno from '../../../scripts/musica/pecas/menu-natal-treno.mjs';
import { aparece, rasga, varrida } from '../../../scripts/musica/curtas.mjs';
import { I, mel, padChord, SR, Song, stabs, writeWav } from '../../../scripts/musica/synth.mjs';
import { editar } from '../musica.mjs';
import { LINHA } from './linha.mjs';

const { M, FIM, FALAS, VARRIDAS, CORTES } = LINHA;
const F = Object.fromEntries(FALAS.map((f) => [f.id, f]));
const VINHETA_ATE = M.abertura; // 4,5 s
const FADE = 0.4; // o data-fade-out da música no index.html
const ALVO = -14.4; // LUFS do especial-14.wav da v5 (a mesma relação com os blips)
// a Trenó (compassos da original): o verso (as 8 primeiras e a última, com a virada) | o refrão (1ª metade) | a
// decolagem | o refrão em Si (4) | o pouso com o SOC-CER-MON
const MAPA = [2, 3, 4, 5, 6, 7, 8, 9, 17, 18, 19, 20, 21, 22, 23, 24, 25, 36, 37, 38, 39, 40, 41, 54];
const BPM = (60 * 4 * (MAPA.length - 1)) / (M.final - VINHETA_ATE); // 23 compassos de 4,5 a 54 s: 111,5 BPM

const [OUT = '/tmp/soccermon-especial-v6', VIDEO, SAIDA] = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });

/** Constrói uma peça filtrando as notas: `deixa(nomeDaFaixa, linha)` = false descarta. */
function filtrada(peca, deixa) {
    const part0 = Song.prototype.part;
    Song.prototype.part = function (nome, ...a) {
        const p = part0.call(this, nome, ...a);
        const n = p.note;
        p.note = (t, ...b) => deixa(nome, t) && n(t, ...b);
        return p;
    };
    try {
        return peca();
    } finally {
        Song.prototype.part = part0;
    }
}

/** LUFS integrado de um trecho (s) de um par de canais em float, pelo ebur128 do ffmpeg. */
function lufs([L, R], de = 0, ate = L.length / SR) {
    const a = Math.round(de * SR);
    const z = Math.min(L.length, Math.round(ate * SR));
    const buf = Buffer.alloc((z - a) * 8);
    for (let i = a; i < z; i++) {
        buf.writeFloatLE(L[i], (i - a) * 8);
        buf.writeFloatLE(R[i], (i - a) * 8 + 4);
    }
    const arq = join(OUT, 'medida.f32');
    writeFileSync(arq, buf);
    const err = spawnSync('ffmpeg', ['-hide_banner', '-f', 'f32le', '-ar', `${SR}`, '-ac', '2', '-i', arq, '-af', 'ebur128', '-f', 'null', '-'], {
        encoding: 'utf8',
    }).stderr;
    return Number([...err.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].at(-1)[1]); // a última é o resumo
}

// ---------- 0–4,5 s: a vinheta da bancada, sem os sinos e sem nada que comece depois do corte ----------
const SEM = new Set(['sino', 'sininhos', 'glockenspiel', 'sinos']);
const linha = (s) => s * 8; // a bancada: 120 BPM, linha = 1/8 s
const vinheta = filtrada(bancada, (nome, t) => !SEM.has(nome) && t < linha(nome === 'baixo' ? 4.1 : VINHETA_ATE)).render();
// o rabo do Mi♭maj7 sai em 0,4 s debaixo do Fá7 da Trenó
for (let i = Math.round(VINHETA_ATE * SR); i < vinheta[0].length; i++) {
    const g = Math.max(0, 1 - (i / SR - VINHETA_ATE) / 0.4);
    vinheta[0][i] *= g;
    vinheta[1][i] *= g;
}

// ---------- 4,5–56,4 s: a Trenó editada ----------
Song.recording = true; // o bombeio lê os tempos do bumbo das notas gravadas (já no lugar novo do mapa)
const T = editar(treno, MAPA, BPM);
Song.recording = false;
{
    // o fecho na tela final (o acorde da bancada, em Si): prato, bumbo e o Si6 no naipe, no órgão e no baixo
    const P = Object.fromEntries(T.parts.map((p) => [p.name, p]));
    const b = 54; // o pouso, em compassos da original
    P.prato.note(b * 16 + 12, 0, 0, 1);
    P.bumbo.note(b * 16 + 12, 0, 0, 1);
    stabs(P.trombone, b, 'B6', [[12, 4]], { low: 51, n: 4, vel: 0.9 });
    padChord(P.orgao, b, 'B6', 8, { low: 54, n: 4, vel: 0.8, at: 12 });
    mel(P.trompete, b, ['r:12 B5:4'], { vel: 0.9 });
    P.baixo.note(b * 16 + 12, 35, 4, 0.95);
}
const trenoAudio = T.render();

// ---------- os efeitos de cena (a mesma paleta e os mesmos ganhos da bancada) ----------
const fx = new Song({ bpm: 120, bars: Math.ceil(FIM / 2) + 1, tail: 2.5 });
const N = (p, s, m = 0, d = 0, v = 1) => p.note(linha(s), m, d, v);
const rs = fx.part('rasga', rasga, { drum: true, gain: 0.6, pan: 0.1, rev: 0.12 });
const ap = fx.part('aparece', aparece, { drum: true, gain: 0.3, pan: -0.1, rev: 0.1 });
const ch = fx.part('chiado', chiado, { drum: true, gain: 0.3, pan: 0.05 }); // 0,45 na bancada: aqui cai junto da sacudida dos guizos do refrão
const vr = fx.part('varrida', varrida, { drum: true, gain: 0.5, rev: 0.2 });
const moeda = fx.part('moedas', I.coin, { drum: true, pan: 0.25, gain: 0.8, rev: 0.15 });
const kk = fx.part('bumbo', I.kick, { drum: true, gain: 0.42 });
const sn = fx.part('caixa', I.snare, { drum: true, gain: 0.45 });
const pr = fx.part('prato', I.crash, { drum: true, gain: 0.3 });
const tm = fx.part('tom', I.tom, { drum: true, gain: 0.3 });
const tuba = fx.part('tuba', I.tuba, { gain: 0.42, corte: 1800 });
N(pr, VINHETA_ATE, 0, 0, 0.55); // a 1ª manchete entra no corte (o prato e o bumbo da manchete da bancada)
N(kk, VINHETA_ATE, 0, 0, 0.9);
N(tm, M.ut, 3, 0, 0.4); // o adesivo TIME ULTIMATE carimba no telão
N(ap, M.clube, 3, 0, 0.8);
N(ch, M.bRua + 0.05, 0, 0, 1); // o telão chia e abre na Loja
N(rs, M.rasga, 0, 0, 1); // o 1º pacote rasga, o clarão e o Magikarp pousa
N(ap, M.karp1 - 0.1, 5, 0, 0.8);
N(kk, M.karp1, 0, 0, 0.8);
N(pr, M.karp1, 0, 0, 0.5);
N(rs, M.bKarp2, 0, 0, 0.9); // o 2º pacote, o 2º Magikarp e o carimbo REPETIDA
N(kk, M.karp2, 0, 0, 0.6);
N(kk, M.repetida, 0, 0, 1);
N(sn, M.repetida, 0, 0, 0.7);
N(pr, M.repetida, 0, 0, 0.4);
for (const [k, m] of [41, 40, 39, 38].entries()) N(tuba, M.outro + 0.1 + 0.15 * k, m, k === 3 ? 3 : 1.2, 0.5); // "uá-uá"
N(vr, M.fichas - 0.1, 5, 0, 0.5); // a carta voa e vira Fichas
for (let k = 0; k < 3; k++) N(moeda, M.fichas + 0.15 + 0.12 * k, 0, 0, 0.7);
for (const s of VARRIDAS) N(vr, s - 0.2, 0, 0, 0.9);
for (const s of CORTES) if (!VARRIDAS.includes(s) && s > VINHETA_ATE - 0.01) N(vr, s - 0.16, 5, 0, 0.3); // os da vinheta já estão nela
const efeitos = fx.render();

// ---------- a mistura: a Trenó no volume da bancada que ela substitui ----------
const ref = bancada().render();
const ganho = 10 ** ((lufs(ref, VINHETA_ATE, M.final) - lufs(trenoAudio, 0, M.final - VINHETA_ATE)) / 20);
const duck = abaixamento();
// "E tirei... outro Magikarp?!" (f10): a banda murcha 4 dB, como o trecho magro e cômico da bancada (e a tuba aparece)
const janela = (t, a, z, sobe, desce) => Math.min(1, Math.max(0, (t - a) / sobe)) * Math.min(1, Math.max(0, (z - t) / desce));
const murcha = (t) => 1 - (1 - 10 ** (-4 / 20)) * janela(t, F.f10.s, F.f11.s, 0.15, 0.3);
const n = Math.round(FIM * SR);
const mix = [new Float32Array(n), new Float32Array(n)];
const a0 = Math.round(VINHETA_ATE * SR);
for (let i = 0; i < n; i++) {
    const t = i / SR;
    const fade = Math.min(1, (FIM - t) / FADE);
    for (const c of [0, 1]) {
        const tr = i >= a0 && i - a0 < trenoAudio[c].length ? trenoAudio[c][i - a0] * ganho * murcha(t) : 0;
        const musica = ((vinheta[c][i] ?? 0) + tr) * duck(t);
        mix[c][i] = (musica + (efeitos[c][i] ?? 0)) * fade;
    }
}
const cru = join(OUT, 'especial-v6-cru.wav');
writeWav(cru, mix);
// −14,4 LUFS em 2 passadas (ganho linear), 48 kHz como o especial-14.wav
const med = spawnSync('ffmpeg', ['-hide_banner', '-i', cru, '-af', `loudnorm=I=${ALVO}:TP=-1:LRA=11:print_format=json`, '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
const m = JSON.parse(med.slice(med.lastIndexOf('{'), med.lastIndexOf('}') + 1));
const ln = `loudnorm=I=${ALVO}:TP=-1:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
const trilha = join(OUT, 'especial-v6.wav');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', cru, '-af', `${ln},aresample=48000`, '-c:a', 'pcm_s16le', trilha]);
console.log(`trilha: ${trilha} (Trenó ×${ganho.toFixed(3)}, ${BPM.toFixed(2)} BPM, medido ${m.input_i} LUFS → ${ALVO})`);

if (VIDEO && SAIDA) {
    // a imagem da v5 copiada; o áudio como o HyperFrames soma: trilha + blips, 1 pra 1
    const voz = new URL('./midia/som/especial-voz.wav', import.meta.url).pathname;
    const mkv = join(OUT, 'especial-v6-render.mkv');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-threads', '2', '-i', VIDEO, '-i', trilha, '-i', voz, '-filter_complex', '[2]aresample=48000[v];[1][v]amix=inputs=2:normalize=0:duration=first[a]', '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'pcm_s16le', '-t', `${FIM}`, mkv]);
    execFileSync(new URL('../finalizar.sh', import.meta.url).pathname, [mkv, SAIDA], { stdio: 'inherit' });
}
