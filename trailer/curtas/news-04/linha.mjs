// Soccermon News #4 (03/12, a partir do News #3 v4): a linha do tempo inteira sai daqui. O index.html lê o news4-falas.js
// (window.LINHA) e a trilha (news-04/trilha.mjs) importa este módulo, então a cena, os blips e a música não desencontram.
//   node trailer/curtas/news-04/linha.mjs <pasta>   → <pasta>/news4-falas.js, news4-voz-pt.wav e news4-voz-en.wav (o index.html toca o news4-voz.wav: um link pra uma das duas, trocado antes de cada render)
// A regra de leitura e de ritmo é a do News #3 (v9 a v11): 25 ms por letra, 0,15 s de respiro na pontuação, no mínimo
// 2,7 s por fala e 1,4 s inteira depois de digitar, 1,2 s inteira na página que não é a última; "texto, coisinha, texto"
// (beats sem texto entre os blocos); a caixa só abre com a cena parada (depois da manchete ou de um corte).
// EN (03/12): a mesma linha do tempo (a do PT); cada página EN digita na janela da página PT (no máximo 35 ms por letra)
// e fica inteira até o mesmo `ate`. Assim a cena, a música e os beats são os mesmos nas duas versões.
import { readFileSync, writeFileSync } from 'node:fs';

export const DT = 0.025;
export const PAUSA = 0.15;
export const MINIMO = 2.5; // a fala inteira na tela, contando a digitação (News #4: 2,7 → 2,5, pra caber em ~85 s)
export const CHEIA = 1.15; // News #4: 1,4 → 1,15 (o roteiro tem 16 falas em ~85 s); // v3: era 1,6 (o mínimo de 2,7 s por fala continua) // inteira, depois de digitar (v2: era 1,8; o mínimo de 2,7 s por fala continua)
export const PAGINA = 1.0; // News #4: 1,2 → 1,0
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
function fala(id, quem, rosto, texto, { manchete = false, corte = false, respiro = {}, en = null } = {}) {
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
    // EN: o mesmo número de páginas; cada uma digita na janela da página PT (no máximo 35 ms por letra)
    const ens = [en ?? texto].flat();
    if (ens.length !== paginas.length) throw new Error(`${id}: ${ens.length} páginas EN pra ${paginas.length} PT`);
    paginas.forEach((p, k) => {
        const cs = Array.from(ens[k]);
        const d = Math.min(0.035, (p.fim - p.ini) / cs.length);
        p.en = { texto: ens[k], chars: cs.map((_, i) => r3(p.ini + i * d)), fim: r3(p.ini + cs.length * d) };
    });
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

// ===================== o roteiro (News #4 v1, 03/12: ~/Vídeos/soccermon-postar/news-04/roteiro-v1.md, falas ao pé da letra) =====================
// Piada que atravessa o episódio: o Machoke da bancada é o Ditto disfarçado, e os olhinhos de ponto aparecem cada vez mais
// (v2, Miguel 03/12): 0,5 s no ditto1, 1 s no ditto2 e, do DUELO até o fecho, o tempo todo (o Raichu nem percebe); no fecho
// ele vira o Ditto de gorro e o Machoke de verdade chega atrasado.
bloco('gancho', ['PIKACHU SUSPEITO SAI DE PACOTE', 'SUSPICIOUS PIKACHU IN A PACK']);
t += 2.5;
bloco('vinheta', null);
t += 2.5; // a vinheta C (a cartinha girando e virando o logo), com o #4
bloco('abertura', ['SOCCERMON NEWS #4', 'SOCCERMON NEWS #4']);
const f1 = fala('f1', 'raichu', '26-happy', 'Boa noite, Kanto! Eu sou o Raichu…', { manchete: true, en: "Good evening, Kanto! I'm Raichu…" });
const f2 = fala('f2', 'machoke', '67-happy', '…e eu sou o Machoke. Este é o Soccermon News!', { en: "…and I'm Machoke. This is Soccermon News!" });
const f3 = fala('f3', 'raichu', '26-joyous', ['Hoje teremos o começo do Evento de Natal,', 'um Pikachu muito suspeito e Mercado no Duelo!'], {
    en: ['Tonight: the Christmas Event begins,', 'a very suspicious Pikachu, and a Market in Duel!'],
});
beat('ditto1', 1.2, 'o Machoke pisca e, por meio segundo, os olhos dele viram os pontinhos do Ditto (ninguém comenta)', true);
bloco('natal', ['EVENTO DE NATAL', 'CHRISTMAS EVENT']);
beat('bDraft', 1.2, 'o telão com o draft do jogo: o pacote abre e a carta do meio sai de Natal (papel de presente)');
const f4 = fala('f4', 'raichu', '26-inspired', ['Bom, então vamos ao que interessa:', 'começou o Evento de Natal! Até 5 de janeiro,', 'qualquer Pokémon pode sair como uma carta de Natal.'], {
    corte: true,
    en: ["Now, let's get to what matters:", 'the Christmas Event is live! Until January 5,', 'any Pokémon can show up as a Christmas card.'],
});
beat('bGorro', 2.6, 'o VT do jogo: o Snorlax de gorro chuta, faz o gol e comemora de gorro', true);
const f5 = fala('f5', 'machoke', '67-joyous', ['E cartas especiais de Natal jogam com um gorrinho…', 'legal demais, né?'], {
    corte: true,
    en: ['And special Christmas cards play in a Santa hat…', 'pretty cool, right?'],
});
bloco('desafio', ['DESAFIO DE NATAL', 'CHRISTMAS CHALLENGE']);
beat('bBarra', 1.2, 'o telão com a barra do Desafio de Natal subindo e acendendo os dois primeiros degraus');
const f6 = fala('f6', 'raichu', '26-determined', ['E hoje também começou o Desafio de Natal!', 'Todos os gols de todos os times irão contar pra uma mesma meta,', 'com prêmios ao longo do caminho.'], {
    corte: true,
    en: ['And the Christmas Challenge started today too!', 'Every goal from every team will count toward one shared target,', 'with prizes along the way.'],
});
const f7 = fala('f7', 'machoke', '67-happy', ['A previsão pra semana é de chuva de gols,', 'com possibilidade de presentes!'], {
    en: ["This week's forecast: a shower of goals,", 'with a chance of presents!'],
});
beat('ditto2', 1.6, 'a caixa fecha, a câmera chega no Machoke e os olhinhos do Ditto ficam 1 s (ninguém comenta)', true);
bloco('caso', ['O CASO DO PIKACHU SUSPEITO', 'THE SUSPICIOUS PIKACHU CASE']);
const f8 = fala('f8', 'raichu', '26', 'Ao vivo da Loja, nosso repórter Meowth.', { manchete: true, en: 'Live from the Store, our reporter Meowth.' });
beat('bCheia', 0.4, 'a Loja abre em tela cheia: o Meowth e o Pikachu de gorro, parado demais');
const f9 = fala('f9', 'meowth', '52-happy', ['Boa noite! Estou aqui com um Pikachu', 'que acabou de sair de um pacote.', 'Pikachu, alguma palavra pros fãs?'], {
    en: ["Good evening! I'm here with a Pikachu", 'that just came out of a pack.', 'Pikachu, any words for the fans?'],
});
const f10 = fala('f10', 'pikachu', '25-ditto', '…Pika.', { corte: true });
beat('bOlha', 0.8, 'o Meowth olha pra câmera');
beat('bToca', 1.8, 'o Meowth toca no Pikachu: o disfarce derrete em roxo e é o Ditto (BOING)', true);
const f11 = fala('f11', 'meowth', '52-surprised', 'Raichu… acho que temos um problema.', { corte: true, en: 'Raichu… I think we have a problem.' });
const f12 = fala('f12', 'raichu', '26-sigh', ['Pois é! Agora o Ditto pode sair do pacote disfarçado,', 'e ele só se revela quando você toca nele.'], {
    corte: true,
    en: ['Indeed! Ditto can now come out of a pack in disguise,', 'and it only reveals itself when you tap it.'],
});
bloco('duelo', ['DUELO E TIME ULTIMATE', 'DUEL AND TEAM ULTIMATE']);
const f13 = fala('f13', 'machoke', '67-determined', ['No Duelo, entre um jogo e outro, teremos Mercado:', 'as mesmas ofertas pros dois treinadores,', 'e quem perdeu ganha um trocado a mais.'], {
    manchete: true,
    en: ['In Duel, between one game and the next, a Market:', 'the same offers for both trainers,', 'and whoever lost gets a little extra cash.'],
});
const f14 = fala('f14', 'raichu', '26-happy', ['E no Time Ultimate,', 'a interface do Clube ficou mais intuitiva.'], {
    corte: true,
    en: ['And in Team Ultimate,', 'the Club screens are now easier to use.'],
});
bloco('fecha', null); // o boa noite, o Ditto e o "Temos que chutar!", sem manchete
const f15 = fala('f15', 'raichu', '26-happy', 'Muito obrigado pela companhia, e boa noite!', { corte: true, en: 'Thank you so much for joining us, and good night!' });
beat('bVira', 3.0, 'o Machoke acena e vira o Ditto de gorro; o Machoke de verdade entra correndo, atrasado, de gorro torto', true);
const f16 = fala('f16', 'todos', 'todos', 'Temos que chutar!', { corte: true, en: "Gotta kick 'em all!" });
bloco('final', null);
t += 2.0; // a tela final
fechaBeat();
export const FIM = r3(t);

// ===================== os instantes de cada animação (a cena e a música usam os mesmos) =====================
M.d1pisca = r3(M.ditto1 + 0.5); // o Machoke pisca: os olhinhos de ponto ficam 0,5 s
M.d1volta = r3(M.d1pisca + 0.5);
M.d2pisca = r3(M.ditto2 + 0.35); // de novo, com a caixa fechada e a câmera parada nele: 1 s
M.d2volta = r3(M.d2pisca + 1.0);
// do DUELO até virar o Ditto (M.vira), os olhinhos o tempo todo
M.natalSai = r3(M.bDraft + 0.15); // o pacote do draft abre no telão
M.cheia = M.bCheia;
M.olha = M.bOlha;
M.toca = r3(M.bToca + 0.35); // a pata do Meowth encosta
M.derrete = r3(M.toca + 0.12); // o disfarce derrete (0,5 s, como no jogo)
M.boing = r3(M.derrete + 0.55);
M.aceno = r3(M.bVira + 0.1);
M.vira = r3(M.bVira + 0.75); // o Machoke da bancada vira o Ditto de gorro (BOING)
M.corre = r3(M.bVira + 1.55); // o Machoke de verdade entra correndo pela direita
M.chega = r3(M.bVira + 2.35);
M.boaNoite = f15.a;
M.chutar = f16.a;
export const VARRIDAS = [M.natal, M.duelo];
export const CORTES = [M.vinheta, M.abertura, M.natal, f4.s, M.bGorro, f5.s, M.desafio, f6.s, M.caso, M.cheia, f10.s, f11.s, f12.s, M.duelo, f14.s, M.fecha, f16.s, M.final];
/** Os clipes do jogo (gravados headless da v0101, clipes.mjs): `noClipe` = o quadro (s) do arquivo no instante `marca`. */
const clipe = (arq, s, z) => ({ arq, s, z, marca: s, noClipe: 0 });
export const CLIPES = {
    'v-gancho': { arq: 'midia/n4/gancho.mp4', s: 0, z: M.vinheta - SAIDA_, marca: 0, noClipe: 0 },
    'v-snorlax': clipe('midia/n4/snorlax.mp4', M.bGorro, f5.s),
};

/** As trocas de cena e os painéis levam 0,25 s. */
export const SAIDA = 0.25;
export const LINHA = { FIM, M, BLOCOS, BEATS, FALAS, VARRIDAS, CORTES, CLIPES, DT, SAIDA };

// ===================== os blips (um por letra, baixinhos, um tom por personagem) =====================
if (import.meta.url === `file://${process.argv[1]}`) {
    const OUT = `${process.argv[2] ?? '.'}/`;
    writeFileSync(`${OUT}news4-falas.js`, `window.LINHA = ${JSON.stringify(LINHA)};\n`);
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
    // um WAV de blips por língua (PT: news4-voz.wav; EN: news4-voz-en.wav), nos instantes de cada letra digitada
    for (const [lingua, arq] of [['pt', 'news4-voz-pt.wav'], ['en', 'news4-voz-en.wav']]) {
        const S = new Song({ bpm: 120, bars: Math.ceil(FIM / 2), tail: 1 });
        const BLIP = {
            raichu: S.part('raichu', blipRaichu, { drum: true, gain: 0.32, pan: -0.1 }),
            machoke: S.part('machoke', blipMachoke, { drum: true, gain: 0.42, pan: 0.1 }),
            meowth: S.part('meowth', blipMeowth, { drum: true, gain: 0.3, pan: 0.05 }),
            pikachu: S.part('pikachu', blipRaichu, { drum: true, gain: 0.3, pan: 0.05 }),
        };
        const TOM = { pikachu: 5 }; // o Pikachu (o Ditto disfarçado): o blip do Raichu, 5 semitons acima
        // o desenho de 7 alturas (pra não virar metralhadora); no "Temos que chutar!" os dois juntos, mais baixinhos
        const DESENHO = [0, 2, 0, -1, 2, 0, -2];
        for (const f of FALAS) {
            const quem = f.quem === 'todos' ? ['raichu', 'machoke'] : [f.quem];
            for (const p0 of f.paginas) {
                const p = lingua === 'en' ? p0.en : p0;
                Array.from(p.texto).forEach((c, i) => {
                    if (!/[\p{L}\p{N}₽]/u.test(c)) return;
                    for (const q of quem) BLIP[q].note(p.chars[i] * 8, DESENHO[i % DESENHO.length] + (TOM[q] ?? 0), 0, (i % 2 ? 0.85 : 1) * (quem.length > 1 ? 0.6 : 1));
                });
            }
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
        writeFileSync(`${OUT}${arq}`, wav);
    }
    for (const b of BLOCOS) console.log(String(b.s).padStart(7), b.nome, b.manchete?.[0] ?? '');
    for (const b of BEATS) console.log(String(b.s).padStart(7), 'beat', b.nome.padEnd(9), `${b.s}–${b.z} (${(b.z - b.s).toFixed(2)} s)`, b.oque);
    for (const f of FALAS) console.log(String(f.s).padStart(7), f.id.padEnd(4), f.quem.padEnd(8), `${f.a}–${f.z}`, f.paginas.map((p) => `[${p.fim}]`).join(''), f.paginas.map((p) => `EN ${p.en.fim}/${p.fim}`).join(' '));
    console.log('FIM', FIM);
}
