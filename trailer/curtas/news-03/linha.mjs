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
export const CHEIA = 1.6; // inteira, depois de digitar (v2: era 1,8; o mínimo de 2,7 s por fala continua)
export const PAGINA = 1.2;
export const RESPIRO = 0.3;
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
function fala(id, quem, rosto, texto, { manchete = false, respiro = {} } = {}) {
    fechaBeat();
    const s = t;
    let a = s + (manchete ? RESPIRO : TROCA);
    const pgs = [texto].flat();
    const paginas = pgs.map((tx, k) => {
        const { chars, fim } = digita(tx, a, respiro);
        const ate = r3(k === pgs.length - 1 ? Math.max(fim + CHEIA, s + (manchete ? RESPIRO : TROCA) + MINIMO) : fim + PAGINA);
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
const beat = (nome, d, oque) => {
    fechaBeat();
    BEATS.push({ nome, s: r3(t), z: null, oque });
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

// ===================== o roteiro (News #3 v2: o v1 aprovado, enxugado pra ≤ 85 s sem perder notícia) =====================
// v2 (28/11): sai a NOTA PÉ dos menus (f20); a f4 e a f6 (músicas e título) viram uma fala só; escalada de 1,0 s por
// cartela; respiros de 0,8 s (o menor do News #2), menos o Slowpoke parado (2 s); o "Agora," e o "Boa noite, Meowth."
// da f7, o "Raichu" e o "no jogo" da f8 saem; a f17 em 2 páginas; o VT da Jigglypuff já entra na pergunta do Raichu.
// agenda com "vai" (regra do Miguel), no lugar do "abre"/"tem" do roteiro
bloco('gancho', 'JIGGLYPUFF É ACUSADA DE VANDALISMO');
t += 2.5;
bloco('vinheta', null);
t += 2.5; // a vinheta C (a cartinha girando e virando o logo), com o #3
bloco('abertura', 'SOCCERMON NEWS #3');
const f1 = fala('f1', 'raichu', '26-happy', 'Boa noite, Kanto! Eu sou o Raichu…', { manchete: true });
const f2 = fala('f2', 'machoke', '67-happy', '…e eu sou o Machoke. Este é o Soccermon News!');
const f3 = fala('f3', 'raichu', '26-determined', 'Hoje: a maior atualização do ano, e mais.');
bloco('escalada', 'HOJE NO SOCCERMON NEWS');
export const CARTELAS = [0, 1, 2, 3].map((k) => r3(t + 0.5 + 1.0 * k)); // a vinheta curta abre (0,5 s), 4 cartelas de 1,0 s
t += 4.5;
bloco('plantao', 'PLANTÃO');
const f4 = fala('f4', 'raichu', '26-joyous', 'Começou o Natal: neve, luzes, músicas e o título Natal 2026.', { manchete: true });
beat('bGorro', 0.8, 'a varrida passa e o Machoke volta de gorro de Natal, todo orgulhoso');
const f5 = fala('f5', 'machoke', '67-joyous', '39 Pokémon ganharam gorro de Natal.');
beat('bOlha', 0.8, 'o Raichu, sem gorro, olha pro gorro do Machoke, parado');
beat('bRua', 0.8, 'a câmera chega perto do telão, ele chia e abre na quadra');
bloco('aovivo', 'AO VIVO');
const f7 = fala('f7', 'raichu', '26', 'Ao vivo da quadra, nosso repórter Meowth.', { manchete: true });
const f8 = fala('f8', 'meowth', '52-happy', 'Boa noite! Esta atualização escondeu 27 sinergias secretas.');
const f9 = fala('f9', 'meowth', '52-joyous', ['Sinergia é o bônus de juntar certos Pokémon.', 'A secreta só mostra o nome quando acontece em quadra.']);
const f10 = fala('f10', 'raichu', '26-inspired', 'E quais são?');
const f11 = fala('f11', 'meowth', '52-happy', 'Aí não seria secreta.');
beat('bSegredo', 0.8, 'o Meowth faz a pose e pisca');
bloco('vestiario', 'VESTIÁRIO');
const f12 = fala('f12', 'machoke', '67-determined', 'Oito Pokémon ganharam comemoração de gol própria.', { manchete: true });
const f13 = fala('f13', 'raichu', '26', 'O Voltorb comemora explodindo. Ele tá bem.', { respiro: { Ele: 0.5 } });
const f14 = fala('f14', 'machoke', '67', 'E o Slowpoke comemora…');
beat('bSlow', 2.0, 'o Slowpoke parado, com os "..."');
const f15 = fala('f15', 'machoke', '67-surprised', '…ainda tá comemorando.');
const f16 = fala('f16', 'raichu', '26-determined', 'E o caso da Jigglypuff?');
beat('bCaso', 1.5, 'o fim do VT: o bigode no Ekans e a tarja CASO ENCERRADO');
bloco('vemai', 'VEM AÍ');
const f17 = fala('f17', 'raichu', '26-inspired', ['Dia 7 vai abrir o Desafio de Natal:', 'os gols de todos somam numa meta com prêmios.'], { manchete: true });
const f18 = fala('f18', 'machoke', '67-joyous', 'E nos dias 24 e 25 vai ter a Copa de Natal, com rivais de Gelo…');
const f19 = fala('f19', 'raichu', '26-happy', '…e o Snorlax de capitão na final.');
beat('bRonco', 0.8, 'o Snorlax de gorro ronca');
bloco('fecha', null); // o boa noite e o "Temos que chutar!", sem manchete
const f21 = fala('f21', 'raichu', '26-happy', 'Muito obrigado pela companhia, e boa noite!');
const f22 = fala('f22', 'todos', 'todos', 'Temos que chutar!');
bloco('final', null);
t += 2.2; // a tela final
fechaBeat();
export const FIM = r3(t);

// ===================== os instantes de cada animação (a cena e a música usam os mesmos) =====================
M.ver = letra(f3, 'maior'); // o selo 0.10.0 no telão
M.titulo = letra(f4, 'título'); // do VT do menu pro título de gelo no telão
M.gorro = r3(M.bGorro + 0.3); // a varrida cobre e o Machoke volta de gorro
M.cheia = f8.s; // o Meowth em tela cheia na quadra
M.secreta = f9.paginas[1].ini - 0.1; // a moldura com a sinergia secreta entra na 2ª página, atrás dele
const VTD = (f13.s - f12.s) / 3;
M.vt = [f12.s, r3(f12.s + VTD), r3(f12.s + 2 * VTD)]; // Charizard, Squirtle, Meowth
M.volt = f13.s;
const F_VOLT = f13.s;
M.slow = f14.s;
M.jig = f16.s; // o VT da Jigglypuff entra na pergunta
M.encerrado = r3(f16.s + (189 - 118 + 1 + (205 - 190) * 2) / 30 + 0.05); // a tarja, com o bigode pronto (clipes.mjs: o rabisco a 0,5x)
M.dia7 = letra(f17, 'Desafio');
M.dia24 = letra(f18, '24');
M.snorlax = f19.s;
M.boaNoite = f21.a;
M.chutar = f22.a;
/** Os instantes dos efeitos dentro dos VTs (os quadros escolhidos no clipes.mjs, 30 por segundo). */
export const VT = {
    fogo: r3(M.vt[0] + (145 - 140) / 30), // o Charizard: o fogo sobe
    oculos: r3(M.vt[1] + (166 - 158) / 30), // o Squirtle põe os óculos
    moedas: r3(M.vt[2] + (152 - 148) / 30), // o Meowth joga as moedas
    boom: r3(F_VOLT + (297 - 243) / 30), // o Voltorb explode
    rabisco: r3(f16.s + (188 - 118) / 30), // a caneta no Ekans
};
export const VARRIDAS = [M.escalada, M.gorro, M.vemai];
export const CORTES = [M.vinheta, M.abertura, M.plantao, M.titulo, M.bRua, M.aovivo, M.cheia, M.vestiario, M.vemai, M.fecha, M.final];
/** Os clipes do jogo (gravados headless da v010, clipes.mjs): `noClipe` = o quadro (s) do arquivo no instante `marca`. */
export const CLIPES = {
    'v-gancho': { arq: 'midia/n3/gancho.mp4', s: 0, z: M.vinheta - SAIDA_, marca: 0, noClipe: 0 },
    'v-menu': { arq: 'midia/n3/menu.mp4', s: f4.s, z: M.titulo, marca: f4.s, noClipe: 0 },
    'v-secreta': { arq: 'midia/n3/secreta.mp4', s: M.secreta, z: f10.s, marca: M.secreta, noClipe: 0 },
    'v-vt': { arq: 'midia/n3/vt.mp4', s: f12.s, z: f13.s, marca: f12.s, noClipe: 0 },
    'v-volt': { arq: 'midia/n3/voltorb.mp4', s: f13.s, z: f14.s, marca: f13.s, noClipe: 0 },
    'v-slow': { arq: 'midia/n3/slowpoke.mp4', s: f14.s, z: f16.s, marca: f14.s, noClipe: 0 },
    'v-jig': { arq: 'midia/n3/jiggly.mp4', s: f16.s, z: M.vemai, marca: f16.s, noClipe: 0 },
};

/** As trocas de cena e os painéis levam 0,25 s (o clipe do EP 2 fica no ar até a troca terminar). */
export const SAIDA = 0.25;
export const LINHA = { FIM, M, BLOCOS, BEATS, FALAS, CARTELAS, VARRIDAS, CORTES, CLIPES, VT, DT, SAIDA };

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
        const quem = f.quem === 'todos' ? ['raichu', 'machoke', 'meowth'] : [f.quem];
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
