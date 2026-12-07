// Trilha do trailer da 0.11.0 (Natal, 07/12/2026): "frenético, nada comportado". A música conta a cena, compasso a
// compasso (172 BPM, 1 compasso = 1,395 s; o vídeo corta na batida):
//  0     groove a toda (Tauros corre e chuta)
//  1     GOL no ginásio vazio: o SOC-CER-MON nos metais, sem torcida, e uma palma solitária ecoando (rodada 2,
//        07/12: o Tauros sozinho no Natal; a torcida só aparece no fim, quando a família dele chega)
//  2-4   a banda PARA: só a porta batendo (BAM no 1), um tique que acelera e, no 4, o rufar e a subida cromática
//  5-8   ESTOURO: o funk de Natal. O lead canta "Jingle Bells" (James Lord Pierpont, 1857, domínio público) e os metais
//        respondem com o gancho (pergunta e resposta); guizos em semicolcheia, clap 808. As partes da atualização
//        cortam na batida.
//  9     a manada: sobe um tom (Ré) com os toms rufando e o "jingle" nos metais
//  10    a família chegou: a torcida enfim, e o lead termina o "jingle" ("E MUITO MAIS!")
//  11    uma batida de silêncio (a tela preta) e o SOC-CER-MON em Ré bate com o logo
//  12    acorde final com sinos, guizos sacudindo e prato.
// Dó maior → Ré maior. Sem loop (jingle de vídeo).
import { arp, bass, drum, GANCHO, I, MAJOR, mel, padChord, Song, stabs, thirdBelow } from '../synth.mjs';
import { torcida } from './livre-ginasio.mjs';

export const meta = { titulo: 'Trailer 0.11 (Natal, frenético)', tela: 'Vídeo: trailer da 0.11.0', lufs: -14 };

export const BPM = 172;

export default function trailer011() {
    const S = new Song({ bpm: BPM, bars: 13, swing: 0.08, tail: 2.2 });
    const ld = S.part('lead', I.lead, { pan: 0.1, gain: 0.9, echo: { rows: 3, fb: 0.2, mix: 0.15 }, rev: 0.15 });
    const br = S.part('metais', I.brass, { pan: -0.2, gain: 1, rev: 0.2 });
    const br2 = S.part('metais2', I.brass, { pan: 0.25, gain: 0.7, rev: 0.2 });
    const sl = S.part('baixo', I.slap, { gain: 0.75 });
    const ck = S.part('guitarra', I.chank, { pan: 0.35, gain: 0.25, corte: 4000 });
    const st = S.part('acordes', I.stab, { pan: -0.3, gain: 0.22, corte: 3500 });
    const pad = S.part('pad', I.pad, { gain: 0.8, rev: 0.3 });
    const sino = S.part('sinos', I.bell, { pan: -0.3, gain: 1.6, rev: 0.35 });
    const glk = S.part('glock', I.bell, { pan: 0.3, gain: 1.2, echo: { rows: 2, fb: 0.3, mix: 0.3 }, rev: 0.3 });
    const k = S.part('bumbo', I.kick, { drum: true, gain: 1 });
    const sn = S.part('caixa', I.snare, { drum: true, gain: 0.5 });
    const hh = S.part('chimbal', I.hat, { drum: true, pan: 0.3, gain: 0.45 });
    const gz = S.part('guizos', I.sleigh, { drum: true, pan: 0.4, gain: 3 });
    const cl = S.part('clap', I.clap808.com({ ganho: 0.55, corte: 6800, sala: 0.3 }), { drum: true, gain: 1.1 });
    const tm = S.part('toms', I.tom, { drum: true, gain: 0.6 });
    const ti = S.part('timpano', I.timp, { drum: true, gain: 0.32, rev: 0.2 });
    const cr = S.part('prato', I.crash, { drum: true, pan: 0.2, gain: 0.5 });
    const bl = S.part('tique', I.block, { drum: true, pan: 0.2, gain: 1.6 });
    const solo = S.part('palma solitária', I.clap808.com({ ganho: 0.5, corte: 6500, sala: 0.9 }), {
        drum: true,
        gain: 0.9,
        rev: 0.7,
        echo: { rows: 3, fb: 0.45, mix: 0.4 },
    });
    const ox = S.part('torcida', torcida(2.6, 0.08, 1.4), { drum: true, gain: 0.55, rev: 0.25 });

    const groove = (b, ch, { forte = 1, guizo = true } = {}) => {
        drum(k, b, 1, 'X.....x...X..x..', { vel: forte });
        drum(sn, b, 1, '....X..o.o..X..o', { vel: forte });
        drum(hh, b, 1, 'x.xx.x.xx.xx.x.x', { vel: forte });
        drum(cl, b, 1, '....X.......X...', { vel: forte });
        if (guizo) drum(gz, b, 1, 'xoxoXoxoxoxoXoxo', { vel: forte });
        bass(sl, b, ch, '0:2 8:1~ 0:1 5:2 s:2 0:2 8:2 5:2 3:2');
        stabs(ck, b, ch, '..x...x...x...x.', { low: 64 });
    };

    // 0: groove a toda, metais com a frase de entrada
    groove(0, 'C7', { guizo: false });
    mel(br, 0, ['r:8 C5:1 D5:1 E5:2 G5:2 A5:2']);
    // 1: GOL
    drum(cr, 1, 1, 'X...............');
    drum(ti, 1, 1, 'X.....X.........');
    drum(k, 1, 1, 'X.....X.........');
    stabs(st, 1, 'C6', 'X.....X.........', { low: 60 });
    mel(br, 1, [GANCHO.em()]);
    mel(br2, 1, [GANCHO.em()], { harm: thirdBelow(MAJOR(0)) });
    drum(hh, 1, 1, 'x.x.x.x.x.x.x...');
    drum(solo, 1, 1, '............X...');

    // 2-4: a banda para; a porta bate no 1, o tique acelera, o rufar sobe
    for (const [i, b] of [2, 3, 4].entries()) {
        drum(k, b, 1, 'X...............', { vel: 0.9 + i * 0.05 });
        drum(ti, b, 1, 'X...............', { vel: 0.8 + i * 0.1 });
        drum(tm, b, 1, 'X...............', { pitch: -6 });
        padChord(pad, b, i < 2 ? 'Csus4' : 'G7sus4', 16, { low: 48, vel: 0.35 + i * 0.1 });
    }
    drum(bl, 2, 1, '....x...x...x...');
    drum(bl, 3, 1, '....x.x.x.x.x.x.');
    drum(bl, 4, 1, '..xxxxxx........');
    drum(sn, 4, 1, '....xoxoxxxxXXXX');
    drum(gz, 4, 1, '........xxxxXXXX');
    mel(ld, 4, ['r:4 G4:1 G#4:1 A4:1 A#4:1 B4:1 C5:1 C#5:1 D5:1 D#5:1 E5:1 F5:1 F#5:1']);

    // 5-8: ESTOURO: o funk de Natal. Jingle Bells no lead, o gancho dos metais respondendo
    const CH = ['C', 'Am7', 'Fmaj7', 'G7'];
    for (let j = 0; j < 4; j++) groove(5 + j, CH[j], { forte: 1 });
    drum(cr, 5, 1, 'X...............');
    drum(ti, 5, 1, 'X...............');
    drum(ox, 5, 1, 'X...............');
    mel(ld, 5, ['E5:2 E5:2 E5:4 E5:2 E5:2 E5:4', 'E5:2 G5:2 C5:3 D5:1 E5:8']);
    mel(br, 6, ['r:8 r:4 C5:1 E5:1 G5:2']);
    mel(br, 7, [GANCHO.em({ grau: 3 })]);
    mel(br2, 7, [GANCHO.em({ grau: 3 })], { harm: thirdBelow(MAJOR(0)) });
    drum(cl, 7, 1, GANCHO.palmas);
    mel(ld, 8, ['F5:2 F5:2 F5:3 F5:1 F5:2 E5:2 E5:2 E5:1 E5:1']);
    arp(glk, 5, 'Cadd9', { low: 76, step: 2, rows: 16, vel: 0.5 });
    arp(glk, 6, 'Am7', { low: 76, step: 2, rows: 16, vel: 0.5 });
    arp(glk, 7, 'Fmaj7', { low: 76, step: 2, rows: 16, vel: 0.5 });
    arp(glk, 8, 'G7', { low: 74, step: 1, rows: 16, vel: 0.6 });
    for (let j = 0; j < 4; j++) padChord(sino, 5 + j, CH[j], 4, { low: 64, n: 2, vel: 0.6 });
    drum(sn, 8, 1, '....X..o.oXXXXXX');

    // 9: a manada: sobe um tom (Ré), toms rufando, o jingle nos metais
    groove(9, 'D7', { forte: 1 });
    drum(tm, 9, 1, 'XxXxXxXxXxXxXxXx');
    drum(cr, 9, 1, 'X...............');
    mel(br, 9, ['F#5:2 F#5:2 F#5:4 F#5:2 F#5:2 F#5:4']);
    mel(br2, 9, ['D5:2 D5:2 D5:4 D5:2 D5:2 D5:4']);
    mel(ld, 9, ['F#5:2 F#5:2 F#5:4 F#5:2 F#5:2 F#5:4'], { vel: 0.7 });

    // 10: a família chegou: a torcida enfim, o lead fecha o jingle em Ré
    groove(10, 'D', { forte: 1 });
    drum(cr, 10, 1, 'X...............');
    drum(ox, 10, 1, 'X...............');
    drum(cl, 10, 1, 'X...X...X...X...');
    mel(ld, 10, ['F#5:2 A5:2 D5:3 E5:1 F#5:8']);
    mel(br, 10, ['r:8 D5:2 F#5:2 A5:4']);
    mel(br2, 10, ['r:8 A4:2 D5:2 F#5:4']);
    arp(glk, 10, 'Dadd9', { low: 74, step: 1, rows: 16, vel: 0.6 });
    padChord(sino, 10, 'D', 8, { low: 62, n: 3, vel: 0.8 });

    // 11: uma batida de silêncio e o SOC-CER-MON em Ré bate com o logo
    const g = GANCHO.em({ tom: 2 })
        .split(' ')
        .filter((x) => !x.startsWith('r'))
        .join(' ');
    mel(br, 11, [`r:4 ${g}`]);
    mel(br2, 11, [`r:4 ${g}`], { harm: thirdBelow(MAJOR(2)) });
    mel(ld, 11, [`r:4 ${g}`], { vel: 0.8 });
    drum(cl, 11, 1, '....x..x..x.....');
    drum(k, 11, 1, '....X..X..X.....');
    drum(ti, 11, 1, '....X.....X.....');
    drum(cr, 11, 1, '....X...........');
    drum(ox, 11, 1, '....X...........');
    // 12: acorde final
    drum(cr, 12, 1, 'X...............');
    drum(k, 12, 1, 'X...............');
    drum(ti, 12, 1, 'X...............');
    drum(gz, 12, 1, 'XxXxXxXxXxXo....');
    padChord(pad, 12, 'Dadd9', 24, { low: 50, vel: 0.8 });
    padChord(sino, 12, 'D', 16, { low: 62, n: 3, vel: 0.9 });
    stabs(st, 12, 'Dadd9', 'X...............', { low: 62 });
    mel(br, 12, ['D6:12 r:4']);
    mel(br2, 12, ['A5:12 r:4']);
    bass(sl, 12, 'D', '0:8 r:8');
    arp(glk, 12, 'Dadd9', { low: 74, step: 1, rows: 12, vel: 0.5 });
    return S;
}
