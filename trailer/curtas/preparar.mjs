// Curtas promocionais: monta trailer/curtas/midia/ (fora do git) com o que as duas cenas usam, tudo tirado do jogo:
// folhas PMD da quadra (public/assets/field) + sprites.js (quadros, durações do AnimData e o pé de cada animação),
// retratos, logo, fonte, a bola, e a música de cada curta (musica.mjs) já em −14 LUFS.
//   [JOGO=<checkout da main>] node trailer/curtas/preparar.mjs [música ...]   (da raiz do repo; pela fila: scripts/pesado.sh na frente)
// Com nomes (ex.: `news`), só refaz essas músicas; os sprites, retratos e o resto saem sempre.
// JOGO: de onde vêm os assets (o atlas extra com o Sleep só existe da 0.9.x em diante; padrão: este checkout).
import { execFileSync, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from 'node:fs';

const OUT = 'trailer/curtas/midia';
const JOGO = process.env.JOGO ?? '.';
const A = `${JOGO}/public/assets`;
// 143 Snorlax e 25 Pikachu (curta 1) · pênaltis: nossos 6 Charizard, 7 Squirtle, 54 Psyduck, 1 Bulbasaur, 25 Pikachu
// e o goleiro 107 Hitmonchan; deles 94 Gengar, 68 Machamp, 65 Alakazam, 124 Jynx, 150 Mewtwo e o goleiro 76 Golem ·
// torcida (de costas, embaixo da tela)
// EP 2: 129 Magikarp (e a roleta usa os retratos) · EP 3: 95 Onix (a 3ª tentativa do Ditto)
// EP 2 do Vestiário: 100 Voltorb (a bola que não é bola) · Soccermon News: 65 Alakazam, 52 Meowth (torcida) e 137 Porygon
// News #1 (testes de apresentador, 15/11): 26 Raichu (o Machamp, 68, já estava), 55 Golduck e 67 Machoke (o parceiro escolhido;
// o terno sai do news-01/teste-machoke/terno.mjs)
// News #2: 10 Caterpie (com a Eviolite), 12 Butterfree e 5 Charmeleon (o ex-capitão; o Machamp, 68, já estava)
const ESPECIES = [143, 25, 6, 7, 54, 1, 107, 94, 68, 65, 124, 150, 76, 129, 132, 4, 95, 100, 137, 26, 55, 67, 10, 12, 5];
export const TORCIDA = [39, 52, 133, 35, 79, 4, 104, 37, 16, 43, 60, 113, 132, 19];
const RETRATOS = ['52-dizzy', '143-surprised', '143', '25', '25-joyous', '150', '107', '129', '129-joyous', '129-surprised', '6', '7', '94', '1', '39', '54', '113', '132', '95', '79', '129-crying', '129-determined', '143-determined', '143-happy', '150-determined', '25-happy',
    // A foto: os closes falando (o Psyduck gritando, o Pikachu, o Magikarp gritando, o Squirtle marrento)
    '54-shouting', '25-shouting', '129-shouting', '7-determined',
    // o EP inteiro: o Ditto (EU TAMBÉM!) e o Jigglypuff (DEIXA QUE EU ANIMO)
    '132-joyous', '39-inspired',
    // Saco de bolas: o Voltorb
    '100', '100-angry',
    // News #1: a dupla Raichu e Golduck, os retratos na caixa de fala
    '26-happy', '26-joyous', '26-determined', '55', '55-happy', '55-determined', '67', '67-happy', '67-determined',
    // News #1 v8: o retrato com expressão em toda fala (Raichu, Machoke, Meowth, Psyduck e Magikarp)
    '26', '26-inspired', '26-sigh', '67-surprised', '67-joyous', '52-surprised', '52-happy', '52-joyous', '54-sigh', '54-joyous',
    // News #2: o Charmeleon convidado
    '5-sigh', '5-joyous'];
const SO = process.argv.slice(2); // só estas músicas (vazio = todas)

mkdirSync(`${OUT}/sp`, { recursive: true });
mkdirSync(`${OUT}/som`, { recursive: true });
const pmd = JSON.parse(readFileSync(`${JOGO}/src/data/pmd-anims.json`, 'utf8'));
const pes = JSON.parse(readFileSync(`${JOGO}/src/data/sprite-feet.json`, 'utf8'));

/** Quadros de cada animação e direção, na ordem: rects[dir] = [[x, y], ...]. */
function quadros(json, nome, info) {
    const rects = [];
    for (let d = 0; d < info.rows; d++)
        rects.push(
            Array.from({ length: info.frames }, (_, i) => {
                const f = json.frames[`${nome}/${d}/${i}`].frame;
                return [f.x, f.y];
            }),
        );
    return rects;
}

const SPR = {};
for (const id of [...ESPECIES, ...TORCIDA]) {
    const json = JSON.parse(readFileSync(`${A}/field/${id}.json`, 'utf8'));
    copyFileSync(`${A}/field/${id}.png`, `${OUT}/sp/${id}.png`);
    const anims = {};
    for (const [nome, info] of Object.entries(pmd[id].anims))
        anims[nome] = {
            w: info.frameWidth,
            h: info.frameHeight,
            dur: info.durations,
            pe: pes[id]?.[nome] ?? 0.75,
            hit: info.hitFrame ?? 0,
            rects: quadros(json, nome, info),
        };
    SPR[id] = { folha: `midia/sp/${id}.png`, tam: [json.meta.size.w, json.meta.size.h], sombra: pmd[id].shadowSize, anims };
}
// Sleep do Snorlax (atlas extra, uma direção só)
{
    const json = JSON.parse(readFileSync(`${A}/field/extra/143.json`, 'utf8'));
    copyFileSync(`${A}/field/extra/143.png`, `${OUT}/sp/143x.png`);
    const info = json.anims.Sleep;
    SPR['143x'] = {
        folha: 'midia/sp/143x.png',
        tam: [json.meta.size.w, json.meta.size.h],
        sombra: 2,
        anims: { Sleep: { w: info.frameWidth, h: info.frameHeight, dur: info.durations, pe: info.foot, rects: quadros(json, 'Sleep', info) } },
    };
}
writeFileSync(`${OUT}/sprites.js`, `window.SPR = ${JSON.stringify(SPR)};\nwindow.TORCIDA = ${JSON.stringify(TORCIDA)};\n`);

for (const r of RETRATOS) copyFileSync(`${A}/portraits/${r}.png`, `${OUT}/${r}.png`);
copyFileSync(`${A}/ui/logo.svg`, `${OUT}/logo-horizontal.svg`);
copyFileSync(`${A}/ui/simbolo.svg`, `${OUT}/logo-simbolo.svg`);
copyFileSync(`${JOGO}/public/fonts/Galmuri11-Bold.woff2`, `${OUT}/Galmuri11-Bold.woff2`);

// música: a peça editada na partitura, normalizada pra −14 LUFS (2 passadas do loudnorm, ganho linear)
execFileSync('node', ['trailer/curtas/musica.mjs', `${OUT}/som`, ...SO], { stdio: 'inherit' });
for (const nome of ['snorlax', 'penaltis', 'magikarp', 'ditto', 'amigos', 'atrasado', 'foto', 'paredao', 'bolas', 'news', 'news2']) {
    if (SO.length && !SO.includes(nome)) continue;
    const wav = `${OUT}/som/${nome}.wav`;
    const err = spawnSync('ffmpeg', ['-hide_banner', '-i', wav, '-af', 'loudnorm=I=-14:TP=-1:LRA=11:print_format=json', '-f', 'null', '-'], {
        encoding: 'utf8',
    }).stderr;
    const m = JSON.parse(err.slice(err.lastIndexOf('{'), err.lastIndexOf('}') + 1));
    const ln = `loudnorm=I=-14:TP=-1:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true`;
    execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', wav, '-af', `${ln},aresample=48000`, `${OUT}/som/${nome}-14.wav`]);
    console.log(nome, `medido ${m.input_i} LUFS → −14`);
}
// News #1 v8: a dupla de terno (o Raichu com a gola 1 linha mais baixa e o Machoke, os dois no marinho do Machoke) e a
// linha do tempo com os blips (news-falas.js e news-voz.wav)
{
    const { vestir: vestirRaichu } = await import('./news-01/teste-gravata/gravata.mjs');
    const { CORES, FOLHA, vestir } = await import('./news-01/teste-machoke/terno.mjs');
    await vestirRaichu(26, '-', `${OUT}/sp/26.png`, `${OUT}/sp/26-terno.png`, CORES.marinho, null, 1);
    await vestir(FOLHA, `${OUT}/sp/67-terno.png`, 'marinho');
    execFileSync('node', ['trailer/curtas/news-01/linha.mjs', `${OUT}/som`], { stdio: 'inherit' });
    execFileSync('node', ['trailer/curtas/news-02/linha.mjs', `${OUT}/som`], { stdio: 'inherit' });
}
// cada curta é uma pasta do HyperFrames (uma composição raiz por pasta) com midia/ apontando pra cá
for (const c of ['snorlax', 'penaltis', 'magikarp', 'ditto', 'amigos', 'vestiario-atrasado', 'vestiario-foto', 'confessionario-paredao', 'vestiario-bolas', 'news-01', 'vestiario-amigo']) if (!existsSync(`trailer/curtas/${c}/midia`)) symlinkSync('../midia', `trailer/curtas/${c}/midia`);
console.log('midia pronta');
