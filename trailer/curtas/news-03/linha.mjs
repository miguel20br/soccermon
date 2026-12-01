// Soccermon News #3 (28/11, a partir da edição especial): a linha do tempo inteira sai daqui. O index.html lê o news3-falas.js
// (window.LINHA) e a trilha (news-03/trilha.mjs) importa este módulo, então a cena, os blips e a música não desencontram.
//   node trailer/curtas/news-03/linha.mjs <pasta>   → <pasta>/news3-falas.js e <pasta>/news3-voz.wav (os blips)
// Regra de leitura (v9): a caixa digita 1 letra a cada 25 ms (2x a v8) e segura 0,15 s depois de pontuação no meio da
// frase; cada fala fica no mínimo 2,7 s na tela contando a digitação e no mínimo 1,8 s inteira depois de digitar; a
// caixa tem a largura toda (~55 letras em 2 linhas), então quase toda fala é 1 página só (a que não cabe vira 2: a de
// antes fica inteira 1,2 s). Cada bloco novo (manchete nova) começa na batida (0,5 s, 120 BPM) e o texto entra 0,3 s
// depois da manchete.
// v10, a regra de ritmo do Miguel: "texto, coisinha, texto". Entre os blocos de fala entra um beat visual (BEATS) de 0,8 a
// 1,5 s sem texto nenhum: a caixa fecha, a manchete sai e só fica a imagem (uma reação, uma gag ou a transição).
// v11: o gancho passa de 2 s pra 2,5 s (a manchete maior); todo o resto anda junto +0,5 s, sem cortar fala nem pausa.
import { readFileSync, writeFileSync } from 'node:fs';

export const DT = 0.025;
export const PAUSA = 0.15;
export const MINIMO = 2.7; // a fala inteira na tela, contando a digitação
export const CHEIA = 1.4; // v3: era 1,6 (o mínimo de 2,7 s por fala continua) // inteira, depois de digitar (v2: era 1,8; o mínimo de 2,7 s por fala continua)
export const PAGINA = 1.2;
export const RESPIRO = 0.55; // v3: a manchete chega (0,36 s) antes de a caixa abrir
export const RESPIRO_C = 0.3; // v3: depois de um corte de cena (o fade de 0,25 s termina antes)
export const TROCA = 0.1;
const BATIDA = 0.25; // v2: os blocos começam no quarto de compasso (era a batida de 0,5 s): menos espera
const SAIDA_ = 0.25; // = SAIDA (o gancho termina 0,25 s antes, pra o vídeo sair seco na vinheta)
const r3 = (x) => +x.toFixed(3);

let t = 0;
/** Instantes marcados (s). */
export const M = {};
/** Os blocos: { nome, manchete, s }. */
export const BLOCOS = [];
/** Os beats sem texto: { nome, s, z, oque }. */
export const BEATS = [];
/** As falas: { id, quem, rostos: [[t, rosto]], s, a, z, paginas: [{ texto, ini, chars, fim, ate }] }. */
export const FALAS = [];

const fechaBeat = () => {
    const b = BEATS.at(-1);
    if (b && b.z == null) b.z = r3(t);
};
function bloco(nome, manchete) {
    t = Math.ceil(t / BATIDA - 1e-6) * BATIDA;
    fechaBeat();
    BLOCOS.push({ nome, manchete, s: r3(t) });
    M[nome] = r3(t);
}
function digita(texto, t0, respiro = {}) {
    const cs = Array.from(texto);
    let u = t0;
    // v2: `respiro` = { trecho: s }: a caixa segura s segundos antes da 1ª letra do trecho (o "E tirei... outro" do Meowth)
    const antes = new Map(Object.entries(respiro).filter(([tr]) => texto.includes(tr)).map(([tr, d]) => [Array.from(texto.slice(0, texto.indexOf(tr))).length, d]));
    const chars = cs.map((c, i) => {
        u += antes.get(i) ?? 0;
        const at = r3(u);
        u += DT + (/[!,.?:…]/.test(c) && i > 0 && i < cs.length - 1 && cs[i + 1] === ' ' ? PAUSA : 0);
        return at;
    });
    return { chars, fim: r3(u) };
}
/** Uma fala: `rosto` é o retrato do PMD, ou [[rosto, letra], ...] pra trocar a expressão no meio (na letra n da 1ª página). */
function fala(id, quem, rosto, texto, { manchete = false, corte = false, respiro = {} } = {}) {
    fechaBeat();
    const s = t;
    const d0 = manchete ? RESPIRO : corte ? RESPIRO_C : TROCA;
    let a = s + d0;
    const pgs = [texto].flat();
    const paginas = pgs.map((tx, k) => {
        const { chars, fim } = digita(tx, a, respiro);
        const ate = r3(k === pgs.length - 1 ? Math.max(fim + CHEIA, s + d0 + MINIMO) : fim + PAGINA);
        const p = { texto: tx, ini: r3(a), chars, fim, ate };
        a = ate + TROCA;
        return p;
    });
    const rostos = typeof rosto === 'string' ? [[paginas[0].ini, rosto]] : rosto.map(([r, n]) => [paginas[0].chars[n], r]);
    const f = { id, quem, rostos, s: r3(s), a: paginas[0].ini, z: paginas.at(-1).ate, paginas };
    FALAS.push(f);
    M[id] = f.s;
    t = f.z;
    return f;
}
const pausa = (nome, d) => {
    M[nome] = r3(t);
    t += d;
};
/** Um beat sem texto de `d` s (o bloco seguinte ainda pode esticar até a batida). */
const beat = (nome, d, oque, limpa = false) => {
    fechaBeat();
    BEATS.push({ nome, s: r3(t), z: null, oque, limpa });
    M[nome] = r3(t);
    t += d;
};
/** Quando aparece a 1ª letra de `trecho` na fala (procura em todas as páginas). */
export const letra = (f, trecho) => {
    for (const p of f.paginas) {
        if (p.texto.includes(trecho)) return p.chars[Array.from(p.texto.slice(0, p.texto.indexOf(trecho))).length];
    }
    throw new Error(`"${trecho}" não está na fala ${f.id}`);
};

// ===================== o roteiro (News #3 v4, 01/12: as falas do Miguel, sem cara de IA; v3: o roteiro-v3.md) =====================
// v3: tela limpa, uma coisa por vez. A caixa só abre com a cena parada: depois da manchete chegar (RESPIRO_M) e depois
// de um corte de cena (`corte`); os VTs que são o assunto rodam nos beats, sem caixa. O Ditto decorando o estúdio em 4
// beats sem texto (ditto1..ditto4). Agenda com "vai" (regra do Miguel).
bloco('gancho', 'JIGGLYPUFF É ACUSADA DE VANDALISMO');
t += 2.5;
bloco('vinheta', null);
t += 2.5; // a vinheta C (a cartinha girando e virando o logo), com o #3
bloco('abertura', 'SOCCERMON NEWS #3');
const f1 = fala('f1', 'raichu', '26-happy', 'Boa noite, Kanto! Eu sou o Raichu…', { manchete: true });
const f2 = fala('f2', 'machoke', '67-happy', '…e eu sou o Machoke. Começa agora o Soccermon News!');
const f3 = fala('f3', 'raichu', '26-determined', 'Edição especial hoje. Vem com a gente.');
beat('ditto1', 1.5, 'o Ditto sobe na escada com o festão, a escada balança e ele cai pra fora do quadro (BOING)', true);
bloco('escalada', 'HOJE NO SOCCERMON NEWS');
export const CARTELAS = [0, 1, 2, 3].map((k) => r3(t + 0.5 + 1.0 * k)); // a vinheta curta abre (0,5 s), 4 cartelas de 1,0 s
t += 4.5;
bloco('plantao', 'PLANTÃO');
beat('bMenu', 1.5, 'o VT do menu nevando, sem caixa');
const f4 = fala('f4', 'raichu', '26-joyous', ['Chegou o Natal no Soccermon!', 'Teremos previsão de neve no menu e músicas novas!'], { corte: true });
beat('bGorro', 0.75, 'a varrida: o Machoke volta de gorro e o telão troca pro Estádio com o capitão de gorro');
const f5 = fala('f5', 'machoke', '67-joyous', ['Também vários Pokémon ganharam gorros de Natal…', 'inclusive eu!']);
beat('ditto2', 1.5, 'o festão torto pisca fora de ritmo, uma lâmpada estoura, o Ditto na escada dá um joinha', true);
beat('bRua', 0.6, 'a câmera chega perto do telão, ele chia e abre na quadra');
bloco('aovivo', 'AO VIVO');
const f7 = fala('f7', 'raichu', '26', 'Agora, ao vivo da quadra, o nosso repórter Meowth.', { manchete: true });
beat('bCheia', 0.4, 'a quadra abre em tela cheia');
const f8 = fala('f8', 'meowth', '52-happy', 'Boa noite! Essa atualização trouxe 27 sinergias secretas.');
beat('bFaixa', 0.9, 'a faixa REVANCHE DE VERMILION aparece atrás do Meowth (e para)');
const f9 = fala('f9', 'meowth', '52-joyous', ['Sinergia é o bônus de quem joga junto.', 'A secreta só aparece quando acontece.']);
const f10 = fala('f10', 'raichu', '26-inspired', 'E quais são?', { corte: true });
const f11 = fala('f11', 'meowth', '52-happy', 'Se eu te contasse aí não seria secreta!', { corte: true });
beat('bSegredo', 0.6, 'o Meowth faz a pose e pisca');
bloco('comemora', 'COMEMORAÇÕES NOVAS');
/** As comemorações, um VT por vez (o tempo de cada uma sai do clipes.mjs: a ação inteira, de 1,5 a 2 s). */
export const COMEMORA = [['charizard', 1.5], ['squirtle', 1.8], ['meowth', 1.5], ['voltorb', 1.6], ['cubone', 1.5], ['kadabra', 1.5]];
for (const [nome, d] of COMEMORA) beat(`c-${nome}`, d, `o VT da comemoração do ${nome}`);
beat('bSlowGol', 0.6, 'o gol do Slowpoke');
beat('bSlow', 2.0, 'o Slowpoke parado com os "..." (2 s)');
beat('bSlowTelao', 1.1, 'a câmera volta pra bancada e o Slowpoke ainda comemora no telão');
beat('ditto3', 1.5, 'o Ditto passa na frente da câmera com uma estrela enorme, procurando onde pôr', true);
bloco('caso', 'O CASO DA JIGGLYPUFF');
const f16 = fala('f16', 'raichu', '26-determined', 'E o caso da Jigglypuff, Machoke?', { manchete: true });
beat('bJig', 4.2, 'o VT limpo: o gol, a canção, o rival dorme, o bigode e ela olhando pra câmera com a caneta', true);
const fEra = fala('fEra', 'machoke', '67-surprised', 'Foi só a comemoração de gol dela.', { corte: true });
const fEnc = fala('fEnc', 'raichu', '26-determined', 'Bom, então caso encerrado.');
bloco('vemai', 'VEM AÍ');
beat('bDia7', 0.8, 'o calendário entra e o dia 7 vira');
const f17 = fala('f17', 'raichu', '26-inspired', ['Dia 7 teremos o Desafio de Natal.', 'Todos os gols de todos os times irão contar pra uma mesma meta,', 'com prêmios ao longo do caminho!']);
beat('bDia24', 0.7, 'os dias 24 e 25 viram');
const f18 = fala('f18', 'machoke', '67-joyous', 'Nos dias 24 e 25 teremos a Copa de Natal, só contra times de Gelo…');
beat('bSnor', 0.5, 'o Snorlax de gorro dormindo no gol');
const f19 = fala('f19', 'raichu', '26-happy', '…e na final o capitão deles é um Snorlax.');
beat('bRonco', 0.5, 'o Snorlax de gorro ronca');
bloco('fecha', null); // o boa noite e o "Temos que chutar!", sem manchete
const f21 = fala('f21', 'raichu', '26-happy', 'Por hoje é isso. Boa noite!', { corte: true });
beat('ditto4', 2.8, 'o Ditto sobe, desiste, desce e vira a árvore de Natal; as luzes acendem certinho; BOING', true);
const f22 = fala('f22', 'todos', 'todos', 'Temos que chutar!', { corte: true });
bloco('final', null);
t += 2.0; // a tela final
fechaBeat();
export const FIM = r3(t);

// ===================== os instantes de cada animação (a cena e a música usam os mesmos) =====================
M.ver = letra(f3, 'especial'); // o selo 0.10.0 no telão
M.gorro = r3(M.bGorro + 0.25); // a varrida cobre e o telão vai pro Estádio com o capitão de gorro
// v4: o Machoke fica sem gorro até o "inclusive eu!" (o gorro cai na cabeça dele ali e fica até o fim)
M.gorroM = letra(f5, 'inclusive');
f5.rostos.push([M.gorroM, f5.rostos[0][1]]);
M.cheia = M.bCheia; // o Meowth em tela cheia na quadra
M.secreta = M.bFaixa; // a moldura com a sinergia secreta entra atrás dele, antes da fala
M.jig = M.bJig;
M.olhar = r3(M.bJig + 3.1); // o close da Jigglypuff olhando pra câmera com a caneta (fica até o fim do beat)
M.encerrado = r3(fEnc.paginas[0].fim + 0.15); // a tarja carimba com o texto já inteiro
M.dia7 = r3(M.bDia7 + 0.4);
M.dia24 = r3(M.bDia24 + 0.05);
M.snorlax = M.bSnor;
M.boaNoite = f21.a;
M.chutar = f22.a;
// o Ditto (instantes dentro de cada beat)
M.d1boing = r3(M.ditto1 + 1.05);
M.d2pop = r3(M.ditto2 + 0.75);
M.d4arvore = r3(M.ditto4 + 1.7);
M.d4luzes = r3(M.ditto4 + 2.05);
M.d4boing = r3(M.ditto4 + 2.25);
/** Os instantes dos efeitos dentro dos VTs (o clipes.mjs escreve o EFEITO de cada clipe, em s desde o começo dele). */
let EFEITO = {};
try {
    EFEITO = JSON.parse(readFileSync(new URL('./midia/n3/efeitos.json', import.meta.url), 'utf8'));
} catch {}
const ef = (nome, s) => (EFEITO[nome] != null ? r3(s + EFEITO[nome]) : null);
export const VT = {
    fogo: ef('charizard', M['c-charizard']),
    oculos: ef('squirtle', M['c-squirtle']),
    moedas: ef('meowth', M['c-meowth']),
    boom: ef('voltorb', M['c-voltorb']),
    osso: ef('cubone', M['c-cubone']),
    colher: ef('kadabra', M['c-kadabra']),
    canta: ef('jigglyCanta', M.bJig),
    dorme: ef('jigglyDorme', M.bJig),
    rabisco: ef('jigglyRabisco', M.bJig),
};
export const VARRIDAS = [M.escalada, M.gorro, M.vemai];
export const CORTES = [M.vinheta, M.abertura, M.plantao, f4.s, M.bRua, M.aovivo, M.cheia, f10.s, f11.s, M.comemora, M.bSlowTelao, M.bJig, fEra.s, M.vemai, M.fecha, f22.s, M.final];
/** Os clipes do jogo (gravados headless da v010, clipes.mjs): `noClipe` = o quadro (s) do arquivo no instante `marca`. */
const clipe = (arq, s, z) => ({ arq, s, z, marca: s, noClipe: 0 });
export const CLIPES = {
    'v-gancho': { arq: 'midia/n3/gancho3.mp4', s: 0, z: M.vinheta - SAIDA_, marca: 0, noClipe: 0 },
    'v-menu': clipe('midia/n3/menu.mp4', M.bMenu, f4.s),
    'v-secreta': clipe('midia/n3/secreta3.mp4', M.bFaixa, f10.s),
    ...Object.fromEntries(COMEMORA.map(([n]) => [`v-${n}`, clipe(`midia/n3/c-${n}.mp4`, M[`c-${n}`], BEATS.find((b) => b.nome === `c-${n}`).z)])),
    'v-slow': clipe('midia/n3/slow3.mp4', M.bSlowGol, M.bSlowTelao),
    'v-jig': clipe('midia/n3/jiggly3.mp4', M.bJig, M.olhar),
};

/** As trocas de cena e os painéis levam 0,25 s (o clipe do EP 2 fica no ar até a troca terminar). */
export const SAIDA = 0.25;
export const LINHA = { FIM, M, BLOCOS, BEATS, FALAS, CARTELAS, COMEMORA, VARRIDAS, CORTES, CLIPES, VT, DT, SAIDA };

// ===================== os blips (um por letra, baixinhos, um tom por personagem) =====================
if (import.meta.url === `file://${process.argv[1]}`) {
    const OUT = `${process.argv[2] ?? '.'}/`;
    writeFileSync(`${OUT}news3-falas.js`, `window.LINHA = ${JSON.stringify(LINHA)};\n`);
    // as durações fixas do index.html (o HyperFrames lê os data-* antes do script): o vídeo e os clipes do jogo
    const html = new URL('./index.html', import.meta.url);
    const r2 = (x) => String(+x.toFixed(2));
    let h = readFileSync(html, 'utf8');
    h = h.replace(/data-duration="[\d.]+"/g, (m, i) => (/<video id="v-/.test(h.slice(Math.max(0, i - 200), i)) ? m : `data-duration="${r2(FIM)}"`));
    for (const [id, c] of Object.entries(CLIPES))
        h = h.replace(new RegExp(`(<video id="${id}"[^>]*?)data-start="[\\d.]+" data-duration="[\\d.]+" data-media-start="[\\d.]+"`), `$1data-start="${r2(c.s)}" data-duration="${r2(c.z - c.s + SAIDA)}" data-media-start="${r2(Math.max(0, c.noClipe - (c.marca - c.s)))}"`);
    writeFileSync(html, h);
    const { blipMachoke, blipMeowth, blipRaichu } = await import('../../../scripts/musica/curtas.mjs');
    const { SR, Song } = await import('../../../scripts/musica/synth.mjs');
    const S = new Song({ bpm: 120, bars: Math.ceil(FIM / 2), tail: 1 });
    const BLIP = {
        raichu: S.part('raichu', blipRaichu, { drum: true, gain: 0.32, pan: -0.1 }),
        machoke: S.part('machoke', blipMachoke, { drum: true, gain: 0.42, pan: 0.1 }),
        meowth: S.part('meowth', blipMeowth, { drum: true, gain: 0.3, pan: 0.05 }),
    };
    // o desenho de 7 alturas (pra não virar metralhadora); no "Temos que chutar!" os cinco juntos, mais baixinhos
    const DESENHO = [0, 2, 0, -1, 2, 0, -2];
    for (const f of FALAS) {
        const quem = f.quem === 'todos' ? ['raichu', 'machoke'] : [f.quem]; // v3: o Meowth não está na bancada
        for (const p of f.paginas)
            Array.from(p.texto).forEach((c, i) => {
                if (!/[\p{L}\p{N}₽]/u.test(c)) return;
                for (const q of quem) BLIP[q].note(p.chars[i] * 8, DESENHO[i % DESENHO.length], 0, (i % 2 ? 0.85 : 1) * (quem.length > 1 ? 0.6 : 1));
            });
    }
    // o WAV linear, sem normalizar (o writeWav do synth satura no tanh): o blip sai limpo e no volume daqui
    const [L, R] = S.render();
    const n = Math.min(L.length, Math.ceil(FIM * SR));
    const wav = Buffer.alloc(44 + n * 4);
    wav.write('RIFF', 0);
    wav.writeUInt32LE(36 + n * 4, 4);
    wav.write('WAVEfmt ', 8);
    for (const [v, o, b] of [[16, 16, 4], [1, 20, 2], [2, 22, 2], [SR, 24, 4], [SR * 4, 28, 4], [4, 32, 2], [16, 34, 2]]) b === 4 ? wav.writeUInt32LE(v, o) : wav.writeUInt16LE(v, o);
    wav.write('data', 36);
    wav.writeUInt32LE(n * 4, 40);
    const q = (x) => Math.max(-32768, Math.min(32767, Math.round(x * 32767)));
    for (let i = 0; i < n; i++) {
        wav.writeInt16LE(q(L[i]), 44 + i * 4);
        wav.writeInt16LE(q(R[i]), 46 + i * 4);
    }
    writeFileSync(`${OUT}news3-voz.wav`, wav);
    for (const b of BLOCOS) console.log(String(b.s).padStart(7), b.nome, b.manchete ?? '');
    for (const b of BEATS) console.log(String(b.s).padStart(7), 'beat', b.nome.padEnd(9), `${b.s}–${b.z} (${(b.z - b.s).toFixed(2)} s)`, b.oque);
    for (const f of FALAS) console.log(String(f.s).padStart(7), f.id.padEnd(4), f.quem.padEnd(8), `${f.a}–${f.z}`, f.paginas.map((p) => `[${p.fim}]`).join(''));
    console.log('FIM', FIM);
}
