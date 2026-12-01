// Vestiário do Pallet FC, ep. 3 "Amigo secreto": a trilha inteira, já mixada (igual nas duas línguas).
//   - a MÚSICA: o funk do Vestiário em Fá (o groove da livre-bolas) com os guizos e os sinos de Natal; abre com o TEMA
//     do Vestiário e fecha com SOC-CER-MON e o "tan-tan-TAAN". 120 BPM, compasso = 2 s, na linha do tempo do vídeo.
//     Ela PARA nos talking heads, no grilo do Slowpoke e na roda vazia (corte seco de 15 ms, sem rabo de reverb);
//   - os EFEITOS por cima (BOING, plim, rufar, fungada, grilo, fogo, ronco…) e as vozes (os cries do jogo, som/);
//   - o ZUMBIDO da sala (ruído marrom e 120 Hz baixinhos) onde a música para;
//   - no último talking head do Psyduck, o caos lá atrás, abafado (passa-baixa), como o fundo desfocado.
// Os instantes vêm de tempos.js (o mesmo do index.html).
//   (de trailer/curtas) ../../scripts/pesado.sh node vestiario-amigo/trilha.mjs   → midia/som/amigo-14.wav (−14 LUFS)
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fogo, kazoo, mola, plim, transforma, varrida } from '../../../scripts/musica/curtas.mjs';
import { bola, k12, ronco, som } from '../../../scripts/musica/pecas/livre-ginasio.mjs';
import { TEMA, toalha } from '../../../scripts/musica/pecas/livre-foto.mjs';
import { bass, drum, I, ins, MAJOR, mel, SR, Song, stabs, thirdBelow, writeWav } from '../../../scripts/musica/synth.mjs';

const T = (() => {
    const w = {};
    new Function('window', readFileSync(new URL('./tempos.js', import.meta.url), 'utf8'))(w);
    return w.TEMPOS;
})();
const FIM = T.fim;
const AQUI = new URL('./', import.meta.url).pathname;
const OUT = join(AQUI, 'midia/som/amigo-14.wav');
const TMP = mkdtempSync(join(process.env.TMPDIR ?? tmpdir(), 'amigo-'));
const TAU = Math.PI * 2;

// ---------- os sons novos ----------
/** A fungada: duas puxadas de ar pelo nariz (ruído num passa-faixa que sobe), a segunda mais longa. */
const funga = som(
    0.55,
    (_p, r) => {
        let a = 0;
        let b = 0;
        return (t) => {
            const n = r() * 2 - 1;
            a += 0.35 * (n - a);
            b += 0.06 * (a - b);
            const hp = a - b;
            const s1 = t < 0.13 ? Math.sin((Math.PI * t) / 0.13) ** 2 : 0;
            const s2 = t > 0.2 && t < 0.5 ? Math.sin((Math.PI * (t - 0.2)) / 0.3) ** 1.5 * (t < 0.42 ? 1 : 1 - (t - 0.42) / 0.08) : 0;
            return hp * (0.7 * s1 + s2);
        };
    },
    { pk: 0.45, corte: 7000 },
);
/** O grilo: 3 pulsinhos de 4,6 kHz a cada chilreio. */
const grilo = som(
    0.12,
    () => (t) => {
        const k = Math.floor(t / 0.028);
        const u = t - k * 0.028;
        return k < 3 && u < 0.016 ? Math.sin(TAU * 4600 * t) * Math.sin((Math.PI * u) / 0.016) : 0;
    },
    { pk: 0.4 },
);
/** A fanfarra "ta-dá" sem metais pesados: um estalo de prato curto (pro "!"). */
const estalo = som(0.25, (_p, r) => (t) => (r() * 2 - 1) * Math.exp(-t / 0.05), { pk: 0.35, corte: 9000 });
/** O choque do Pikachu (o caos atrás): o zumbido picotado. */
const choque = som(
    0.4,
    (_p, r) => {
        let ph = 0;
        let h = 0;
        let n = 0;
        return (t) => {
            if (n-- <= 0) {
                h = r() * 2 - 1;
                n = Math.floor(r() * 60) + 4;
            }
            ph += (110 + 160 * Math.exp(-t / 0.06)) / SR;
            const env = Math.min(1, t / 0.003) * Math.exp(-t / 0.15);
            return (0.7 * h + 0.5 * (((ph % 1) * 2) - 1)) * env;
        };
    },
    { pk: 0.55, corte: 7000 },
);

// ---------- a música (na linha do tempo do vídeo: compasso b começa em 2b s) ----------
const BARS = Math.ceil(FIM / 2) + 1;
const S = new Song({ bpm: 120, bars: BARS, swing: 0.12, tail: 2 });
const met = S.part('metais', I.brass, { pan: 0.2, gain: 0.45, corte: 3000, rev: 0.2 });
const met2 = S.part('metais2', I.brass, { pan: -0.2, gain: 0.4, corte: 2600, rev: 0.2 });
const ep = S.part('piano', I.epiano, { pan: -0.25, gain: 0.5, rev: 0.3 });
const xi = S.part('xilofone', ins({ vol: 0.32, a: 0.001, r: 0.16, shape: 1, sv: 0.08, d: 0.06 }), { pan: 0.25, gain: 0.85, rev: 0.2 });
const sino = S.part('sino', I.bell, { pan: 0.15, gain: 1.3, echo: { rows: 4, fb: 0.3, mix: 0.3 }, rev: 0.45 });
const bs = S.part('baixo', I.slap, { gain: 0.4, corte: 2500 });
const gt = S.part('guitarra', I.chank, { pan: -0.35, gain: 1.4 });
const cv = S.part('clav', I.clav, { pan: 0.35, gain: 0.45, corte: 2600 });
const tuba = S.part('tuba', I.tuba, { gain: 0.6, rev: 0.12 });
const cl = S.part('palmas', I.clap808.com({ ganho: 0.5, corte: 6800, sala: 0.3 }), { drum: true, gain: 0.7, rev: 0.15 });
const kk = S.part('bumbo', I.kick, { drum: true, gain: 0.33 });
const sn = S.part('caixa', I.snare, { drum: true, gain: 0.28 });
const hh = S.part('chimbal', I.hat, { drum: true, pan: 0.3, gain: 0.4 });
const gz = S.part('guizos', I.sleigh, { drum: true, pan: 0.4, gain: 2.2 });
const tp = S.part('timpano', I.timp, { drum: true, gain: 0.22 });
const cr = S.part('prato', I.crash, { drum: true, gain: 0.28 });
const tl = S.part('toalha', toalha, { drum: true, pan: -0.1, gain: 1.2, rev: 0.12 });
const F = MAJOR(5);
const BASS = '0:2 8:1~ r:1 5:2 r:2 0:1 r:1 s:2 5:2 3:2';
const groove = (b, c, { leve = false, guizos = 1 } = {}) => {
    drum(kk, b, 1, leve ? 'X.........x.....' : 'X.....x...x..x..');
    drum(sn, b, 1, leve ? '....x.......x...' : '....X..o.o..X..o', { vel: leve ? 0.7 : 1 });
    drum(hh, b, 1, leve ? 'x.x.x.x.x.x.x.x.' : 'x.xx.x.xx.xx.x.x', { vel: leve ? 0.6 : 0.9 });
    if (guizos) drum(gz, b, 1, 'xoxoXoxoxoxoXoxo', { vel: 0.6 * guizos });
    bass(bs, b, c, leve ? '0:3 r:3 5:2 0:2 r:2 s:2 5:2' : BASS, { vel: leve ? 0.8 : 1 });
    stabs(gt, b, c, [2, 6, 10, 14], { low: 60, n: 3, vel: leve ? 0.65 : 1 });
    if (!leve) stabs(cv, b, c, [3, 7, 11], { low: 62, n: 3, vel: 0.65 });
};
const CICLO = ['F7', 'Bb7', 'F7', 'C7'];
const trecho = (de, ate, op) => {
    for (let b = Math.floor(de / 2); b * 2 < ate; b++) groove(b, CICLO[b % 4], op);
};
/** Nota em segundos do vídeo (linha fracionária: 8 linhas por segundo). */
const N = (p, s, m = 0, d = 0, v = 1) => p.note(Math.round(s * 8 * 1000) / 1000, m, d, v);
/** Um brilho de sino subindo (o "plim" de Natal), começando em `s`. */
const brilho = (s, base = 77, v = 0.35) => [0, 4, 7, 12, 16].forEach((iv, k) => N(sino, s + 0.06 * k, base + iv, 2, v + 0.03 * k));

// 0–4 · ABERTURA: o tema do Vestiário (a placa, a toalha, o ta-DÁ), agora com os guizos e o sino dobrando a melodia
mel(met, 0, [TEMA[0]]);
mel(met2, 0, [TEMA[0]], { harm: thirdBelow(F), vel: 0.8 });
mel(sino, 0, [TEMA[0].replace(/!/g, '')], { vel: 0.35, shift: 12 });
tl.note(1, 0, 0, 1);
drum(cr, 0, 1, 'X...............');
drum(kk, 0, 1, 'X.....x...x.X...');
drum(cl, 0, 1, '....X...........', { vel: 0.9 });
drum(gz, 0, 2, 'xoxoXoxoxoxoXoxo', { vel: 0.7 });
mel(bs, 0, ['F2:2 r:2 F2:1 F3:1 r:2 Bb1:2 r:1 Bb2:1 F1:4']);
stabs(ep, 0, 'F', [0, 2, 6], { low: 57, n: 4, vel: 0.7 });
stabs(ep, 0, 'Bb', [8, 10], { low: 58, n: 4, vel: 0.7 });
mel(met, 1, [TEMA[1]]);
mel(met2, 1, [TEMA[1]], { harm: thirdBelow(F), vel: 0.8 });
drum(kk, 1, 1, 'X...x...X...x.X.');
drum(cl, 1, 1, '....X.......X...', { vel: 0.8 });
mel(bs, 1, ['G2:2 G1:1 r:1 C2:2 r:2 C2:1 D2:1 E2:1 r:1 F2:1 r:1 F1:2']);
stabs(ep, 1, 'Gm7', [0, 2], { low: 55, n: 4, vel: 0.7 });
stabs(ep, 1, 'C7', [4, 6, 8], { low: 55, n: 4, vel: 0.7 });
tl.note(16 + 14, 0, 0, 1.1);
// 4–5 · a meia passando: o funk leve
trecho(4, 5, { leve: true });
// 9–12 · o sorteio: leve; o sorrisão (brilho) e o abraço (o sino desce em terças, "own")
trecho(9, 12, { leve: true, guizos: 0.7 });
brilho(T.sorri, 79, 0.3);
mel(sino, 5, ['r:7 A5:2 F5:2 D5:2 C5:3'], { vel: 0.35 });
// 15–17 · A REVELAÇÃO: o golpe (prato, metais) e o tímpano rufando até o Pikachu levantar
for (const m of [65, 69, 72, 77]) N(met, T.revela + 0.1, m, 4, 0.9);
N(cr, T.revela + 0.1, 0, 0, 0.8);
N(kk, T.revela + 0.1, 0, 0, 1);
for (let s = T.revela + 0.9; s < T.pk - 0.05; s += 0.0625) N(tp, s, 0, 0, 0.2 + (0.4 * (s - T.revela)) / 2);
brilho(T.revela + 0.12, 84, 0.3);
// 17–23 · Pikachu: o funk; a roda pensa (só baixo e chimbal, o xilofone em pergunta); o pulinho, a ficha (plim) e o
//          orgulho (ta-DÁ dos metais); a medalha (o brilho)
trecho(T.pk, T.pensa);
drum(cr, T.pk / 2, 1, 'X...............', { vel: 0.6 });
for (let s = T.pensa; s < T.mkFicha; s += 0.5) N(hh, s, 0, 0, 0.5);
N(xi, T.pensa + 0.1, 72, 1, 0.5);
N(xi, T.pensa + 0.35, 74, 1, 0.5);
N(xi, T.pensa + 0.6, 77, 2, 0.55);
N(tuba, T.mkOrgulho, 53, 2, 0.6);
for (const m of [65, 69, 72]) N(met, T.mkOrgulho, m, 3, 0.85);
for (const m of [70, 74, 77]) N(met2, T.mkOrgulho + 0.25, m, 4, 0.7);
brilho(T.medalha + 0.05, 81, 0.35);
trecho(T.medalha + 0.5, T.thMk[0], { leve: true });
// 27–31,6 · Magikarp: o funk; todos olham pro Psyduck (o tímpano); a prancheta nova (o brilho e o acorde)
trecho(T.mk, T.olhamPs);
N(tp, T.olhamPs, 0, 0, 0.7);
N(tuba, T.psClose, 48, 2, 0.5);
brilho(T.prancheta, 77, 0.4);
for (const m of [65, 69, 72, 76]) N(ep, T.prancheta + 0.05, m, 6, 0.6);
// 36,6–40,6 · Snorlax: o funk leve e preguiçoso; a fala se arrasta (a tuba desce); ele dorme (corta no punch-in)
trecho(T.sn, T.slClose, { leve: true, guizos: 0.5 });
mel(tuba, Math.floor(T.snFala2 / 2), ['r:2 C3:4 Bb2:4 A2:6'], { vel: 0.5 });
// 44–56 · a vez do Ditto: o rufar (caixa e tímpano) crescendo nas três dicas, com o golpe em cada uma; a volta na roda
//          (o xilofone andando); se entrega (o sino); boca aberta (o tutti); vira caixa (prato) e a etiqueta (o funk volta)
const rufar = (de, ate, v0, v1) => {
    for (let s = de; s < ate; s += 1 / 16) {
        const x = (s - de) / (ate - de);
        N(sn, s, 0, 0, (v0 + (v1 - v0) * x) * (Math.round(s * 16) % 2 ? 0.75 : 1));
        if (Math.round(s * 16) % 2 === 0) N(tp, s, 0, 0, (v0 + (v1 - v0) * x) * 0.5);
    }
};
rufar(T.dt, T.d1[0] + 0.9, 0.25, 0.45);
N(cr, T.pkPose, 0, 0, 0.5);
for (const m of [72, 76, 79]) N(met, T.pkPose, m, 2, 0.7);
rufar(T.pkPose + 0.8, T.d2[0] + 0.6, 0.3, 0.55);
N(tuba, T.mkPeito, 41, 3, 0.8);
for (const m of [60, 65, 69]) N(met2, T.mkPeito, m, 3, 0.8);
rufar(T.mkPeito + 0.9, T.d3[1], 0.35, 0.85);
N(cr, T.d3[1], 0, 0, 0.8);
N(kk, T.d3[1], 0, 0, 1);
// a volta: um passo por nota no xilofone; cada mão que murcha, uma nota que cai
for (let s = T.volta, k = 0; s < T.senta; s += 0.25, k++) N(xi, s, [72, 76, 79, 76][k % 4], 1, 0.4);
T.passa.forEach((s, k) => N(tuba, s + 0.3, [46, 45, 44][k], 1, 0.45));
// senta e se entrega o presente: o piano segura o acorde (o "own") e o baixo anda devagar, sem buraco até o tutti
for (const m of [65, 69, 72, 76]) N(ep, T.senta, m, 9, 0.5);
N(bs, T.senta, 41, 4, 0.6);
N(bs, T.seEntrega, 45, 4, 0.6);
for (let s = T.senta; s < T.boca; s += 0.25) N(hh, s, 0, 0, 0.35);
brilho(T.seEntrega + 0.2, 77, 0.35);
for (const m of [53, 57, 60, 65, 69]) N(met, T.boca, m, 5, 0.8);
N(tuba, T.boca, 41, 5, 0.9);
N(cr, T.boca, 0, 0, 0.7);
N(tp, T.boca, 0, 0, 1);
N(cr, T.caixa, 0, 0, 0.7);
trecho(T.etiqueta, T.th3[0], { leve: true });
// 70,8–fim · TELA FINAL: SOC-CER-MON (os metais em Fá, as palmas), o tema curto e o "tan-tan-TAAN", sinos por cima
{
    const t0 = T.final;
    for (const [dt, iv] of [[0.5, 7], [0.75, 4], [1.0, 12]]) {
        N(met, t0 + dt, 65 + iv, 2, 1);
        N(met2, t0 + dt, 53 + iv, 2, 0.7);
        N(kk, t0 + dt, 0, 0, 0.8);
    }
    N(cr, t0 + 1.0, 0, 0, 0.8);
    brilho(t0 + 1.0, 84, 0.35);
    trecho(t0 + 1.5, t0 + 2, { leve: true });
    mel(met, Math.round((t0 + 1.5) / 2), ['C5:1 F5:1 A5:2 G5:1 r:1 F5+A5+C6:2! r:8']);
    N(tl, t0 + 2.25, 0, 0, 1.1);
    for (const [dt, ms, d] of [[2.5, [60, 65], 1], [2.75, [60, 65], 1], [3.0, [65, 69, 72], 6]]) for (const m of ms) N(met, t0 + dt, m, d, 1);
    N(bs, t0 + 2.5, 36, 1, 1);
    N(bs, t0 + 2.75, 36, 1, 1);
    N(bs, t0 + 3.0, 29, 6, 1);
    N(cr, t0 + 3.0, 0, 0, 0.8);
    N(kk, t0 + 3.0, 0, 0, 1);
    drum(gz, Math.floor((t0 + 1.5) / 2), 2, 'xoxoXoxoxoxoXoxo', { vel: 0.7 });
    for (const m of [89, 93, 96, 101]) N(sino, t0 + 3.0, m, 6, 0.3);
}
const musica = S.render();

// ---------- os efeitos e as vozes (sem swing, por cima, não param) ----------
const fx = new Song({ bpm: 120, bars: BARS, tail: 2 });
const vr = fx.part('varrida', varrida, { drum: true, gain: 0.4, rev: 0.15 });
const pl = fx.part('plim', plim, { drum: true, gain: 0.55, rev: 0.25 });
const bo = fx.part('boing', mola({ seg: 0.75, balanco: 12 }), { drum: true, gain: 0.75, rev: 0.15 });
const boP = fx.part('boing-pequeno', mola({ seg: 0.4, balanco: 16 }), { drum: true, gain: 0.35, rev: 0.1 });
const tf = fx.part('transforma', transforma, { drum: true, gain: 0.45, rev: 0.15 });
const fu = fx.part('funga', funga, { drum: true, gain: 0.4, rev: 0.05 });
const gr = fx.part('grilo', grilo, { drum: true, pan: 0.3, gain: 0.35, rev: 0.25 });
const fg = fx.part('fogo', fogo(3.6), { drum: true, gain: 0.5, rev: 0.1 });
const zz = fx.part('ronco', ronco, { drum: true, gain: 0.45, rev: 0.1 });
const bl = fx.part('bola', bola, { drum: true, gain: 0.45, rev: 0.05 });
const es = fx.part('estalo', estalo, { drum: true, gain: 0.3 });
const kz = fx.part('kazoo', kazoo, { pan: -0.15, gain: 0.5, corte: 3200, rev: 0.18 });
// a meia: os papeizinhos (um plim pequeno por papel)
[0.42, 0.95, 1.4, 1.75, 2.05].forEach((dt, k) => N(pl, T.meia + dt, 12 + k, 0, 0.18));
// o sorteio: o papel abre (varrida curtinha), o abraço (boing pequeno)
N(vr, T.abre - 0.05, 8, 0, 0.25);
N(boP, T.sorri, 10, 0, 0.6);
N(boP, T.abraca + 0.12, 5, 0, 0.6);
// TH do Ditto: o pulinho
N(boP, T.thD[0] + 2.35, 12, 0, 0.5);
// a roda pensa ("?"), a ficha cai ("!"), o pulinho do Magikarp
N(boP, T.mkPulo, 7, 0, 0.7);
N(pl, T.mkFicha, 0, 0, 0.8);
N(es, T.mkFicha, 0, 0, 0.4);
N(vr, T.medalha - 0.32, 10, 0, 0.3);
// prancheta nova: chega voando
N(vr, T.prancheta - 0.32, 4, 0, 0.35);
// TH 2 do Psyduck: a lágrima (plim bem baixinho), a fungada, a lágrima voltando (o plim ao contrário)
N(pl, T.lagrima + 0.05, -5, 0, 0.12);
N(fu, T.funga, 0, 0, 1);
// o Snorlax: levanta (bola grave), dorme (ronco); a roda vira (varrida); o grilo; o presente quica e rola
N(bl, T.sn + 0.4, -12, 0, 0.6);
N(zz, T.snDorme, -2, 0, 0.6);
N(zz, T.snDorme + 2.3, -2, 0, 0.5);
N(vr, T.viram, 2, 0, 0.4);
for (let s = T.grilo; s < T.rola - 0.1; s += 0.45) N(gr, s, 0, 0, 1);
for (const [dt, p, v] of [[0.25, 52, 0.6], [0.4, 54, 0.45], [0.54, 55, 0.35], [0.8, 50, 0.25]]) N(bl, T.rola + dt, p, 0, v);
for (let s = T.rolaChega + 0.2; s < T.dt - 0.2; s += 0.45) N(gr, s, 0, 0, 0.8);
// a vez do Ditto: o "pi-KA" do Pikachu (cry), o Magikarp estufando (kazoo), a volta (passinhos), senta (boing), a caixa
N(vr, T.pkPose + 0.25, 6, 0, 0.25);
N(kz, T.mkPeito + 0.05, 53, 3, 0.5);
N(boP, T.senta, 3, 0, 0.6);
T.passa.forEach((s) => N(vr, s - 0.1, 3, 0, 0.15));
N(es, T.boca, 0, 0, 0.5);
N(tf, T.caixa - 0.45, 0, 0, 0.9);
N(bo, T.caixa + 0.02, 3, 0, 1);
N(pl, T.etiqueta + 0.1, 2, 0, 0.6);
// TH 3: o fogo na prancheta
N(fg, T.fogo, 0, 0, 1);
// TH da caixa: só o laço mexe (boing pequenininho em cada balanço)
for (let s = T.thCaixa[0] + 0.5; s < T.thCaixa[1] - 0.4; s += 0.9) N(boP, s, 14, 0, 0.25);
// tela final: os pulinhos da caixa-Ditto
N(bo, T.final + 1.6, 5, 0, 0.6);
N(bo, T.final + 2.6, 8, 0, 0.6);
const efeitos = fx.render();

// ---------- o caos atrás do Psyduck (abafado): choques, BOINGs, ronco, presentes caindo ----------
const cx = new Song({ bpm: 120, bars: BARS, tail: 2 });
const cz = cx.part('choque', choque, { drum: true, gain: 0.5 });
const cb = cx.part('boing', mola({ seg: 0.5, balanco: 14 }), { drum: true, gain: 0.45 });
const cr2 = cx.part('ronco', ronco, { drum: true, gain: 0.5 });
const cq = cx.part('bola', bola, { drum: true, gain: 0.45 });
{
    const [a, z] = T.th3;
    for (let s = a + 0.1; s < z - 0.1; s += 0.32) N(cz, s, 0, 0, 0.7);
    for (let s = a + 0.05; s < z - 0.3; s += 0.5) N(cb, s + 0.22, 6, 0, 0.6);
    N(cr2, a + 0.2, -3, 0, 0.9);
    N(cr2, a + 2.4, -3, 0, 0.8);
    for (let j = 0; j < 7; j++) N(cq, a + j * 0.55 + 0.9, 50 + (j % 3), 0, 0.5);
}
const caos = cx.render();

// ---------- as vozes do jogo (som/*.ogg) ----------
const ogg = (arq) => {
    const f = join(TMP, 'x.f32');
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', join(AQUI, 'som', arq), '-f', 'f32le', '-ac', '2', '-ar', `${SR}`, f]);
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
const VOZES = [
    ['132.ogg', T.sorri + 0.05, 0.45],
    ['25.ogg', T.pkPose + 0.05, 0.55],
    ['129.ogg', T.mkOrgulho + 0.05, 0.4],
    ['143.ogg', T.sn + 0.1, 0.4],
    ['132.ogg', T.caixa + 0.5, 0.35],
].map(([arq, s, g]) => [ogg(arq), s, g]);

// ---------- a mistura ----------
const n = Math.round(FIM * SR);
const mix = [new Float32Array(n), new Float32Array(n)];
// onde a música para: os talking heads, o grilo do Slowpoke até a vez do Ditto, a roda vazia
const PARA = [...T.TH, [T.slClose, T.dt], [T.vazia, T.final]];
const R = 0.015;
const gate = (t) => {
    let g = 1;
    for (const [a, b] of PARA) g = Math.min(g, t < a - R || t > b + R ? 1 : t < a ? (a - t) / R : t > b ? (t - b) / R : 0);
    return g;
};
// o zumbido da sala (ruído marrom + 120 Hz), só onde a música para
let marrom = 0;
let semente = 99;
const rnd = () => {
    semente = (semente * 16807) % 2147483647;
    return semente / 2147483647;
};
let lp = [0, 0];
for (let i = 0; i < n; i++) {
    const t = i / SR;
    const g = gate(t);
    marrom = 0.995 * marrom + 0.02 * (rnd() * 2 - 1);
    const sala = (1 - g) * (0.05 * marrom + 0.004 * Math.sin(TAU * 120 * t));
    const fade = Math.min(1, (FIM - t) / 0.4);
    for (const c of [0, 1]) {
        lp[c] += 0.08 * ((caos[c][i] ?? 0) - lp[c]);
        mix[c][i] = ((musica[c][i] ?? 0) * g + (efeitos[c][i] ?? 0) + 0.3 * lp[c] + sala) * fade;
    }
}
for (const [[L, Rr], s, g] of VOZES) {
    const i0 = Math.round(s * SR);
    for (let i = 0; i < L.length && i0 + i < n; i++) {
        mix[0][i0 + i] += L[i] * g;
        mix[1][i0 + i] += Rr[i] * g;
    }
}
const cru = join(TMP, 'cru.wav');
writeWav(cru, mix);
const norm = join(TMP, 'norm.wav');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', cru, '-af', 'loudnorm=I=-14:TP=-1.5:LRA=11,aresample=48000', '-c:a', 'pcm_f32le', norm]);
const medida = spawnSync('ffmpeg', ['-hide_banner', '-i', norm, '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
const lufs = Number(/Integrated loudness:\s+I:\s+(-?[\d.]+)/.exec(medida)?.[1] ?? -14);
rmSync(OUT, { force: true });
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', norm, '-af', `volume=${(-14 - lufs).toFixed(2)}dB,alimiter=limit=0.84:level=false`, '-c:a', 'pcm_s16le', OUT]);
rmSync(TMP, { recursive: true, force: true });
console.log(`ok: ${OUT} (${FIM} s)`);
