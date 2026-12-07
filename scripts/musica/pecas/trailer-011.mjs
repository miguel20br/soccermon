// Trilha do trailer da 0.11.0 (Natal), rodada 3 (07/12/2026): a história da família do Tauros. Ele passa o Natal
// sozinho no ginásio; batem na porta; é a família, que veio passar o Natal com ele, e cada parente trouxe um presente
// (uma novidade da versão). 172 BPM, 1 compasso = 1,395 s; o vídeo corta na batida:
//  0-3    SOZINHO: caixinha de música em Lá menor tocando "Jingle Bells" (James Lord Pierpont, 1857, domínio
//         público) em meio tempo, triste, e a bola batendo na parede ("tum") a cada duas batidas
//  4-5    TOC TOC: a música para, só a porta (dois toques por compasso) e o rufar subindo
//  6-7    SURPRESA!: prato, a família gritando (torcida) e o SOC-CER-MON; o funk de Natal entra em Dó
//  8-17   OS PRESENTES: 5 parentes, 2 compassos cada. No 1º o presente cai (baque) e abre ("plim" de sinos); no 2º a
//         novidade aparece. O lead canta o "Jingle Bells" e os metais respondem com o gancho (pergunta e resposta).
//  18     virada pra festa       19-21  A FESTA: sobe um tom (Ré), toms, torcida e o "jingle" nos metais
//  22     uma batida de silêncio e o SOC-CER-MON em Ré com o logo        23  acorde final.
// Sem loop (jingle de vídeo).
import { arp, bass, drum, GANCHO, I, MAJOR, mel, padChord, Song, stabs, thirdBelow } from '../synth.mjs';
import { torcida } from './livre-ginasio.mjs';

export const meta = { titulo: 'Trailer 0.11 (a família do Tauros)', tela: 'Vídeo: trailer da 0.11.0', lufs: -14 };

export const BPM = 172;

export default function trailer011() {
    const S = new Song({ bpm: BPM, bars: 24, swing: 0.08, tail: 2.4 });
    const ld = S.part('lead', I.lead, { pan: 0.1, gain: 0.9, echo: { rows: 3, fb: 0.2, mix: 0.15 }, rev: 0.15 });
    const cx = S.part('caixinha', I.bell, { pan: 0.15, gain: 2.2, echo: { rows: 4, fb: 0.3, mix: 0.3 }, rev: 0.45 });
    const br = S.part('metais', I.brass, { pan: -0.2, gain: 1, rev: 0.2 });
    const br2 = S.part('metais2', I.brass, { pan: 0.25, gain: 0.7, rev: 0.2 });
    const sl = S.part('baixo', I.slap, { gain: 0.75 });
    const ck = S.part('guitarra', I.chank, { pan: 0.35, gain: 0.25, corte: 4000 });
    const st = S.part('acordes', I.stab, { pan: -0.3, gain: 0.22, corte: 3500 });
    const pad = S.part('pad', I.pad, { gain: 0.8, rev: 0.35 });
    const sino = S.part('sinos', I.bell, { pan: -0.3, gain: 1.6, rev: 0.35 });
    const plim = S.part('plim', I.bell, { pan: 0.3, gain: 2, echo: { rows: 2, fb: 0.35, mix: 0.35 }, rev: 0.4 });
    const glk = S.part('glock', I.bell, { pan: 0.3, gain: 1.2, echo: { rows: 2, fb: 0.3, mix: 0.3 }, rev: 0.3 });
    const k = S.part('bumbo', I.kick, { drum: true, gain: 1 });
    const sn = S.part('caixa', I.snare, { drum: true, gain: 0.5 });
    const hh = S.part('chimbal', I.hat, { drum: true, pan: 0.3, gain: 0.45 });
    const gz = S.part('guizos', I.sleigh, { drum: true, pan: 0.4, gain: 3 });
    const cl = S.part('clap', I.clap808.com({ ganho: 0.55, corte: 6800, sala: 0.3 }), { drum: true, gain: 1.1 });
    const tm = S.part('toms', I.tom, { drum: true, gain: 0.6 });
    const ti = S.part('timpano', I.timp, { drum: true, gain: 0.32, rev: 0.2 });
    const cr = S.part('prato', I.crash, { drum: true, pan: 0.2, gain: 0.5 });
    const bola = S.part('bola', I.block, { drum: true, gain: 3.5, rev: 0.5 });
    const porta = S.part('porta', I.block, { drum: true, gain: 2, rev: 0.25 });
    const ox = S.part('torcida', torcida(2.6, 0.08, 1.4), { drum: true, gain: 0.55, rev: 0.25 });

    const groove = (b, ch, forte = 1) => {
        drum(k, b, 1, 'X.....x...X..x..', { vel: forte });
        drum(sn, b, 1, '....X..o.o..X..o', { vel: forte });
        drum(hh, b, 1, 'x.xx.x.xx.xx.x.x', { vel: forte });
        drum(cl, b, 1, '....X.......X...', { vel: forte });
        drum(gz, b, 1, 'xoxoXoxoxoxoXoxo', { vel: forte });
        bass(sl, b, ch, '0:2 8:1~ 0:1 5:2 s:2 0:2 8:2 5:2 3:2');
        stabs(ck, b, ch, '..x...x...x...x.', { low: 64 });
    };

    // 0-3 SOZINHO: a caixinha em Lá menor, meio tempo; a bola na parede (tum... tum)
    mel(cx, 0, ['E5:4 E5:4 E5:8', 'E5:4 E5:4 E5:8', 'E5:4 G5:4 C5:6 D5:2', 'E5:12 r:4']);
    const triste = ['Am', 'Dm', 'F', 'E7'];
    for (let b = 0; b < 4; b++) {
        padChord(pad, b, triste[b], 16, { low: 52, vel: 0.45 });
        drum(bola, b, 1, 'x.......x.......', { pitch: -12, vel: 0.6 });
    }
    // 4-5 TOC TOC: silêncio, a porta e o rufar
    drum(porta, 4, 1, 'X..X............', { pitch: -8 });
    drum(porta, 5, 1, 'X..X............', { pitch: -8 });
    drum(sn, 5, 1, '........xxxxXXXX');
    drum(gz, 5, 1, '............xxXX');
    mel(ld, 5, ['r:8 G4:1 A4:1 B4:1 C5:1 D5:1 E5:1 F5:1 F#5:1']);

    // 6-7 SURPRESA!
    groove(6, 'C');
    groove(7, 'G7');
    drum(cr, 6, 1, 'X...............');
    drum(ti, 6, 1, 'X...............');
    drum(ox, 6, 1, 'X...............');
    stabs(st, 6, 'C', 'X...............', { low: 60 });
    mel(br, 6, [GANCHO.em()]);
    mel(br2, 6, [GANCHO.em()], { harm: thirdBelow(MAJOR(0)) });
    drum(cl, 6, 1, GANCHO.palmas);
    mel(ld, 7, ['r:8 C5:1 D5:1 E5:2 G5:2 A5:2']);

    // 8-17 OS PRESENTES: 2 compassos por parente. Compasso A: o presente cai (baque no 1) e abre (plim no 3);
    // compasso B: a novidade. O lead canta o jingle no A, os metais respondem com o gancho no B.
    const CH = ['C', 'Am7', 'Fmaj7', 'G7'];
    for (let p = 0; p < 5; p++) {
        const a = 8 + p * 2;
        groove(a, CH[(p * 2) % 4]);
        groove(a + 1, CH[(p * 2 + 1) % 4]);
        drum(tm, a, 1, 'X...............', { pitch: -8 });
        drum(ti, a, 1, 'X...............');
        mel(plim, a, ['r:8 C7:1 E7:1 G7:1 C8:5']);
        drum(cr, a + 1, 1, 'X...............');
        mel(ld, a, [p % 2 ? 'E5:2 G5:2 C5:3 D5:1 E5:8' : 'E5:2 E5:2 E5:4 E5:2 E5:2 E5:4']);
        mel(br, a + 1, [GANCHO.em({ grau: p % 2 ? 3 : 0 })]);
        mel(br2, a + 1, [GANCHO.em({ grau: p % 2 ? 3 : 0 })], { harm: thirdBelow(MAJOR(0)) });
        drum(cl, a + 1, 1, GANCHO.palmas);
        arp(glk, a + 1, CH[(p * 2 + 1) % 4], { low: 76, step: 2, rows: 16, vel: 0.45 });
    }
    // 18 virada pra festa
    groove(18, 'G7');
    drum(sn, 18, 1, '....X..o.oXXXXXX');
    drum(tm, 18, 1, '........XxXxXXXX');
    mel(ld, 18, ['F5:2 F5:2 F5:3 F5:1 F5:2 E5:2 E5:2 E5:1 E5:1']);

    // 19-21 A FESTA: sobe um tom, toms, torcida, o jingle nos metais
    const D = ['D', 'Bm7', 'Gmaj7'];
    for (let j = 0; j < 3; j++) groove(19 + j, D[j]);
    drum(cr, 19, 1, 'X...............');
    drum(ox, 19, 1, 'X...............');
    drum(tm, 19, 1, 'XxXxXxXxXxXxXxXx');
    mel(br, 19, ['F#5:2 F#5:2 F#5:4 F#5:2 F#5:2 F#5:4', 'F#5:2 A5:2 D5:3 E5:1 F#5:8']);
    mel(br2, 19, ['D5:2 D5:2 D5:4 D5:2 D5:2 D5:4', 'D5:2 F#5:2 A4:3 C#5:1 D5:8']);
    mel(ld, 19, ['F#5:2 F#5:2 F#5:4 F#5:2 F#5:2 F#5:4', 'F#5:2 A5:2 D5:3 E5:1 F#5:8'], { vel: 0.7 });
    drum(ox, 21, 1, 'X...............');
    drum(cr, 21, 1, 'X...............');
    mel(ld, 21, ['G5:2 G5:2 G5:3 G5:1 G5:2 F#5:2 F#5:2 F#5:1 F#5:1']);
    drum(sn, 21, 1, '....X..o.oXXXXXX');
    arp(glk, 19, 'Dadd9', { low: 74, step: 1, rows: 16, vel: 0.6 });
    arp(glk, 20, 'Gmaj7', { low: 74, step: 1, rows: 16, vel: 0.6 });

    // 22: uma batida de silêncio e o SOC-CER-MON em Ré bate com o logo
    const g = GANCHO.em({ tom: 2 })
        .split(' ')
        .filter((x) => !x.startsWith('r'))
        .join(' ');
    mel(br, 22, [`r:4 ${g}`]);
    mel(br2, 22, [`r:4 ${g}`], { harm: thirdBelow(MAJOR(2)) });
    mel(ld, 22, [`r:4 ${g}`], { vel: 0.8 });
    drum(cl, 22, 1, '....x..x..x.....');
    drum(k, 22, 1, '....X..X..X.....');
    drum(ti, 22, 1, '....X.....X.....');
    drum(cr, 22, 1, '....X...........');
    drum(ox, 22, 1, '....X...........');
    // 23: acorde final
    drum(cr, 23, 1, 'X...............');
    drum(k, 23, 1, 'X...............');
    drum(ti, 23, 1, 'X...............');
    drum(gz, 23, 1, 'XxXxXxXxXxXo....');
    padChord(pad, 23, 'Dadd9', 24, { low: 50, vel: 0.8 });
    padChord(sino, 23, 'D', 16, { low: 62, n: 3, vel: 0.9 });
    stabs(st, 23, 'Dadd9', 'X...............', { low: 62 });
    mel(br, 23, ['D6:12 r:4']);
    mel(br2, 23, ['A5:12 r:4']);
    bass(sl, 23, 'D', '0:8 r:8');
    arp(glk, 23, 'Dadd9', { low: 74, step: 1, rows: 12, vel: 0.5 });
    return S;
}
