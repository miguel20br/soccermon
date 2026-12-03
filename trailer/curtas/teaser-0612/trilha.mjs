// Teaser 06/12 "Amanhã começa o Evento de Natal": a trilha (igual nas duas línguas). A Trenó do jogo (menu-natal-treno,
// a música da Home no Natal) sem emenda: das 5 batidas antes do refrão até o fim do "jingle bells, jingle bells, jingle
// all the way" (compassos 18 a 21); no compasso seguinte, o acorde final do teaser de Natal (Si♭ nos metais, tuba,
// sinos, prato e bumbo). Por cima, um efeito por momento: o presente tremendo, o papel rasgando, o brilho, a câmera
// chegando, o BOING do Ditto e as batidas do letreiro.
// Os instantes vêm de tempos.js (o mesmo do index.html).
//   (de trailer/curtas) ../../scripts/pesado.sh node teaser-0612/trilha.mjs   → midia/som/teaser-14.wav (−14 LUFS)
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { aparece, mola, plim, rasga, sobe, varrida } from '../../../scripts/musica/curtas.mjs';
import { bola } from '../../../scripts/musica/pecas/livre-ginasio.mjs';
import { I, SR, Song, writeWav } from '../../../scripts/musica/synth.mjs';

const T = (() => {
    const w = {};
    new Function('window', readFileSync(new URL('./tempos.js', import.meta.url), 'utf8'))(w);
    return w.TEMPOS;
})();
const { B } = T;
const FIM = T.fim;
const D = new URL('./midia/som/', import.meta.url).pathname;
const TMP = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'teaser0612-'));
const BAR = 4 * B;

/** Um trecho de mp3 (de `de` s, `dur` s) em float estéreo no SR do synth. */
const trecho = (arq, de, dur) => {
    const f = join(TMP, 'x.f32');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', `${de}`, '-t', `${dur}`, '-i', join(D, arq), '-f', 'f32le', '-ac', '2', '-ar', `${SR}`, f]);
    const buf = readFileSync(f);
    const n = buf.length / 8;
    const L = new Float32Array(n);
    const R = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        L[i] = buf.readFloatLE(i * 8);
        R[i] = buf.readFloatLE(i * 8 + 4);
    }
    return [L, R];
};
// o vídeo começa em 18 compassos menos R; a faixa toca direto até o fim do compasso 21 (+20 ms pro corte)
const treno = trecho('menu-natal-treno.mp3', 18 * BAR - T.R, T.fecho + 0.02);

// ---------- os efeitos ----------
const fx = new Song({ bpm: 120, bars: Math.ceil(FIM / 2) + 1, tail: 2 });
const N = (p, s, m = 0, d = 0, v = 1) => p.note(Math.round(s * 8 * 1000) / 1000, m, d, v);
const vr = fx.part('varrida', varrida, { drum: true, gain: 0.45, rev: 0.2 });
const ap = fx.part('aparece', aparece, { drum: true, gain: 0.35, rev: 0.1 });
const pl = fx.part('plim', plim, { drum: true, gain: 0.4, rev: 0.2 });
const bl = fx.part('bola', bola, { drum: true, gain: 0.35, rev: 0.05 });
const rs = fx.part('rasga', rasga, { drum: true, gain: 0.7, rev: 0.1 });
const sb = fx.part('sobe', sobe(T.R - T.treme[1]), { drum: true, gain: 0.22 });
const boingD = fx.part('boing-ditto', mola({ seg: 0.75, balanco: 12 }), { drum: true, gain: 0.75, rev: 0.15 });
const kk = fx.part('bumbo', I.kick, { drum: true, gain: 0.5 });
const tm = fx.part('tom', I.tom, { drum: true, gain: 0.35 });
const pr = fx.part('prato', I.crash, { drum: true, gain: 0.3 });
const sino = fx.part('sino', I.bell, { pan: 0.2, gain: 0.7, rev: 0.3 });
const tuba = fx.part('tuba', I.tuba, { gain: 0.45, corte: 1800 });
const metal = fx.part('metal', I.brass, { gain: 0.55, rev: 0.35 });

// 1 · o presente treme: um baque de caixa a cada batida, mais forte; o chiado sobe até o rasgo
T.treme.forEach((t, k) => {
    N(bl, t, 2 + k, 0, 0.35 + 0.15 * k);
    if (k === 3) N(bl, t + B / 2, 6, 0, 0.8);
});
N(sb, T.treme[1], 0, 0, 0.8);
// 2 · o papel rasga e a carta sobe (o estalo, os sinos em arpejo) e o brilho passa
N(rs, T.rasga - 0.03, 0, 0, 1);
N(ap, T.rasga + 0.05, 9, 0, 0.8);
[94, 98, 101, 106].forEach((m, k) => N(sino, T.rasga + 0.08 + 0.06 * k, m, 3, 0.35));
N(pl, T.brilho, 7, 0, 0.55);
// 3 · a câmera chega na cara e os olhos viram os do Ditto: BOING
N(vr, T.zoom - 0.05, 4, 0, 0.35);
N(boingD, T.olhos, 3, 0, 1);
// 4 · o letreiro, uma batida por linha, e o acorde final
N(kk, T.letreiro, 0, 0, 0.8);
N(tm, T.letreiro + 0.1, 0, 0, 0.5);
N(kk, T.evento, 0, 0, 0.7);
N(kk, T.data, 0, 0, 0.8);
N(pl, T.data, 2, 0, 0.45);
N(pl, T.site, 5, 0, 0.45);
for (const m of [58, 62, 65, 70]) N(metal, T.fecho, m, 6, 0.9);
N(tuba, T.fecho, 46, 6, 0.8);
for (const m of [82, 86, 89, 94]) N(sino, T.fecho, m, 6, 0.4);
N(pr, T.fecho, 0, 0, 0.7);
N(kk, T.fecho, 0, 0, 1);
const efeitos = fx.render();

// ---------- a mistura ----------
const n = Math.round(FIM * SR);
const mix = [new Float32Array(n), new Float32Array(n)];
const iF = Math.round(T.fecho * SR);
const X = Math.round(0.02 * SR); // o corte da Trenó no acorde (20 ms)
for (let i = 0; i < n; i++) {
    const t = i / SR;
    const ent = Math.min(1, t / 0.05);
    const fade = Math.min(1, (FIM - t) / 0.3);
    for (const c of [0, 1]) {
        const tr = i < iF + X ? (treno[c][i] ?? 0) * (i < iF ? 1 : 1 - (i - iF) / X) : 0;
        mix[c][i] = (tr * 0.85 * ent + (efeitos[c][i] ?? 0)) * fade;
    }
}
const cru = join(TMP, 'cru.wav');
writeWav(cru, mix);
const out = join(D, 'teaser-14.wav');
rmSync(out, { force: true });
const norm = join(TMP, 'norm.wav');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', cru, '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000', '-c:a', 'pcm_f32le', norm]);
// o loudnorm de uma passada erra ~1 LU num trecho curto: mede de novo e acerta o ganho pra cravar −14 LUFS
const medida = spawnSync('ffmpeg', ['-hide_banner', '-i', norm, '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
const lufs = Number(/Integrated loudness:\s+I:\s+(-?[\d.]+)/.exec(medida)?.[1] ?? -14);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', norm, '-af', `volume=${(-14 - lufs).toFixed(2)}dB,alimiter=limit=0.84:level=false`, '-c:a', 'pcm_s16le', out]);
rmSync(TMP, { recursive: true, force: true });
console.log(`ok: ${out}`);
