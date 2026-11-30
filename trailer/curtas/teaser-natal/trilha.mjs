// Teaser de Natal (rascunho): a trilha. 0 a 2,45 s a Só o balanço (a música de menu de sempre) do começo do loop; o
// cordão desce e ela some; em 2,9 s entra a Trenó (a de menu do Natal) no 1 do refrão (compasso 18, o "Jingle Bells"),
// junto com as luzes. Por cima, um efeito curto por batida (o fio, as luzes, a neve, um BOING por gorro, o logo, a cartela).
// Os instantes são os do index.html (window.TEMPOS): mude os dois juntos.
//   scripts/pesado.sh node trailer/curtas/teaser-natal/trilha.mjs   → midia/som/teaser.wav
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { aparece, mola, plim, varrida } from '../../../scripts/musica/curtas.mjs';
import { I, SR, Song, writeWav } from '../../../scripts/musica/synth.mjs';

const B = 60 / 112;
const T = { cai: 2.45, treno: 2.9, neve: 2.9 + 2 * B, gorros: [5, 6, 7, 8].map((k) => 2.9 + k * B), logo: 2.9 + 11 * B, fim: 2.9 + 13 * B };
const FIM = 13.62;
const D = new URL('./midia/som/', import.meta.url).pathname;
const TMP = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'teaser-'));

/** Um trecho de mp3 (de `de` s, `dur` s) em float estéreo no SR do synth. */
const trecho = (arq, de, dur) => {
    const f = join(TMP, 'x.f32');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-ss', `${de}`, '-t', `${dur}`, '-i', join(D, arq), '-f', 'f32le', '-ac', '2', '-ar', `${SR}`, f]);
    const b = readFileSync(f);
    const n = b.length / 8;
    const L = new Float32Array(n);
    const R = new Float32Array(n);
    for (let i = 0; i < n; i++) {
        L[i] = b.readFloatLE(i * 8);
        R[i] = b.readFloatLE(i * 8 + 4);
    }
    return [L, R];
};
const balanco = trecho('menu-balanco.mp3', 4.8, T.cai + 0.3);
const treno = trecho('menu-natal-treno.mp3', 18 * 4 * B, FIM - T.treno + 0.1);

// ---------- os efeitos ----------
const fx = new Song({ bpm: 120, bars: Math.ceil(FIM / 2) + 1, tail: 2 });
const N = (p, s, m = 0, d = 0, v = 1) => p.note(s * 8, m, d, v);
const vr = fx.part('varrida', varrida, { drum: true, gain: 0.5, rev: 0.2 });
const ap = fx.part('aparece', aparece, { drum: true, gain: 0.35, rev: 0.1 });
const pl = fx.part('plim', plim, { drum: true, gain: 0.45, rev: 0.2 });
const boing = fx.part('boing', mola({ seg: 0.5, balanco: 14 }), { drum: true, gain: 0.55, rev: 0.1 });
const boingG = fx.part('boing-grave', mola({ seg: 0.7, desce: 5, balanco: 8 }), { drum: true, gain: 0.6, rev: 0.1 });
const kk = fx.part('bumbo', I.kick, { drum: true, gain: 0.5 });
const tm = fx.part('tom', I.tom, { drum: true, gain: 0.35 });
const pr = fx.part('prato', I.crash, { drum: true, gain: 0.3 });
const sino = fx.part('sino', I.bell, { pan: 0.2, gain: 0.7, rev: 0.3 });
const tuba = fx.part('tuba', I.tuba, { gain: 0.45, corte: 1800 });
// o fio desce e quica
N(vr, T.cai - 0.05, 0, 0, 0.9);
N(tm, T.cai + 0.38, -4, 0, 0.7);
// as luzes acendem correndo: um arpejo de sino subindo
[82, 86, 89, 94, 98, 101].forEach((m, k) => N(sino, T.treno + 0.05 * k, m, 2, 0.35 + 0.04 * k));
// a neve: brilho descendo, devagar
[106, 101, 98, 94, 89].forEach((m, k) => N(sino, T.neve + 0.09 * k, m, 2, 0.28));
// os gorros: o assobio da queda e o BOING no encaixe (o do Snorlax grave, com o ronco da tuba)
T.gorros.forEach((t, k) => {
    N(vr, t - 0.42, 6, 0, 0.35);
    if (k < 3) N(boing, t, [10, 15, 12][k], 0, 0.9);
    else {
        N(boingG, t, 0, 0, 1);
        N(tuba, t + 0.25, 31, 6, 0.55);
    }
});
// o gorrinho no logo
N(vr, T.logo - 0.42, 4, 0, 0.4);
N(ap, T.logo, 7, 0, 0.9);
[94, 98, 101, 106].forEach((m, k) => N(sino, T.logo + 0.05 + 0.06 * k, m, 2, 0.32));
// a cartela: o prato no 1, o HOJE, o ÀS 18H com bumbo, NATAL e o site com plim
N(pr, T.fim, 0, 0, 0.6);
N(kk, T.fim, 0, 0, 0.9);
N(tm, T.fim + 0.1, 0, 0, 0.6);
N(kk, T.fim + B, 0, 0, 0.9);
N(pr, T.fim + B, 0, 0, 0.4);
N(pl, T.fim + 3 * B, 2, 0, 0.6);
N(pl, T.fim + 4 * B, 5, 0, 0.5);
const efeitos = fx.render();

// ---------- a mistura ----------
const n = Math.round(FIM * SR);
const mix = [new Float32Array(n), new Float32Array(n)];
const a0 = Math.round(T.treno * SR);
for (let i = 0; i < n; i++) {
    const t = i / SR;
    const fade = Math.min(1, (FIM - t) / 0.6);
    // a Só o balanço some em 0,3 s enquanto o fio desce
    const gb = t < T.cai ? 1 : Math.max(0, 1 - (t - T.cai) / 0.3);
    for (const c of [0, 1]) {
        const ba = (balanco[c][i] ?? 0) * gb * 0.9;
        const tr = i >= a0 ? (treno[c][i - a0] ?? 0) * Math.min(1, (t - T.treno) / 0.02) : 0;
        mix[c][i] = (ba + tr * 0.85 + (efeitos[c][i] ?? 0)) * fade;
    }
}
const cru = join(TMP, 'cru.wav');
writeWav(cru, mix);
const out = join(D, 'teaser.wav');
rmSync(out, { force: true });
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', cru, '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000', '-c:a', 'pcm_s16le', out]);
rmSync(TMP, { recursive: true, force: true });
console.log(`ok: ${out}`);
