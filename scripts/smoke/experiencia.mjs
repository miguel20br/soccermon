#!/usr/bin/env node
// Placar da experiência (frente 1 do plano de 10/12/2026): um robô headless que clica como jogador e mede quantos
// TOQUES e quantos SEGUNDOS levam os caminhos principais (390x844, pt-BR). Toda melhoria de UX tem que baixar esses
// números. Roda contra o build com modo fumaça (o `?vel=16` só existe nele):
//   SOCCERMON_SMOKE=1 npm run build:vite && npx vite preview --config vite/config.prod.mjs --port 8099 --strictPort &
//   scripts/pesado.sh node scripts/smoke/experiencia.mjs http://localhost:8099 [--rodadas 2] [--json saida.json]
// Caminhos (na mesma sessão de um novato, em ordem):
//   abrir: da URL até a bola rolar na 1ª partida (boas-vindas, formação, draft, escalação, VS)
//   apito→resultado: do apito final até o Resultado, onde o jogador age (a fila do pós-jogo)
//   resultado→próxima: do Resultado até a bola rolar na partida seguinte (Recompensa, escalação, VS)
//   voltar: recarregar no meio da copa (na escalação) até poder jogar de novo
// O robô é um jogador paciente: só toca no que o jogo exige (botão que avança, pular tutorial, fechar aviso) e deixa
// o que anda sozinho andar (a fila do pós-jogo, a contagem do VS). Toque = cada clique dele. Segundos = relógio de
// parede; a partida rolando em si não entra (o relógio para no "bola rolando" e volta no apito). A tela vem do
// `data-screen` do App.
import fs from 'node:fs';

const NPX_PLAYWRIGHT = '/home/bartolomeu/.npm/_npx/9833c18b2d85bc59/node_modules/playwright/index.mjs';
const pw = await import(process.env.PLAYWRIGHT ?? 'playwright').catch(() => import(NPX_PLAYWRIGHT));
const args = process.argv.slice(2);
const opt = (k, d) => (args.includes(k) ? args[args.indexOf(k) + 1] : d);
const base = args.find((a) => a.startsWith('http')) ?? 'http://localhost:8099';
const rodadas = Number(opt('--rodadas', 2));
const jsonOut = opt('--json');
const verboso = args.includes('--verboso');
// a mesma copa em todo build (o link de desafio): sem ela, cada rodada sorteia um time e o pós-jogo muda de tamanho
const seed = opt('--seed', 'experiencia');

const browser = await pw.chromium.launch({
    headless: true,
    executablePath: process.env.PW_EXEC || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
});

/** A tela e a camada por cima dela, lidas do DOM. */
const estado = (p) =>
    p
        .evaluate(() => {
            const vis = (s) => [...document.querySelectorAll(s)].some((e) => e.getBoundingClientRect().width > 0);
            const tela = document.querySelector('.app')?.getAttribute('data-screen') ?? '?';
            // os palcos de momento (VS, apito, pós-jogo) também são role=dialog: vêm antes do aviso genérico
            const camada = vis('.coach-skip')
                ? 'tutorial'
                : vis('.vs-overlay')
                  ? 'vs'
                  : vis('.k-final')
                    ? 'apito'
                    : vis('.mr-stage')
                      ? 'pos-jogo'
                      : vis('.ht-panel')
                        ? 'intervalo'
                        : vis('[role=dialog] .btn, .k-confirm')
                          ? 'aviso'
                          : '';
            return camada ? `${tela}+${camada}` : tela;
        })
        .catch(() => '?');

/** Clica no 1º visível e habilitado de `sels` (seletor CSS ou /regex/ no texto do botão). */
async function toque(p, sels) {
    for (const s of sels) {
        const l =
            s instanceof RegExp
                ? p.locator('button:visible:not([disabled])', { hasText: s }).first()
                : p.locator(`${s}:visible`).first();
        if (await l.isVisible().catch(() => false)) {
            if (
                await l.click({ timeout: 3000 }).then(
                    () => true,
                    () => false,
                )
            )
                return true;
        }
    }
    return false;
}

/** O que o jogador tocaria em cada estado (o botão que avança). */
const AVANCA = {
    tutorial: ['.coach-skip'],
    aviso: [
        '[role=dialog] .btn.confirm',
        /^(Assinar|Confirmar|Ensinar|OK|Fechar|Continuar|Entendi|Seguir)/,
        '.k-confirm .btn.ghost',
    ],
    // o VS com contagem começa sozinho: o jogador paciente espera
    vs: ['button.vs-start:not(.vs-countdown):not(.vs-slow)'],
    // o painel do intervalo também abre na ordem dos pênaltis e no pedido de tempo
    intervalo: [/2º tempo/, /Confirmar ordem/, /^(Voltar|Continuar|Seguir)/],
    apito: ['.k-final .btn.confirm'],
    // a fila do pós-jogo anda sozinha: só o botão do fim pede toque
    'pos-jogo': ['.mr-go'],
    home: ['.mm-play:not(.off)', '.es-play'],
    draft: ['.fc-choose', '.cpack-btn', '.fut-action', '.slot.target', '.btn.primary.wide'],
    lineup: ['.btn.primary.wide'],
    result: ['.btn.primary.big', '.btn.confirm.big'],
    reward: ['.cpack-btn', '.reward-skip', '.fut-action', /^(Pular|Continuar|Seguir)/],
    shop: ['.shop-pack-skip', /Seguir|Continuar|Sair|Próxima|Jogar/],
};
const confirmaPenaltis = [/Confirmar ordem/];

/**
 * Anda até `fim(estado)` tocando no que avança; devolve toques, segundos e os passos (tela e tempo em cada uma). A
 * partida rolando não conta: o relógio para enquanto a bola rola e volta no apito.
 */
async function caminho(p, fim, { limite = 240_000 } = {}) {
    const t0 = Date.now();
    let toques = 0;
    let parado = 0;
    let ultimo = '';
    let desde = Date.now();
    const passos = [];
    const fecha = (agora) => ultimo && passos.push({ tela: ultimo, s: (agora - desde) / 1000 });
    while (Date.now() - t0 < limite) {
        const e = await estado(p);
        const agora = Date.now();
        if (e !== ultimo) {
            if (verboso) console.error(`${((agora - t0) / 1000).toFixed(1)}s ${e}`);
            fecha(agora);
            ultimo = e;
            desde = agora;
        }
        if (fim(e)) break;
        const rolando = e === 'match';
        if (rolando) {
            // a bola rolando não é espera do jogador: tira do relógio
            await toque(p, confirmaPenaltis);
            const a = Date.now();
            await p.waitForTimeout(400);
            parado += Date.now() - a;
            continue;
        }
        const [tela, camada] = e.split('+');
        if (await toque(p, AVANCA[camada ?? tela] ?? [])) toques++;
        await p.waitForTimeout(150);
    }
    fecha(Date.now());
    const s = (Date.now() - t0 - parado) / 1000;
    return { toques, s: Math.round(s * 10) / 10, passos: passos.filter((x) => x.tela !== 'match') };
}

const rolando = (e) => e === 'match';
const medicoes = [];
for (let r = 0; r < rodadas; r++) {
    const ctx = await browser.newContext({
        viewport: { width: 390, height: 844 },
        locale: 'pt-BR',
        hasTouch: true,
        isMobile: true,
    });
    const p = await ctx.newPage();
    const erros = new Set();
    p.on('pageerror', (e) => erros.add(e.message));
    await p.goto(`${base}/?vel=16&seed=${seed}`, { waitUntil: 'load' });
    const m = {};
    m.abrir = await caminho(p, rolando);
    // espera o apito (a partida rola em 16x)
    await caminho(p, (e) => e.endsWith('+apito'), { limite: 300_000 });
    m['apito→resultado'] = await caminho(p, (e) => e === 'result');
    m['resultado→próxima'] = await caminho(p, rolando);
    // voltar no meio da copa: deixa a 2ª acabar, anda até a escalação e recarrega
    await caminho(p, (e) => e.endsWith('+apito'), { limite: 300_000 });
    await caminho(p, (e) => e === 'lineup' || e === 'home');
    await p.reload({ waitUntil: 'load' });
    m.voltar = await caminho(p, (e) => e === 'lineup' || rolando(e));
    m.erros = [...erros];
    medicoes.push(m);
    await ctx.close();
}
await browser.close();

const nomes = ['abrir', 'apito→resultado', 'resultado→próxima', 'voltar'];
const mediana = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
console.log(`\nPlacar da experiência (${base}, ${rodadas} rodada${rodadas > 1 ? 's' : ''}, mediana)\n`);
console.log('| caminho | toques | segundos | onde mais demora |');
console.log('|---|---|---|---|');
for (const n of nomes) {
    const ms = medicoes.map((m) => m[n]);
    const lentos = [...ms[0].passos]
        .sort((a, b) => b.s - a.s)
        .slice(0, 3)
        .map((x) => `${x.tela} ${x.s.toFixed(1)}s`)
        .join(', ');
    console.log(
        `| ${n} | ${mediana(ms.map((x) => x.toques))} | ${mediana(ms.map((x) => x.s)).toFixed(1)} | ${lentos} |`,
    );
}
const erros = [...new Set(medicoes.flatMap((m) => m.erros))];
console.log(`\nErros: ${erros.length ? erros.join(' | ') : 'nenhum'}`);
if (jsonOut) fs.writeFileSync(jsonOut, JSON.stringify(medicoes, null, 2));
