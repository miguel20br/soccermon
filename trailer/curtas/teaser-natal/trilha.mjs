// Teaser de Natal v2 ("Quem acendeu o Natal?"): a trilha. 0 a 2,45 s a Só o balanço (a música de menu de sempre),
// que some enquanto o Pikachu junta o choque; no ZAP (2,9 s) entra a Trenó no 1 do refrão (compasso 18 da faixa,
// "jingle bells, jingle bells, jingle all the way", 4 compassos) e emenda nos 2 últimos do refrão (32–33, "one-horse
// open sleigh", que pousa na tônica, Si♭) bem na foto do Pikachu; na batida seguinte o acorde final (Si♭ nos metais,
// sinos, prato e bumbo) fecha e soa até o fim. Por cima, um efeito curto por momento (ZAP, BOINGs, sinos, o clique).
// Os instantes são os do cena.js (window.TEMPOS): mude os dois juntos.
//   scripts/pesado.sh node trailer/curtas/teaser-natal/trilha.mjs   → midia/som/teaser.wav
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { aparece, mola, pika, plim, sobe, transforma, varrida } from '../../../scripts/musica/curtas.mjs';
import { bola, som } from '../../../scripts/musica/pecas/livre-ginasio.mjs';
import { I, SR, Song, writeWav } from '../../../scripts/musica/synth.mjs';

const TAU = Math.PI * 2;
const B = 60 / 112;
const Z = 2.9;
const b = (k) => Z + k * B;
const T = {
    gorroPk: 1.45, ideia: 2.15, carga: 2.45, zap: Z, tranco: b(1), gorros: [b(4), b(5), b(6), b(8)], ditto: b(9),
    concentra: b(10.5), arvore: b(12), boing: b(13), ciume: b(14), pose: b(15), clic: b(16), logo: b(18), fim: b(20), fecho: b(24),
};
const FIM = 16.8;
const D = new URL('./midia/som/', import.meta.url).pathname;
const TMP = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'teaser-'));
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
const balanco = trecho('menu-balanco.mp3', 4.8, T.carga + 0.5);
// a Trenó: refrão 1–4 (compassos 18–21) e 15–16 (32–33), com 20 ms a mais em cada ponta pra emenda cruzada
const trenoA = trecho('menu-natal-treno.mp3', 18 * BAR, 4 * BAR + 0.02);
const trenoB = trecho('menu-natal-treno.mp3', 32 * BAR - 0.02, 2 * BAR + 0.04);

// ---------- os efeitos ----------
/** O ZAP: o zumbido elétrico (serra grave que cai) picotado pelo estalo (ruído em degraus) e o estouro do começo. */
const zap = som(
    0.55,
    (_p, r) => {
        let ph = 0;
        let h = 0;
        let n = 0;
        return (t) => {
            if (n-- <= 0) {
                h = r() * 2 - 1;
                n = Math.floor(r() * 60) + 4;
            }
            ph += (90 + 140 * Math.exp(-t / 0.06)) / SR;
            const serra = (ph % 1) * 2 - 1;
            const pica = Math.sin(TAU * 34 * t) > -0.2 ? 1 : 0.25;
            const env = Math.min(1, t / 0.002) * Math.exp(-t / 0.2);
            return (0.75 * h * pica + 0.55 * serra * (0.5 + 0.5 * pica)) * env + (r() * 2 - 1) * Math.exp(-t / 0.012);
        };
    },
    { pk: 0.6, corte: 7500 },
);
/** As faíscas juntando: estalinhos cada vez mais juntos. */
const faiscas = som(
    0.45,
    (_p, r) => {
        let prox = 0.05;
        let ult = -1;
        return (t) => {
            if (t >= prox) {
                ult = t;
                prox = t + 0.07 * (1 - t / 0.5) + 0.01 + r() * 0.02;
            }
            const u = t - ult;
            return ult < 0 ? 0 : (r() * 2 - 1) * Math.exp(-u / 0.004) * (0.4 + t);
        };
    },
    { pk: 0.5, corte: 9000 },
);
/** O clique da câmera: dois estalos secos (o obturador abre e fecha). */
const clique = som(0.12, (_p, r) => (t) => (r() * 2 - 1) * (Math.exp(-t / 0.004) + (t > 0.055 ? 0.8 * Math.exp(-(t - 0.055) / 0.006) : 0)), { pk: 0.5, corte: 8000 });

const fx = new Song({ bpm: 120, bars: Math.ceil(FIM / 2) + 1, tail: 2 });
const N = (p, s, m = 0, d = 0, v = 1) => p.note(Math.round(s * 8 * 1000) / 1000, m, d, v);
const vr = fx.part('varrida', varrida, { drum: true, gain: 0.45, rev: 0.2 });
const ap = fx.part('aparece', aparece, { drum: true, gain: 0.35, rev: 0.1 });
const pl = fx.part('plim', plim, { drum: true, gain: 0.4, rev: 0.2 });
const bl = fx.part('bola', bola, { drum: true, gain: 0.35, rev: 0.05 });
const zp = fx.part('zap', zap, { drum: true, gain: 0.75, rev: 0.12 });
const fs = fx.part('faiscas', faiscas, { drum: true, gain: 0.3 });
const sb = fx.part('sobe', sobe(0.45), { drum: true, gain: 0.3 });
const tf = fx.part('transforma', transforma, { drum: true, gain: 0.45, rev: 0.15 });
const ck = fx.part('clique', clique, { drum: true, gain: 0.5, rev: 0.1 });
const boing = fx.part('boing', mola({ seg: 0.5, balanco: 14 }), { drum: true, gain: 0.5, rev: 0.1 });
const boingG = fx.part('boing-grave', mola({ seg: 0.7, desce: 5, balanco: 8 }), { drum: true, gain: 0.6, rev: 0.1 });
const boingD = fx.part('boing-ditto', mola({ seg: 0.75, balanco: 12 }), { drum: true, gain: 0.75, rev: 0.15 });
const kk = fx.part('bumbo', I.kick, { drum: true, gain: 0.5 });
const tm = fx.part('tom', I.tom, { drum: true, gain: 0.35 });
const pr = fx.part('prato', I.crash, { drum: true, gain: 0.3 });
const sino = fx.part('sino', I.bell, { pan: 0.2, gain: 0.7, rev: 0.3 });
const tuba = fx.part('tuba', I.tuba, { gain: 0.45, corte: 1800 });
const metal = fx.part('metal', I.brass, { gain: 0.55, rev: 0.35 });
const voz = fx.part('pika', pika, { gain: 0.4, rev: 0.12 });

// 1 · a embaixadinha (a bola no pé) e o gorro que cai no Pikachu
for (const t of [0.1, 0.6, 1.1]) N(bl, t, 7, 0, 0.6);
N(bl, 1.6, 4, 0, 0.5);
N(bl, 1.95, 4, 0, 0.3);
N(vr, T.gorroPk - 0.42, 6, 0, 0.35);
N(boing, T.gorroPk, 12, 0, 0.8);
N(pl, T.ideia, 7, 0, 0.5);
// junta o choque e o ZAP; as luzes acendem correndo (arpejo de sino) e o telão dá o tranco (a neve despenca)
N(sb, T.carga, 0, 0, 0.8);
N(fs, T.carga, 0, 0, 0.9);
N(zp, T.zap, 0, 0, 1);
[82, 86, 89, 94, 98, 101].forEach((m, k) => N(sino, T.zap + 0.06 + 0.06 * k, m, 2, 0.3 + 0.04 * k));
N(tm, T.tranco, -6, 0, 0.8);
N(kk, T.tranco, 0, 0, 0.6);
N(vr, T.tranco + 0.05, -2, 0, 0.35);
[106, 101, 98, 94, 89].forEach((m, k) => N(sino, T.tranco + 0.15 + 0.09 * k, m, 2, 0.25));
// 2 · a chuva de gorros: o assobio da queda e o BOING no encaixe; o do Magikarp abafado (lá dentro), o do Snorlax grave
// com o ronco da tuba
T.gorros.forEach((t, k) => {
    N(vr, t - 0.42, 6, 0, 0.3);
    if (k === 3) {
        N(boingG, t, 0, 0, 1);
        N(tuba, t + 0.25, 31, 6, 0.55);
    } else if (k === 2) {
        N(boingG, t, 7, 0, 0.8);
        N(tm, t, -2, 0, 0.7);
        for (let j = 0; j < 3; j++) N(tm, t + 0.3 + j * B + 0.12, 3, 0, 0.35);
    } else N(boing, t, [10, 15][k], 0, 0.9);
});
// 3 · o Ditto: transforma, vira árvore (o estalo e os sinos), todos olham e o BOING dele
N(tf, T.arvore - 0.5, 0, 0, 0.9);
N(ap, T.arvore, 9, 0, 0.8);
[94, 98, 101, 106].forEach((m, k) => N(sino, T.arvore + 0.04 + 0.05 * k, m, 3, 0.35));
N(boingD, T.boing, 3, 0, 1);
// 4 · o Pikachu com ciúme: o pulo, o "pi-KA" na pose e o clique da foto
N(vr, T.ciume + 0.05, 8, 0, 0.4);
N(tm, T.ciume + 0.58, 2, 0, 0.6);
N(voz, T.pose, 79, 1, 0.9);
N(voz, T.pose + 0.16, 84, 2, 1);
N(ck, T.clic, 0, 0, 1);
// 5 · o gorrinho no logo e a cartela
N(vr, T.logo - 0.42, 4, 0, 0.4);
N(ap, T.logo, 7, 0, 0.9);
[94, 98, 101, 106].forEach((m, k) => N(sino, T.logo + 0.05 + 0.06 * k, m, 2, 0.3));
N(kk, T.fim, 0, 0, 0.8);
N(tm, T.fim + 0.1, 0, 0, 0.5);
N(kk, T.fim + B, 0, 0, 0.8);
N(pl, T.fim + 2 * B, 2, 0, 0.5);
N(pl, T.fim + 3 * B, 5, 0, 0.45);
// o acorde final: Si♭ nos metais, a tuba embaixo, os sinos em cima, prato e bumbo
for (const m of [58, 62, 65, 70]) N(metal, T.fecho, m, 6, 0.9);
N(tuba, T.fecho, 46, 6, 0.8);
for (const m of [82, 86, 89, 94]) N(sino, T.fecho, m, 6, 0.4);
N(pr, T.fecho, 0, 0, 0.7);
N(kk, T.fecho, 0, 0, 1);
const efeitos = fx.render();

// ---------- a mistura ----------
const n = Math.round(FIM * SR);
const mix = [new Float32Array(n), new Float32Array(n)];
const iA = Math.round(T.zap * SR);
const iB = Math.round(T.clic * SR) - Math.round(0.02 * SR);
const iF = Math.round(T.fecho * SR);
const X = Math.round(0.02 * SR); // emenda cruzada de 20 ms
for (let i = 0; i < n; i++) {
    const t = i / SR;
    const gb = t < T.carga ? 1 : Math.max(0, 1 - (t - T.carga) / 0.4);
    const fade = Math.min(1, (FIM - t) / 0.3);
    for (const c of [0, 1]) {
        let tr = 0;
        if (i >= iA && i < iB + X) tr += (trenoA[c][i - iA] ?? 0) * Math.min(1, (i - iA) / 40) * (i < iB ? 1 : 1 - (i - iB) / X);
        if (i >= iB && i < iF + X) tr += (trenoB[c][i - iB] ?? 0) * (i < iB + X ? (i - iB) / X : 1) * (i < iF ? 1 : 1 - (i - iF) / X);
        mix[c][i] = ((balanco[c][i] ?? 0) * gb * 0.9 + tr * 0.85 + (efeitos[c][i] ?? 0)) * fade;
    }
}
const cru = join(TMP, 'cru.wav');
writeWav(cru, mix);
const out = join(D, 'teaser.wav');
rmSync(out, { force: true });
const norm = join(TMP, 'norm.wav');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', cru, '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000', '-c:a', 'pcm_f32le', norm]);
// o loudnorm de uma passada erra ~1 LU num trecho curto: mede de novo e acerta o ganho pra cravar −14 LUFS
const medida = spawnSync('ffmpeg', ['-hide_banner', '-i', norm, '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
const lufs = Number(/Integrated loudness:\s+I:\s+(-?[\d.]+)/.exec(medida)?.[1] ?? -14);
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', norm, '-af', `volume=${(-14 - lufs).toFixed(2)}dB,alimiter=limit=0.84:level=false`, '-c:a', 'pcm_s16le', out]);
rmSync(TMP, { recursive: true, force: true });
console.log(`ok: ${out}`);
