// Soccermon News #3 (28/11/2026): a trilha, no molde da edição especial v6 (a Trenó aprovada pelo Miguel). Fica:
//   0–2,5 s   o gancho do PLANTÃO: um suspense cômico em Si♭7sus4 (pizzicato na ponta dos pés, chimbal crescendo,
//             tímpano) e a caneta riscando (o `rasga`) no bigode; corta seco na vinheta;
//   2,5–5 s   a vinheta C da bancada (especial-bancada.mjs, de 2,0 a 4,5 s dela) 0,5 s depois, sem sino nem sininho;
//   5 s–fim   a Trenó (menu-natal-treno.mjs, Jingle Bells em funk, já no jogo) editada na partitura em compassos inteiros:
//             o verso e o refrão até o VESTIÁRIO, a decolagem (galope, chicote) chegando no VEM AÍ, o refrão meio tom
//             acima até o boa noite e o pouso com o SOC-CER-MON na tela final.
// A banda abaixa com a regra da bancada (−3 dB com a caixa digitando, −2 dB debaixo das falas) e murcha nos beats
// cômicos (o Raichu olhando o gorro, o Slowpoke parado). Os efeitos de cena vêm de uma faixa à parte.
//   scripts/pesado.sh node trailer/curtas/news-03/trilha.mjs [pasta]   → midia/som/news3-14.wav (−14,4 LUFS)
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import bancada from '../../../scripts/musica/pecas/especial-bancada.mjs';
import treno from '../../../scripts/musica/pecas/menu-natal-treno.mjs';
import { aparece, fogo, mola, plim, rasga, transforma, varrida } from '../../../scripts/musica/curtas.mjs';
import { chiado } from '../../../scripts/musica/pecas/especial-bancada.mjs';
import { I, mel, padChord, SR, Song, stabs, writeWav } from '../../../scripts/musica/synth.mjs';
import { editar } from '../musica.mjs';
import { LINHA } from './linha.mjs';

const { M, FIM, FALAS, BLOCOS, VARRIDAS, CORTES, CLIPES } = LINHA;
const F = Object.fromEntries(FALAS.map((f) => [f.id, f]));
const GANCHO_ATE = M.vinheta; // 2,5 s
const ABRE = M.abertura; // 5 s
const FADE = 0.4; // o data-fade-out da música no index.html
const ALVO = -14.4; // LUFS (a mesma relação com os blips da edição especial)
const OUT = process.argv[2] ?? '/tmp/soccermon-news3';
mkdirSync(OUT, { recursive: true });

// ---------- a Trenó editada: verso e refrão | decolagem no VEM AÍ | refrão em Si | pouso ----------
const BAR = 240 / 112;
const ANTES = [...Array.from({ length: 32 }, (_, i) => 2 + i), ...Array.from({ length: 32 }, (_, i) => 2 + i)];
const DEPOIS = [...Array.from({ length: 16 }, (_, i) => 38 + i), ...Array.from({ length: 16 }, (_, i) => 38 + i)];
const n1 = Math.max(4, Math.round((M.vemai - ABRE) / BAR) - 4);
const n2 = Math.max(2, Math.round((M.final - M.vemai) / BAR));
const MAPA = [...ANTES.slice(0, n1), 34, 35, 36, 37, ...DEPOIS.slice(0, n2), 54];
const BPM = (60 * 4 * (MAPA.length - 1)) / (M.final - ABRE);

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

/** LUFS integrado de um trecho (s), pelo ebur128 do ffmpeg. */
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
    const err = spawnSync('ffmpeg', ['-hide_banner', '-f', 'f32le', '-ar', `${SR}`, '-ac', '2', '-i', arq, '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
    return Number([...err.matchAll(/I:\s+(-?[\d.]+) LUFS/g)].at(-1)[1]);
}

/** O abaixamento da banda (1 = cheio): a regra da bancada (abaixamento() da especial-bancada.mjs), na linha do News #3. */
const janela = (t, a, z, sobe, desce) => Math.min(1, Math.max(0, (t - a) / sobe)) * Math.min(1, Math.max(0, (z - t) / desce));
const DIGITANDO = FALAS.flatMap((f) => f.paginas.map((p) => [p.ini - 0.05, p.fim + 0.1]));
const DK = Float32Array.from({ length: Math.ceil(FIM * 1000) + 3000 }, (_, i) => {
    const t = i / 1000;
    const fala = FALAS.reduce((g, f) => Math.max(g, janela(t, f.s + 0.1, f.z, 0.15, 0.15)), 0);
    const tema = janela(t, M.final - 0.1, FIM, 0.1, 0.2);
    const g0 = 1 - 0.21 * fala * (1 - tema);
    // v3, os beats cômicos: a banda murcha (−8 dB no Slowpoke parado, −3 dB nas gags do Ditto, pro BOING aparecer)
    const ditto = ['ditto1', 'ditto2', 'ditto3', 'ditto4'].reduce((g, n) => Math.max(g, janela(t, M[n], M[n] + (n === 'ditto4' ? 2.8 : 1.5), 0.1, 0.25)), 0);
    const murcha = Math.max(0.6 * janela(t, M.bSlow, M.bSlowTelao, 0.2, 0.3), 0.3 * ditto);
    return DIGITANDO.reduce((g, [a, z]) => g * (1 - 0.3 * janela(t, a, z, 0.08, 0.25)), g0) * (1 - murcha);
});
const duck = (t) => DK[Math.min(DK.length - 1, Math.max(0, Math.round(t * 1000)))];

// ---------- 0–2,5 s: o gancho do PLANTÃO ----------
const g = new Song({ bpm: 120, bars: 3, swing: 0.06, tail: 1 });
{
    const R = (s) => s * 8;
    const N = (p, s, m = 0, d = 1, v = 1) => p.note(R(s), m, d, v);
    const met = g.part('metais', I.brass, { pan: -0.25, gain: 0.45, corte: 3000, rev: 0.15 });
    const cor = g.part('cordas', I.strings, { pan: 0.15, gain: 0.5, rev: 0.35 });
    const pz = g.part('pizz', I.pizz, { pan: -0.2, gain: 0.55, rev: 0.2 });
    const bs = g.part('baixo', I.slap, { gain: 0.58, corte: 2600 });
    const kk = g.part('bumbo', I.kick, { drum: true, gain: 0.42 });
    const hh = g.part('chimbal', I.hat, { drum: true, pan: 0.3, gain: 0.9 });
    const tp = g.part('timpano', I.timp, { drum: true, gain: 0.16 });
    const rs = g.part('rasga', rasga, { drum: true, gain: 0.55, pan: 0.15, rev: 0.12 });
    const sn = g.part('caixa', I.snare, { drum: true, gain: 0.45 });
    N(kk, 0, 0, 0, 0.9);
    stabs(met, 0, 'Bb7sus4', [[0, 3]], { low: 46, n: 4, vel: 0.6 });
    padChord(cor, 0, 'Bb7sus4', 18, { low: 58, n: 4, vel: 0.35 });
    // na ponta dos pés: o pizzicato descendo em colcheias (a Jigglypuff com a caneta)
    [70, 67, 65, 62, 70, 67, 65, 62, 63, 65, 67, 69].forEach((m, k) => N(pz, 0.25 + 0.17 * k, m, 1, 0.55 + 0.03 * k));
    for (let i = 0; i < 20; i += 2) bs.note(i, 34, 1, 0.45 + 0.03 * i);
    for (let i = 0; i < 20; i++) hh.note(i, 0, 0, 0.1 + 0.025 * i);
    // a caneta riscando o bigode (o gancho.mp4: o rabisco a partir de 1,43 s), duas passadas
    N(rs, 0.68, 5, 0, 0.7); // v3: o gancho começa 0,75 s depois (sem o GOOOOL!)
    N(rs, 1.0, 7, 0, 0.6);
    for (let i = 12; i < 20; i++) tp.note(i, 0, 0, 0.3 + 0.08 * (i - 12));
    for (let i = 0; i < 6; i++) N(sn, 2.05 + i * 0.07, 0, 0, 0.2 + 0.1 * i);
}
const gancho = g.render();

// ---------- 2,5–5 s: a vinheta da bancada (2,0–4,5 s dela), sem os sinos ----------
const SEM = new Set(['sino', 'sininhos', 'glockenspiel', 'sinos']);
const vin = filtrada(bancada, (nome, t) => !SEM.has(nome) && t >= 2.0 * 8 && t < (nome === 'baixo' ? 4.1 : 4.5) * 8).render();
const DESLOCA = GANCHO_ATE - 2.0; // +0,5 s

// ---------- 5 s–fim: a Trenó editada ----------
Song.recording = true;
const T = editar(treno, MAPA, BPM);
Song.recording = false;
{
    const P = Object.fromEntries(T.parts.map((p) => [p.name, p]));
    const b = 54;
    P.prato.note(b * 16 + 12, 0, 0, 1);
    P.bumbo.note(b * 16 + 12, 0, 0, 1);
    stabs(P.trombone, b, 'B6', [[12, 4]], { low: 51, n: 4, vel: 0.9 });
    padChord(P.orgao, b, 'B6', 8, { low: 54, n: 4, vel: 0.8, at: 12 });
    mel(P.trompete, b, ['r:12 B5:4'], { vel: 0.9 });
    P.baixo.note(b * 16 + 12, 35, 4, 0.95);
}
const trenoAudio = T.render();

// ---------- os efeitos de cena ----------
const fx = new Song({ bpm: 120, bars: Math.ceil(FIM / 2) + 1, tail: 2.5 });
const L8 = (s) => s * 8;
const N = (p, s, m = 0, d = 0, v = 1) => p.note(L8(s), m, d, v);
const rs = fx.part('rasga', rasga, { drum: true, gain: 0.55, pan: 0.1, rev: 0.12 });
const ap = fx.part('aparece', aparece, { drum: true, gain: 0.3, pan: -0.1, rev: 0.1 });
const ch = fx.part('chiado', chiado, { drum: true, gain: 0.3, pan: 0.05 });
const vr = fx.part('varrida', varrida, { drum: true, gain: 0.5, rev: 0.2 });
const pl = fx.part('plim', plim, { drum: true, pan: 0.15, gain: 0.45, rev: 0.2 });
const moeda = fx.part('moedas', I.coin, { drum: true, pan: 0.25, gain: 0.8, rev: 0.15 });
const kk = fx.part('bumbo', I.kick, { drum: true, gain: 0.45 });
const sn = fx.part('caixa', I.snare, { drum: true, gain: 0.45 });
const pr = fx.part('prato', I.crash, { drum: true, gain: 0.3 });
const tm = fx.part('tom', I.tom, { drum: true, gain: 0.32 });
const tq = fx.part('tique', I.block, { pan: 0.15, gain: 1.1 });
const sino = fx.part('sino', I.bell, { pan: 0.2, gain: 0.8, rev: 0.3 });
const tuba = fx.part('tuba', I.tuba, { gain: 0.45, corte: 1800 });
const fg = fx.part('fogo', fogo(0.9), { drum: true, gain: 0.5, rev: 0.15 });
// as manchetes: o plim de jornal em cada bloco com fala
for (const b of BLOCOS) if (b.manchete && !['gancho', 'escalada'].includes(b.nome)) N(pl, b.s, 0, 0, 0.8);
N(pr, ABRE, 0, 0, 0.55);
N(kk, ABRE, 0, 0, 0.9);
for (const s of VARRIDAS) N(vr, s - 0.2, 0, 0, 0.9);
for (const s of CORTES) if (!VARRIDAS.includes(s) && s > ABRE + 0.01) N(vr, s - 0.16, 5, 0, 0.25);
// o selo 0.10.0 no telão
N(tm, M.ver, 3, 0, 0.45);
N(sino, M.ver, 94, 2, 0.4);
// o Machoke de gorro: o gorro cai (v4: no "inclusive eu!") e um arpejo de sino subindo
N(ap, M.gorroM + 0.05, 5, 0, 0.8);
for (const [k, m] of [82, 86, 89, 94].entries()) N(sino, M.gorroM + 0.3 + 0.09 * k, m, 2, 0.35 + 0.05 * k);
// v3: o VT do menu nevando
N(ap, M.bMenu, 7, 0, 0.8);
for (const [k, m] of [98, 101, 105, 110].entries()) N(sino, M.bMenu + 0.1 + 0.06 * k, m, 2, 0.3);
// ---------- o Ditto ----------
const boing = fx.part('boing', mola({ seg: 0.6, balanco: 12 }), { drum: true, gain: 0.7, rev: 0.12 });
const tf = fx.part('transforma', transforma, { drum: true, gain: 0.5, rev: 0.2 });
// ditto1: os degraus (3 tiques subindo), o rangido da escada (o tom) e o BOING fora do quadro
for (let k = 0; k < 3; k++) N(tq, M.ditto1 + 0.05 + 0.2 * k, 72 + 3 * k, 1, 0.5);
N(tm, M.ditto1 + 0.6, 2, 0, 0.3);
N(tm, M.ditto1 + 0.78, 4, 0, 0.3);
N(boing, M.d1boing, 0, 0, 1);
// ditto2: o pisca-pisca (plims tortos), a lâmpada estourando e o joinha
for (const d of [0.1, 0.27, 0.36, 0.58]) N(pl, M.ditto2 + d, 9, 0, 0.25);
N(sn, M.d2pop, 0, 0, 0.6);
N(pl, M.d2pop + 0.02, 12, 0, 0.5);
N(pl, M.ditto2 + 0.97, 7, 0, 0.6);
// ditto3: os passinhos da estrela e o sino dela
for (let k = 0; k < 4; k++) N(tq, M.ditto3 + 0.1 + 0.12 * k, 67, 1, 0.35);
N(sino, M.ditto3 + 0.6, 89, 2, 0.3);
for (let k = 0; k < 4; k++) N(tq, M.ditto3 + 1.02 + 0.12 * k, 67, 1, 0.35);
// ditto4: sobe, desce, vira a árvore, as luzes acendem certinho (o arpejo) e o BOING
for (let k = 0; k < 2; k++) N(tq, M.ditto4 + 0.05 + 0.25 * k, 72 + 3 * k, 1, 0.5);
N(tuba, M.ditto4 + 0.6, 34, 3, 0.45);
for (let k = 0; k < 2; k++) N(tq, M.ditto4 + 0.95 + 0.2 * k, 75 - 3 * k, 1, 0.5);
N(tf, M.d4arvore - 0.35, 0, 0, 0.9);
N(pr, M.d4arvore, 0, 0, 0.5);
for (const [k, m] of [82, 86, 89, 94, 98].entries()) N(sino, M.d4luzes + 0.05 * k, m, 2, 0.35);
N(boing, M.d4boing, 0, 0, 1);
// a quadra: o telão chia, a tela divide e abre
N(ch, M.bRua + 0.05, 0, 0, 1);
N(vr, M.cheia - 0.05, 3, 0, 0.4);
N(sino, F.f8.paginas[0].chars[F.f8.paginas[0].texto.indexOf('27')], 94, 2, 0.35); // o 27
N(ap, M.secreta, 3, 0, 0.7); // a moldura da sinergia secreta
N(pl, M.bSegredo + 0.2, 4, 0, 0.6);
// o VT das comemorações: o fogo do Charizard, a água do Squirtle e as moedas do Meowth
const VT = LINHA.VT ?? {};
if (VT.fogo) N(fg, VT.fogo, 0, 0, 0.9);
if (VT.oculos) N(pl, VT.oculos, 7, 0, 0.7);
if (VT.moedas) for (let k = 0; k < 5; k++) N(moeda, VT.moedas + 0.09 * k, 0, 0, 0.7);
// o Voltorb explode
if (VT.boom) {
    N(kk, VT.boom, 0, 0, 1);
    N(pr, VT.boom, 0, 0, 1);
    N(fg, VT.boom, -5, 0, 0.8);
    N(tm, VT.boom + 0.05, -7, 0, 0.7);
}
// v3: o Cubone (o osso indo e voltando) e o Kadabra (a colher entortando)
if (VT.osso) {
    N(vr, VT.osso, 7, 0, 0.35);
    N(pl, VT.osso + 1.2, 5, 0, 0.5);
}
if (VT.colher) {
    N(ap, VT.colher, 9, 0, 0.6);
    for (const [k, m] of [86, 89, 93].entries()) N(sino, VT.colher + 0.25 + 0.07 * k, m, 2, 0.3);
}
// o Slowpoke: o tique-taque do relógio no beat parado
for (let t = M.bSlow, k = 0; t < M.bSlowTelao; t += 0.5, k++) N(tq, t, k % 2 ? 74 : 79, 1, 0.8);
// a Jigglypuff: a canção de ninar no sino (nossa), o ronco do rival (tuba), a caneta; o martelo do CASO ENCERRADO
const CANTA = VT.canta ?? M.bJig + 1.0;
[[0, 84], [0.25, 81], [0.5, 84], [0.75, 81], [1.0, 79], [1.25, 81]].forEach(([d, m]) => N(sino, CANTA + d, m, 2, 0.4));
if (VT.dorme) N(tuba, VT.dorme, 26, 5, 0.45);
N(pl, M.olhar + 0.2, 12, 0, 0.45); // o brilho inocente
if (VT.rabisco) {
    N(rs, VT.rabisco, 5, 0, 0.75);
    N(rs, VT.rabisco + 0.32, 7, 0, 0.65);
}
for (const d of [0, 0.22]) {
    N(kk, M.encerrado + d, 0, 0, 1);
    N(tm, M.encerrado + d, -5, 0, 0.8);
}
N(pr, M.encerrado, 0, 0, 0.5);
// o calendário: um tom em cada dia que vira
for (const t of [M.dia7, M.dia24, M.dia24 + 0.15]) {
    N(tm, t, 5, 0, 0.45);
    N(sino, t + 0.25, 94, 2, 0.3);
}
// o Snorlax ronca (a tuba lá embaixo) e o "Temos que chutar!"
N(tuba, M.bRonco + 0.05, 26, 6, 0.6);
N(tuba, M.bRonco + 0.65, 24, 3, 0.45);
N(pr, M.chutar + 0.3, 0, 0, 0.6);
N(kk, M.chutar + 0.3, 0, 0, 0.9);
const efeitos = fx.render();

// ---------- a mistura: a Trenó no volume da bancada ----------
const ref = bancada().render();
const ganho = 10 ** ((lufs(ref, 4.5, 50) - lufs(trenoAudio, 0, 45.5)) / 20);
const n = Math.round(FIM * SR);
const mix = [new Float32Array(n), new Float32Array(n)];
const a0 = Math.round(ABRE * SR);
const dv = Math.round(DESLOCA * SR);
for (let i = 0; i < n; i++) {
    const t = i / SR;
    const fade = Math.min(1, (FIM - t) / FADE);
    for (const c of [0, 1]) {
        // o gancho corta seco no 2,5 (a vinheta entra por cima); a vinheta sai em 0,4 s debaixo da Trenó
        const ga = t < GANCHO_ATE ? (gancho[c][i] ?? 0) * Math.min(1, (GANCHO_ATE - t) / 0.02) : 0;
        const vi = i >= dv ? (vin[c][i - dv] ?? 0) * (t < ABRE ? 1 : Math.max(0, 1 - (t - ABRE) / 0.4)) : 0;
        const tr = i >= a0 && i - a0 < trenoAudio[c].length ? trenoAudio[c][i - a0] * ganho : 0;
        mix[c][i] = ((ga + vi + tr) * duck(t) + (efeitos[c][i] ?? 0)) * fade;
    }
}
const cru = join(OUT, 'news3-cru.wav');
writeWav(cru, mix);
const med = spawnSync('ffmpeg', ['-hide_banner', '-i', cru, '-af', `loudnorm=I=${ALVO}:TP=-1:LRA=11:print_format=json`, '-f', 'null', '-'], { encoding: 'utf8' }).stderr;
const m = JSON.parse(med.slice(med.lastIndexOf('{'), med.lastIndexOf('}') + 1));
const ln = `loudnorm=I=${ALVO}:TP=-1:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
const trilha = new URL('./midia/som/news3-14.wav', import.meta.url).pathname;
rmSync(trilha, { force: true });
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', cru, '-af', `${ln},aresample=48000`, '-c:a', 'pcm_s16le', trilha]);
console.log(`trilha: ${trilha} (Trenó ×${ganho.toFixed(3)}, ${MAPA.length - 1} compassos a ${BPM.toFixed(2)} BPM, decolagem em ${(ABRE + n1 * (240 / BPM)).toFixed(2)} s, VEM AÍ em ${M.vemai}; medido ${m.input_i} LUFS → ${ALVO})`);
