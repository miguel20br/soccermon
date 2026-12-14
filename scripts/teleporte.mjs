#!/usr/bin/env node
// Conferência do "tudo se move" (ADR 0004 e 0011, docs/planos/nada-teleporta.md). Headless: percorre os FLUXOS do jogo
// (copa do 1º acesso ao título, partida, Mercado, Rota, Copa do Dia, Duelo, Time Ultimate, menus) e acusa o que
// APARECE, SOME, TROCA de conteúdo, PULA de posição ou de número sem animação. Junto, a cada passo, a auditoria visual
// (função `audit`): texto cortado, sobreposição, letra < 12 px, toque < 44 px no celular, rolagem pro lado, palavras
// fixas demais (ADR 0010) e o item marcado apagado ou coberto. Tamanhos do CI: 390x844, 320x568, 844x390 e 1440x900.
//   node scripts/teleporte.mjs <base> [LxA] [--fluxos copa,ut] [--out pasta] [--paralelo N] [--atualizar]
//   (npm run teleporte -- http://localhost:8080)
// Sai com 1 quando acha algo NOVO: o que já se sabe está em scripts/teleporte-conhecidos.json (um achado por linha,
// "fluxo · tela · tipo · seletor"), que só pode diminuir (o CI confere contra a main). `--atualizar` regrava a lista com
// o que apareceu nos fluxos rodados (use depois de consertar). Achado novo roda o fluxo de novo: só conta se repetir.
// Prints de cada passo com achado em <out>/; resumo em <out>/teleporte-<LxA>.json.
// CHROMIUM=<caminho do chrome-headless-shell> (PC) ou PW_CHANNEL=chrome (CI) escolhem o navegador.
// Heurística (pode dar falso positivo): conta como animado o que tem animação/transição finita rodando nele ou num
// pai, ou uma View Transition ou o corte de TV na tela; número que muda tem que passar por valores no meio (contar) ou
// estar animando.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const NPX_PLAYWRIGHT = '/home/bartolomeu/.npm/_npx/9833c18b2d85bc59/node_modules/playwright/index.mjs';
const pw = await import(process.env.PLAYWRIGHT ?? 'playwright').catch(() => import(NPX_PLAYWRIGHT));
const argv = process.argv.slice(2);
const opt = (k, d) => {
    const i = argv.indexOf(`--${k}`);
    return i < 0 ? d : argv.splice(i, 2)[1];
};
const flag = (k) => {
    const i = argv.indexOf(`--${k}`);
    return i >= 0 && !!argv.splice(i, 1);
};
const only = opt('fluxos', '');
const out = opt('out', path.join(os.tmpdir(), 'teleporte'));
const par = Number(opt('paralelo', '1'));
const update = flag('atualizar');
const selftest = flag('autoteste');
const [base = 'http://localhost:8080', size = '390x844'] = argv;
const [W, H] = size.split('x').map(Number);
const mobile = W < 1000;
const KNOWN = new URL('./teleporte-conhecidos.json', import.meta.url);
fs.mkdirSync(out, { recursive: true });

/** Roda dentro da página (antes do jogo): vigia o que aparece, some, troca e pula. Grava só depois de `__tpArm`. */
function watch() {
    const events = [];
    window.__teleporte = events;
    // classes só de movimento (k-swap, CountUp) não dão nome: o achado de antes continua com a mesma chave depois que o
    // texto ganha a passagem (senão cada conserto virava achado "novo" na auditoria visual)
    const MOTION = new Set(['k-swap', 'count-up', 'cu-hl']);
    const label = (el) =>
        // id do useId do React (_r_1t_) muda a cada render: não serve de nome
        `${el.tagName.toLowerCase()}${el.id && !/\d/.test(el.id) ? `#${el.id}` : ''}${[...el.classList]
            .filter((c) => !/\d/.test(c) && !MOTION.has(c))
            .slice(0, 3)
            .map((c) => `.${c}`)
            .join('')}`;
    const named = (el) =>
        el.hasAttribute('id') ||
        (el.hasAttribute('class') && (!el.classList.length || [...el.classList].some((c) => !MOTION.has(c))));
    // elemento sem id nem classe: o pai com nome na frente (um "div" sozinho não diz nada). O número do CountUp é o
    // próprio pai (a nota da vaga, o contador)
    const name = (el) => {
        if (el.classList.contains('count-up') && el.parentElement) return name(el.parentElement);
        const own = label(el);
        if ((el.id && !/\d/.test(el.id)) || [...el.classList].some((c) => !MOTION.has(c))) return own;
        let up = el.parentElement;
        while (up && !named(up)) up = up.parentElement;
        return up ? `${label(up)} ${own}` : own;
    };
    const push = (kind, el, detail = '') => {
        if (!window.__tpArm) return;
        events.push({
            kind,
            el: typeof el === 'string' ? el : name(el),
            detail,
            screen: document.querySelector('.app')?.dataset.screen ?? '?',
        });
    };
    // a auditoria visual (audit, abaixo) usa os mesmos nomes e a mesma fila
    window.__tp = { push, name: (el) => name(el), dirty: true };
    // View Transition ou o corte de TV (src/ui/tv.ts) na tela: a troca acontece por baixo da faixa, não teleporta
    // a troca dentro do startViewTransition acontece antes das animações dele existirem: marca a janela da troca
    let vtUntil = 0;
    const svt = document.startViewTransition?.bind(document);
    if (svt)
        document.startViewTransition = (...a) => {
            vtUntil = performance.now() + 600;
            return svt(...a);
        };
    const vt = () =>
        performance.now() < vtUntil ||
        !!document.querySelector('.tv-cut') ||
        document.getAnimations().some((a) => String(a.effect?.pseudoElement ?? '').startsWith('::view-transition'));
    // laço infinito (brilho, pulso) não é entrada nem saída: só animação/transição que acaba conta
    const finite = (a) =>
        a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Number.POSITIVE_INFINITY;
    const moving = (el) => {
        // cena no relógio dela (walkout: estilo escrito por quadro, data-motion="relogio"): é movimento, só não é CSS
        if (el.closest?.('[data-motion="relogio"]')) return true;
        if (el.getAnimations({ subtree: true }).some(finite)) return true;
        for (let e = el.parentElement; e; e = e.parentElement) if (e.getAnimations().some(finite)) return true;
        return vt();
    };
    const big = (r) => r.width > 24 && r.height > 16;
    const onScreen = (r) => r.bottom > 0 && r.right > 0 && r.top < innerHeight && r.left < innerWidth;
    const shown = (el) => {
        const s = getComputedStyle(el);
        return s.visibility !== 'hidden' && s.opacity !== '0';
    };
    // o que é olhado a cada quadro: pulo de posição e o tamanho de quem some (depois de sair do DOM não tem caixa)
    const TRACK =
        'button, .btn, .panel, li, h1, h2, h3, img, .slot, .tr-obj, section, [role=dialog], [role=status], [role=alert], .modal-backdrop, .k-toast, .k-chip, .chip, [data-exit]';
    const SOME =
        '.modal-backdrop, [role=dialog], [role=status], [role=alert], section, li, .panel, .k-toast, .k-chip, .chip, button, .btn, h1, h2, h3, img';
    const last = new WeakMap(); // el -> [left, top, scrollX, scrollY, visível e grande]
    const leaving = (n) => n.classList.contains('is-leaving') || !!n.closest?.('.is-leaving');

    // números: o valor anterior de cada texto e o histórico de trocas (contar = vários valores em sequência)
    const num = (s) => {
        const t = s.trim();
        if (!t || t.length > 12 || /[:'’]/.test(t)) return null;
        const d = t.replace(/[₽%×x+\s]/g, '').replace(/\.(?=\d{3}\b)/g, '');
        return /^[-−]?\d+$/.test(d) ? Number(d.replace('−', '-')) : null;
    };
    const hist = new WeakMap();
    const numberChanged = (el, a, b) => {
        const t = performance.now();
        const h = (hist.get(el) ?? []).filter((x) => t - x < 3000);
        h.push(t);
        hist.set(el, h);
        requestAnimationFrame(() => {
            const animated = moving(el);
            setTimeout(() => {
                const around = (hist.get(el) ?? []).filter((x) => x > t - 2500 && x < t + 1200).length;
                // o CountUp (src/ui/components/CountUp.tsx) rola por quadro: de 0 a 1 só troca uma vez, e não é pulo
                if (around >= 3 || animated || !el.isConnected || el.closest('.count-up')) return;
                const r = el.getBoundingClientRect();
                if (onScreen(r) && r.width > 0 && shown(el)) push('pulou', el, `${a} → ${b}`);
            }, 1200);
        });
    };
    const textChanged = (el, a, b) => {
        if (!el || leaving(el) || a === b) return;
        const na = num(a);
        const nb = num(b);
        if (na !== null && nb !== null) return numberChanged(el, na, nb);
        // só os dígitos mudaram (relógio, "Começa em 2d 03:12"): é contagem, não troca de conteúdo
        if (a.replace(/\d+/g, '0') === b.replace(/\d+/g, '0') || !a.trim() || !b.trim()) return;
        // máquina de escrever (fala que vai aparecendo): o texto só cresce
        if (b.startsWith(a) || a.startsWith(b)) return;
        requestAnimationFrame(() => {
            if (!el.isConnected || moving(el)) return;
            const r = el.getBoundingClientRect();
            if (onScreen(r) && r.width > 0 && shown(el))
                push('trocou', el, `"${a.trim().slice(0, 30)}" → "${b.trim().slice(0, 30)}"`);
        });
    };

    const start = () => {
        new MutationObserver((list) => {
            window.__tp.dirty = true;
            for (const m of list) {
                if (m.type === 'characterData') {
                    textChanged(m.target.parentElement, m.oldValue ?? '', m.target.data);
                    continue;
                }
                const onlyText = [...m.addedNodes, ...m.removedNodes].every((n) => n.nodeType === 3);
                if (onlyText && m.addedNodes.length + m.removedNodes.length) {
                    const removed = [...m.removedNodes].map((n) => n.data).join('');
                    const added = [...m.addedNodes].map((n) => n.data).join('');
                    if (removed && added) textChanged(m.target, removed, added);
                    continue;
                }
                for (const n of m.addedNodes) {
                    if (!(n instanceof HTMLElement) || leaving(n)) continue;
                    requestAnimationFrame(() => {
                        if (!n.isConnected) return;
                        const r = n.getBoundingClientRect();
                        if (big(r) && onScreen(r) && shown(n) && !moving(n)) push('apareceu', n);
                    });
                }
                for (const n of m.removedNodes) {
                    if (!(n instanceof HTMLElement) || leaving(n)) continue;
                    const ghost = [...m.addedNodes, ...m.target.children].some((c) =>
                        c.classList?.contains('is-leaving'),
                    );
                    // a aba nova entra com fade no lugar da velha (decidido): troca de conteúdo de aba não conta
                    const tab = m.target.closest?.('[role=tabpanel]');
                    const seen = last.get(n);
                    if (ghost || tab || !n.matches(SOME) || !seen?.[4] || seen[5] || vt()) continue;
                    // trocado no mesmo lugar por um novo que entra animado (key nova + k-swap): é passagem, não sumiço
                    // (o React tira o velho e põe o novo em registros separados: vale um irmão de mesma tag)
                    const novo = [...m.addedNodes, ...m.target.children].filter(
                        (a) => a instanceof HTMLElement && !leaving(a) && a.tagName === n.tagName,
                    );
                    if (!novo.length) push('sumiu', n);
                    else requestAnimationFrame(() => novo.some((a) => a.isConnected && moving(a)) || push('sumiu', n));
                }
            }
        }).observe(document.body, { childList: true, subtree: true, characterData: true, characterDataOldValue: true });
        // pulo: o mesmo elemento muda de lugar de um quadro pro outro sem nada animando (nem ele, nem algo da página
        // que mexe no layout, como uma linha abrindo a altura)
        // pulo suspeito espera um quadro: se o elemento continuar andando, é movimento por JS (bola quicando, logo), não
        // um pulo de layout (que muda de lugar uma vez e fica)
        let suspects = [];
        const tick = () => {
            for (const [el, p] of suspects) {
                const r = el.getBoundingClientRect();
                if (el.isConnected && Math.hypot(r.left - p[0], r.top - p[1]) <= 2) push('pulou de lugar', el);
            }
            suspects = [];
            const anims = document.getAnimations().filter(finite);
            const busy = anims.length > 0;
            const targets = new Set(anims.map((a) => a.effect?.target).filter(Boolean));
            const animating = (el) => {
                for (let e = el; e; e = e.parentElement) if (targets.has(e)) return true;
                return false;
            };
            // laço que mexe no lugar (o pacote do UT tremendo no piso): o elemento anda o tempo todo, não pulou. Laço só
            // de brilho (opacidade, cor) não desculpa pulo de layout
            const MOVE = /^(transform|translate|rotate|scale|left|top|right|bottom|offset)/;
            const looping = (el) => {
                for (let e = el; e; e = e.parentElement)
                    for (const a of e.getAnimations())
                        if (
                            a.playState === 'running' &&
                            a.effect?.getKeyframes?.().some((k) => Object.keys(k).some((p) => MOVE.test(p)))
                        )
                            return true;
                return false;
            };
            for (const el of document.querySelectorAll(TRACK)) {
                const r = el.getBoundingClientRect();
                const vis =
                    big(r) && onScreen(r) && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
                // posição na tela e na página: pulo é mudar nas duas (a rolagem mexe só numa; o fixo, só na outra);
                // [5]: estava animando (quem sai com fade e depois é tirado do DOM não sumiu seco)
                const p = [r.left, r.top, scrollX, scrollY, vis, vis && animating(el)];
                const old = last.get(el);
                const d = (dx, dy) => Math.hypot(dx, dy) > 6;
                const jumped =
                    old?.[4] &&
                    vis &&
                    d(p[0] - old[0], p[1] - old[1]) &&
                    d(p[0] + p[2] - old[0] - old[2], p[1] + p[3] - old[1] - old[3]);
                if (jumped && !busy && !moving(el) && !looping(el)) suspects.push([el, p]);
                last.set(el, p);
            }
            requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    };
    if (document.body) start();
    else document.addEventListener('DOMContentLoaded', start);
}

/**
 * Roda dentro da página a cada passo (quando o DOM mudou): os problemas visuais que passavam batido (pedido do Miguel,
 * 05/12/2026). Texto cortado (reticências ou overflow), sobreposição de texto/botão, letra < 12 px, alvo de toque < 44 px
 * no celular, rolagem pro lado, mais de 12 palavras fixas na tela (ADR 0010) e o item marcado apagado ou coberto.
 */
async function audit(mobile) {
    const tp = window.__tp;
    if (!tp?.dirty || !window.__tpArm) return;
    tp.dirty = false;
    // cena no relógio (walkout, data-motion="relogio"): o estilo muda por quadro, sem animação de CSS que o `still` veja.
    // Parado ali é o que não andou em dois quadros (a placa do walkout entra em scale 3 → 1 e, no meio, passa da tela)
    const clock = [...document.querySelectorAll('[data-motion="relogio"] *')];
    const box = (e) => {
        const r = e.getBoundingClientRect();
        return `${r.x},${r.y},${r.width},${r.height}`;
    };
    const before = new Map(clock.map((e) => [e, box(e)]));
    if (clock.length) await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
    const walking = new Set(clock.filter((e) => e.isConnected && box(e) !== before.get(e)));
    const { push, name } = tp;
    const vw = innerWidth;
    const vh = innerHeight;
    const inView = (r) => r.width > 0 && r.height > 0 && r.bottom > 0 && r.right > 0 && r.top < vh && r.left < vw;
    // r > 2 px: o texto só pra leitor de tela (.pf-sr, 1x1 recortado) não é texto na tela
    const seen = (el, r) =>
        inView(r) &&
        r.width > 2 &&
        r.height > 2 &&
        el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
    const own = (el) =>
        [...el.childNodes]
            .filter((n) => n.nodeType === 3)
            .map((n) => n.data)
            .join('')
            .replace(/\s+/g, ' ')
            .trim();
    // no meio de uma animação tudo se cruza: só olha o que está parado
    const still = (el) => {
        for (let e = el; e; e = e.parentElement)
            if (
                walking.has(e) ||
                e
                    .getAnimations()
                    .some((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity)
            )
                return false;
        return true;
    };
    // atrás de uma folha com fundo escuro (Sheet, modal): a folha cobre de propósito
    const scrim = [...document.querySelectorAll('.modal-backdrop:not(.is-leaving)')];
    const behindScrim = (el) => scrim.some((m) => !m.contains(el));
    const skip = (el) => !!el.closest('.is-leaving, [aria-hidden="true"], [inert]') || behindScrim(el);

    // 5. rolagem pro lado
    const ov = document.documentElement.scrollWidth - vw;
    if (ov > 1) push('rolagem pro lado', 'página', `+${ov}px`);

    // quem pode cortar o elemento: o pai, menos quando ele é fixo na tela (a evolução e os momentos moram dentro da
    // quadra, que corta, mas são fixos: a caixa da quadra não corta eles)
    const clipParent = (el) => (getComputedStyle(el).position === 'fixed' ? null : el.parentElement);
    const texts = [];
    for (const el of document.body.querySelectorAll('*')) {
        if (el instanceof SVGElement || skip(el)) continue;
        const t = own(el);
        if (!t || !/[\p{L}\d]/u.test(t)) continue;
        const r = el.getBoundingClientRect();
        if (!seen(el, r)) continue;
        const cs = getComputedStyle(el);
        texts.push({ el, r, t });
        // 3. letra pequena
        // o tamanho na tela: o font-size calculado não conta o zoom do CSS (o palco da revelação amplia a carta 1,3x)
        const fs = Math.round(Number.parseFloat(cs.fontSize) * (el.currentCSSZoom ?? 1) * 100) / 100;
        // a carta (.pc2) é um objeto desenhado inteiro, com a escala de letra decidida na galeria ?cards=1 (visual de
        // carta é com o Miguel): a mesma carta em cada tela não é um achado novo por tela
        // as exceções do piso de 12 px marcadas no CSS (comentário "exceção do piso", letra-minima.test.ts): o "C" do
        // capitão no círculo e a vaga do Vestiário no celular baixo, que a 12 px não cabem (QA 0.11.1)
        const piso = el.matches(
            '.slot .captain-badge, .vt .formation-board .slot :is(.pos-badge, .slot-name, .slot-rating)',
        );
        if (fs < 12 && !el.closest('.pc2') && !piso) push('letra pequena', el, `${fs}px "${t.slice(0, 24)}"`);
        // 1. texto cortado: o próprio texto passa da caixa (reticências do text-overflow), uma caixa de cima que corta
        // (overflow hidden) o esconde, ou a reticência veio escrita no texto
        let cut =
            (cs.overflowX !== 'visible' && el.scrollWidth > el.clientWidth + 1 && el.clientWidth > 0) ||
            (cs.overflowY !== 'visible' && el.scrollHeight > el.clientHeight + 2 && el.clientHeight > 0);
        // (a letra caindo do título, entrando de fora da caixa, não está cortada: só olha quem está parado)
        // dentro de uma caixa com rolagem (a narração): o que passa da borda dela rola, não está cortado; dali pra cima
        // só conta a parte que ela mostra
        let vr = { left: r.left, top: r.top, right: r.right, bottom: r.bottom };
        for (let a = clipParent(el), k = 0; a && k < 4 && !cut && still(el); a = clipParent(a), k++) {
            const as = getComputedStyle(a);
            const ar = a.getBoundingClientRect();
            if (/auto|scroll/.test(as.overflowX + as.overflowY)) {
                vr = {
                    left: Math.max(vr.left, ar.left),
                    top: Math.max(vr.top, ar.top),
                    right: Math.min(vr.right, ar.right),
                    bottom: Math.min(vr.bottom, ar.bottom),
                };
                if (vr.right <= vr.left || vr.bottom <= vr.top) break;
                continue;
            }
            if (as.overflowX !== 'hidden' && as.overflowX !== 'clip' && as.overflowY !== 'hidden') continue;
            cut = vr.right > ar.right + 2 || vr.left < ar.left - 2 || vr.bottom > ar.bottom + 2 || vr.top < ar.top - 2;
        }
        // (a reticência de "Carregando…" num elemento ocupado, aria-busy, é espera, não corte)
        if (cut || (/\p{L}…$/u.test(t) && !el.closest('[aria-busy="true"]')))
            push('texto cortado', el, `"${t.slice(0, 30)}"`);
        // 1b. cortado SEM reticência: o clamp de linhas (-webkit-box) pede N linhas, mas a caixa encolheu antes disso
        // (carta baixa no celular deitado): o "…" da N-ésima linha nunca aparece e a frase acaba no meio, às vezes em
        // meia linha ("ficam 20%" sem o "mais fortes", QA 0.11.1). Tipo próprio: o "…" de propósito é outra coisa
        const clamp = Number.parseInt(cs.webkitLineClamp, 10);
        // (o Chrome calcula o display do -webkit-box com clamp como flow-root: olha o clamp e o overflow)
        if (clamp > 0 && cs.overflowY !== 'visible' && el.scrollHeight > el.clientHeight + 2) {
            const lh = Number.parseFloat(cs.lineHeight) || Number.parseFloat(cs.fontSize) * 1.2;
            if (el.clientHeight + 1 < clamp * lh)
                push(
                    'cortado sem reticência',
                    el,
                    `${el.clientHeight}px de ${clamp} linhas de ${lh}px "${t.slice(0, 30)}"`,
                );
        }
    }

    // 4. alvo de toque pequeno (celular)
    const hits = [
        ...document.querySelectorAll('button, a[href], [role=button], [role=tab], input, select, .slot'),
    ].filter((el) => !skip(el) && seen(el, el.getBoundingClientRect()));
    // o toque conta a área a mais transparente (::before/::after absoluto, o jeito do jogo de dar 44 px a um desenho
    // menor sem mexer no layout: chip, logo, Melhores momentos)
    // (a área é a soma das duas caixas; o pseudo conta da borda de dentro do botão)
    const hitBox = (el) => {
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        let [l, t, rr, b] = [0, 0, r.width, r.height];
        for (const ps of ['::before', '::after']) {
            const c = getComputedStyle(el, ps);
            if (c.content === 'none' || c.display === 'none' || c.position !== 'absolute') continue;
            const x = Number.parseFloat(cs.borderLeftWidth) + (Number.parseFloat(c.left) || 0);
            const y = Number.parseFloat(cs.borderTopWidth) + (Number.parseFloat(c.top) || 0);
            [l, t] = [Math.min(l, x), Math.min(t, y)];
            [rr, b] = [Math.max(rr, x + Number.parseFloat(c.width)), Math.max(b, y + Number.parseFloat(c.height))];
        }
        return [rr - l, b - t];
    };
    if (mobile)
        for (const el of hits) {
            // no meio da entrada (a casa do mapa cresce de 0,7 pro tamanho dela) a caixa ainda não é a do toque
            if (!still(el)) continue;
            const [w, h] = hitBox(el);
            if ((w < 44 || h < 44) && !el.disabled) push('alvo pequeno', el, `${Math.round(w)}x${Math.round(h)}`);
        }

    // 2. sobreposição: dois textos/botões visíveis (nenhum dentro do outro) se cruzando, parados
    // a parte que aparece: o que rolou pra fora de uma caixa com rolagem (o Mercado rola dentro do palco, embaixo da
    // barra da copa) está cortado por ela e não encosta em nada
    const visible = (el) => {
        const r = el.getBoundingClientRect();
        let [l, t, rr, b] = [r.left, r.top, r.right, r.bottom];
        for (let a = clipParent(el); a && a !== document.body; a = clipParent(a)) {
            const as = getComputedStyle(a);
            if (as.overflowX === 'visible' && as.overflowY === 'visible') continue;
            const ar = a.getBoundingClientRect();
            [l, t, rr, b] = [Math.max(l, ar.left), Math.max(t, ar.top), Math.min(rr, ar.right), Math.min(b, ar.bottom)];
        }
        return { left: l, top: t, right: rr, bottom: b };
    };
    // camada de toque invisível (o pacote por cima das cartas: abrir e pular): grande, sem texto próprio, sem fundo nem
    // borda; a caixa dela não desenha nada (o que tem dentro, como a arte do pacote, é olhado por conta própria) e o que
    // está embaixo aparece. Botão de ícone (pequeno) continua contando
    const tapLayer = (el) => {
        const r = el.getBoundingClientRect();
        if (own(el) || r.width * r.height < 10000) return false;
        const cs = getComputedStyle(el);
        return (
            cs.backgroundImage === 'none' &&
            /^rgba\([^)]*,\s*0\)$|^transparent$/.test(cs.backgroundColor) &&
            !Number.parseFloat(cs.borderTopWidth) &&
            cs.boxShadow === 'none'
        );
    };
    const boxes = [...new Set([...texts.map((x) => x.el), ...hits.filter((el) => !tapLayer(el))])]
        .slice(0, 500)
        .map((el) => ({ el, r: visible(el) }))
        .filter(({ r }) => r.right > r.left && r.bottom > r.top);
    const pairs = new Set();
    // camada: o 1º pai fixo/grudado ou diálogo (barra de abas, momento por cima, folha). Conteúdo que rola por baixo da
    // barra fixa ou fica atrás de um momento em tela cheia não é colisão: só compara quem está na mesma camada
    const layers = new Map();
    const layer = (el) => {
        if (layers.has(el)) return layers.get(el);
        let l = document.body;
        for (let e = el; e && e !== document.body; e = e.parentElement) {
            const pos = getComputedStyle(e).position;
            if (pos === 'fixed' || pos === 'sticky' || e.matches('[role=dialog], [aria-modal="true"]')) {
                l = e;
                break;
            }
        }
        layers.set(el, l);
        return l;
    };
    // escondido atrás de uma camada opaca (a carta Destaque antes do carimbo: a nova embaixo da velha, do mesmo tamanho):
    // no centro dele o que aparece é outra caixa com fundo, que não é ele nem o pai dele. Texto sobre texto (sem fundo)
    // continua contando
    const opaque = (cs) => cs.backgroundImage !== 'none' || /^rgb\(|^rgba\([^)]*,\s*1\)|^#/.test(cs.backgroundColor);
    const covered = new Map();
    const hidden = ({ el, r }) => {
        if (covered.has(el)) return covered.get(el);
        const h = document.elementFromPoint((r.left + r.right) / 2, (r.top + r.bottom) / 2);
        let res = false;
        // quem não recebe toque (pointer-events: none) não entra no teste do ponto: não dá pra dizer se está embaixo
        if (h && !el.contains(h) && !h.contains(el) && getComputedStyle(el).pointerEvents !== 'none')
            for (let e = h; e && !e.contains(el) && !res; e = e.parentElement) res = opaque(getComputedStyle(e));
        covered.set(el, res);
        return res;
    };
    for (let i = 0; i < boxes.length; i++)
        for (let j = i + 1; j < boxes.length; j++) {
            const a = boxes[i];
            const b = boxes[j];
            if (a.el.contains(b.el) || b.el.contains(a.el) || layer(a.el) !== layer(b.el)) continue;
            const w = Math.min(a.r.right, b.r.right) - Math.max(a.r.left, b.r.left);
            const h = Math.min(a.r.bottom, b.r.bottom) - Math.max(a.r.top, b.r.top);
            // encostar já conta (o "61" em cima do rótulo GOLEIRO): 1 px de cruzamento nas duas direções
            if (w < 1 || h < 1) continue;
            // dentro da mesma carta é o desenho dela (visual de carta, ?cards=1), não colisão da tela
            const card = a.el.closest('.pc2');
            if (card && card === b.el.closest('.pc2')) continue;
            if (!still(a.el) || !still(b.el) || hidden(a) || hidden(b)) continue;
            const pair = [name(a.el), name(b.el)].sort().join(' × ');
            if (pairs.has(pair)) continue;
            pairs.add(pair);
            push('sobreposto', pair, `${Math.round(w)}x${Math.round(h)}px`);
        }

    // 2b. folha, menu ou diálogo por cima da quadra (prancheta): esconder a quadra que o jogador está mexendo
    for (const board of document.querySelectorAll('.formation-board')) {
        const br = board.getBoundingClientRect();
        if (!seen(board, br)) continue;
        for (const d of document.querySelectorAll('.k-sheet, [role=dialog], [role=menu]')) {
            if (d.contains(board) || d.closest('.is-leaving')) continue;
            const dr = d.getBoundingClientRect();
            const w = Math.min(br.right, dr.right) - Math.max(br.left, dr.left);
            const h = Math.min(br.bottom, dr.bottom) - Math.max(br.top, dr.top);
            const full = dr.width * dr.height > vw * vh * 0.8;
            if (w > 0 && h > 0 && (w * h) / (br.width * br.height) > 0.5 && !full && seen(d, dr))
                push('cobre a quadra', d, `${Math.round(((w * h) / (br.width * br.height)) * 100)}% da quadra`);
        }
    }

    // 6. palavras fixas (ADR 0010: ~12 por tela): o texto que não é dado (sem número, fora de carta, vaga, lista e feed)
    const dado = '.slot, .card, .fut-card2, li, table, .feed-line, .count-up, [data-dado], canvas';
    // momento em tela cheia por cima (cartela do fim, pacote): a tela é ele; o que está atrás não se lê
    // (a folha que está saindo: o Sheet põe o is-leaving no fundo, não nela; o que está atrás já se lê)
    const modals = [...document.querySelectorAll('[aria-modal="true"]')].filter((m) => !m.closest('.is-leaving'));
    const top = modals.find((m) => {
        const r = m.getBoundingClientRect();
        return r.width * r.height > vw * vh * 0.8;
    });
    const fixed = texts.filter((x) => !/\d/.test(x.t) && !x.el.closest(dado) && (!top || top.contains(x.el)));
    const words = fixed.reduce((n, x) => n + x.t.split(' ').filter((w) => /\p{L}{2,}/u.test(w)).length, 0);
    if (words > 12) {
        const where = modals[0];
        push(
            'palavras demais',
            where ? where : 'tela',
            `${words} palavras: "${fixed
                .map((x) => x.t)
                .join(' / ')
                .slice(0, 80)}"`,
        );
    }

    // 7. o marcado tem que ser o mais destacado: apagado (opacidade/filtro de um pai) ou coberto por outra camada
    for (const el of document.querySelectorAll(
        '[aria-selected="true"], [aria-pressed="true"], [aria-current]:not([aria-current="false"]), .selected',
    )) {
        if (skip(el)) continue;
        const r = el.getBoundingClientRect();
        if (!inView(r) || r.width < 8 || !still(el)) continue;
        let lum = 1;
        for (let e = el; e && e !== document.body; e = e.parentElement) {
            const cs = getComputedStyle(e);
            lum *= Number(cs.opacity);
            for (const m of cs.filter.matchAll(/(brightness|opacity)\(([\d.]+)(%?)\)/g))
                lum *= Number(m[2]) / (m[3] ? 100 : 1);
            const g = cs.filter.match(/grayscale\(([\d.]+)(%?)\)/);
            if (g) lum *= 1 - (Number(g[1]) / (g[2] ? 100 : 1)) * 0.4;
        }
        if (lum < 0.8) push('marcado apagado', el, `${Math.round(lum * 100)}%`);
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        // coberto por um momento em tela cheia (pacote, walkout) é de propósito; por um pedaço da tela, não
        const cover = top?.closest('[role=dialog], [aria-modal="true"], .k-moment')?.getBoundingClientRect();
        const full = cover && cover.width * cover.height > vw * vh * 0.8;
        // (o que cobre passando, como o selo que bate e some, também não)
        if (top && !el.contains(top) && !top.contains(el) && !full && still(top))
            push('marcado coberto', el, `por ${name(top)}`);
    }
}

// ---------- o motorista: abre, toca e anda pelos fluxos ----------

const browser = await pw.chromium.launch({
    headless: true,
    channel: process.env.PW_CHANNEL || undefined,
    executablePath: process.env.CHROMIUM || undefined,
});
// `--autoteste`: a auditoria numa página de exemplo (sem o jogo), um caso certo e um errado de cada regra que já deu
// falso positivo. Roda no CI antes dos fluxos
if (selftest) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await page.setContent(`<style>@keyframes g{from{scale:.5}}.grow{position:absolute;left:300px;top:0;width:60px;height:60px;animation:g 60s backwards}body{margin:0;font:16px sans-serif}button{position:relative;width:100px;height:36px;border:0}
        .stack{position:absolute;top:0;display:grid}.stack>div{grid-area:1/1;width:120px;height:60px;background:#222}
        .x{position:absolute;top:100px}.hit::before{content:"";position:absolute;inset:-4px 0}</style>
        <button class="grow">ok</button><div class="stack"><div class="under"><span class="u">Novo 97</span></div><div class="over"><span class="o">Velho 94</span></div></div>
        <span class="x xa">colide</span><span class="x xb">colide</span>
        <div style="position:absolute;top:200px"><button class="hit">ok</button><button class="tiny">ok</button>
        <p style="zoom:2;font-size:8px">ampliado</p><p class="small" style="font-size:10px">miúda</p>
        <div class="pc2"><span style="font-size:6px">carta</span><b class="ca" style="position:absolute;top:300px">nome</b><b class="cb" style="position:absolute;top:304px">raro</b></div></div>
        <span style="position:absolute;top:780px" class="sob">NOVO</span><button class="layer" style="position:absolute;left:0;top:770px;width:200px;height:60px;background:none;border:0"><i style="display:block;width:20px;height:20px;margin-left:150px;background:#fff"></i></button>
        <span style="position:absolute;top:800px;left:300px" class="sobx">X</span><button class="ico" style="position:absolute;left:290px;top:796px;width:44px;height:44px;background:none;border:0"><i style="display:block;width:20px;height:20px"></i></button>
        <div style="position:absolute;top:560px;width:300px;height:120px;overflow:hidden"><div style="max-height:60px;overflow-y:auto">${'<p class="fl" style="margin:0;height:30px">linha da narração</p>'.repeat(6)}</div>
        <button aria-busy="true" style="width:auto">Carregando a quadra…</button><b class="tr">Assistência de…</b>
        <div style="width:60px;overflow:hidden"><span class="cortado" style="white-space:nowrap">texto comprido demais</span></div>
        <div style="display:grid;width:90px;height:60px;align-content:start;font-size:12px;line-height:15px;overflow:hidden"><b style="height:32px">nome</b><span class="meio" style="display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:4;overflow:hidden">Golpes do tipo Inseto ficam 20% mais fortes.</span></div>
        <div style="width:90px;font-size:12px;line-height:15px"><span class="reti" style="display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden">Golpes do tipo Inseto ficam 20% mais fortes.</span></div></div>
        <div data-motion="relogio"><div style="position:fixed;left:200px;top:690px;width:90px;height:40px;overflow:hidden"><b class="pl" style="position:absolute;left:20px;top:10px;scale:3">PLACA</b></div>
        <div style="position:fixed;left:200px;top:740px;width:90px;height:40px;overflow:hidden"><b class="pa" style="position:absolute;left:20px;top:10px;scale:3">PARADA</b></div></div>
        <div class="is-leaving"><div class="ghost" aria-modal="true" style="position:fixed;left:0;top:830px;width:60px;height:10px"></div></div>`);
    // a placa do walkout: o relógio da cena escreve o scale a cada quadro
    await page.evaluate(() => {
        const pl = document.querySelector('.pl');
        const f = (t) => {
            pl.style.scale = String(3 + Math.sin(t / 40) * 0.2);
            requestAnimationFrame(f);
        };
        requestAnimationFrame(f);
    });
    await page.evaluate(watch);
    await page.evaluate(() => {
        window.__tpArm = true;
    });
    await page.evaluate(audit, true);
    const got = new Set(await page.evaluate(() => window.__teleporte.map((e) => `${e.kind} · ${e.el}`)));
    const want = {
        'sobreposto · span.x.xa × span.x.xb': true, // texto sobre texto, sem fundo: conta
        'sobreposto · span.o × span.u': false, // a carta de baixo, coberta pela de cima: não
        'alvo pequeno · button.tiny': true,
        'alvo pequeno · button.hit': false, // 36 px de desenho + 8 do ::before
        'letra pequena · p.small': true,
        'letra pequena · p': false, // 8 px com zoom 2 = 16 na tela
        'letra pequena · div.pc2 span': false, // dentro da carta
        'sobreposto · b.ca × b.cb': false, // o desenho da própria carta
        'texto cortado · p.fl': false, // a linha que rolou pra fora da narração (caixa com rolagem) rola, não corta
        'texto cortado · span.cortado': true,
        'texto cortado · button': false, // "Carregando…" com aria-busy
        'texto cortado · b.tr': true, // reticência escrita no texto
        'cortado sem reticência · span.meio': true, // clamp de 4 numa caixa de menos de 2 linhas: corta no meio
        'cortado sem reticência · span.reti': false, // clamp de 2 que cabe: termina em "…"
        'sobreposto · button.layer × span.sob': false, // camada de toque transparente por cima (o pacote)
        'sobreposto · button.ico × span.sobx': true, // botão de ícone pequeno por cima do texto conta
        'alvo pequeno · button.grow': false, // crescendo na entrada (scale 0,5 → 1): mede quando parar
        'texto cortado · b.pl': false, // a placa entrando no relógio da cena (scale por quadro): mede quando parar
        'texto cortado · b.pa': true, // a mesma placa parada e maior que a caixa: corta
        'palavras demais · tela': true, // as palavras da página...
        'palavras demais · div.ghost': false, // ...não são da folha que está saindo (o is-leaving fica no fundo dela)
    };
    const bad = Object.entries(want).filter(([k, v]) => got.has(k) !== v);
    console.log(
        bad.length
            ? `autoteste FALHOU:\n${bad.map(([k, v]) => `${v ? 'faltou' : 'sobrou'}: ${k}`).join('\n')}\n(achados: ${[...got].join(' | ')})`
            : 'autoteste ok',
    );
    await browser.close();
    process.exit(bad.length ? 1 : 0);
}
// o que tirar a pessoa do jogo ou mexer em conta: o piloto nunca toca
const NEVER =
    /Compartilhar|Abandonar|Desistir|Apagar|Excluir|Entrar com|Google|Copiar|Sair da conta|Sair da sala|Restaurar|Baixar|Nova copa/i;
// com um momento ou uma folha aberta por cima, ninguém toca no que está atrás
const behind = (e) =>
    !!e.closest('[inert]') || [...document.querySelectorAll('[aria-modal="true"]')].some((m) => !m.contains(e));

/** Um fluxo: página nova (save vazio), um passo por vez; cada passo junta o que a página acusou. */
async function runFlow(fluxo, fn) {
    const ctx = await browser.newContext({
        viewport: { width: W, height: H },
        locale: 'pt-BR',
        hasTouch: mobile,
        isMobile: mobile,
    });
    // sorteio fixo (semente da copa, opções do draft, recompensas, salt do Time Ultimate): a mesma rodada sempre vê as
    // mesmas telas, e a lista de conhecidos não muda com a sorte. Cada ponto do código que sorteia tem a sua sequência:
    // com uma só, o que sorteia por quadro (a grama da Home, as partículas, o desenho do corte) gastava números num ritmo
    // que muda a cada rodada, e a semente da copa saía outra (rival, capitão e draft diferentes em cada CI)
    await ctx.addInitScript(() => {
        const seq = new Map();
        Math.random = () => {
            const lim = Error.stackTraceLimit;
            Error.stackTraceLimit = 2;
            const at = new Error().stack.split('\n')[2] ?? '';
            Error.stackTraceLimit = lim;
            const x = ((seq.get(at) ?? 0x50cce4) * 1664525 + 1013904223) >>> 0;
            seq.set(at, x);
            return x / 2 ** 32;
        };
    });
    await ctx.addInitScript(watch);
    // balões do tutorial (Coach.tsx) cobrem os botões: o 1º aparece (e é vigiado), o Pular fecha o resto, como na fumaça
    await ctx.addInitScript(() => setInterval(() => document.querySelector('.coach-skip')?.click(), 700));
    /** O 1º que está na largura da tela: abas e painéis lado a lado deixam cópias fora dela (o Playwright não alcança). */
    const inView = async (loc) => {
        const k = Math.min(await loc.count().catch(() => 0), 20);
        for (let i = 0; i < k; i++) {
            const b = await loc
                .nth(i)
                .boundingBox()
                .catch(() => null);
            if (b && b.width > 0 && b.x < W - 1 && b.x + b.width > 1) return loc.nth(i);
        }
        return null;
    };
    const page = await ctx.newPage();
    const found = new Map(); // chave -> { passo, detalhe, print }
    let n = 0;
    const T0 = Date.now();
    const log = (...a) => console.log(`[${fluxo} ${size} ${((Date.now() - T0) / 1000).toFixed(0)}s]`, ...a);
    const collect = async (passo) => {
        await page.evaluate(audit, mobile).catch(() => {});
        const ev = await page.evaluate(() => window.__teleporte.splice(0)).catch(() => []);
        let shot = '';
        for (const e of ev) {
            const key = `${fluxo} · ${e.screen} · ${e.kind} · ${e.el}`;
            if (found.has(key)) continue;
            if (!shot) {
                shot = `${size}-${fluxo}-${String(++n).padStart(2, '0')}.png`;
                await page.screenshot({ path: path.join(out, shot) }).catch(() => {});
            }
            found.set(key, { passo, detalhe: e.detail, print: shot });
        }
    };
    const F = {
        page,
        log,
        /** Abre a URL (com ?motion=1, o fantasma de saída ligado no Playwright, e ?vel=16) e começa a vigiar. */
        async go(url, { wait = 1500 } = {}) {
            const u = new URL(url, base);
            u.searchParams.set('motion', '1');
            if (!u.searchParams.has('vel')) u.searchParams.set('vel', '16');
            await page.goto(u.href, { waitUntil: 'load' });
            await page.waitForTimeout(wait);
            await page.evaluate(() => {
                window.__tpArm = true;
            });
        },
        screen: () => page.evaluate(() => document.querySelector('.app')?.dataset.screen ?? '?').catch(() => '?'),
        vis: (sel) =>
            page
                .locator(`${sel} >> visible=true`)
                .count()
                .then((k) => k > 0)
                .catch(() => false),
        /** Um passo: roda, espera assentar e junta os achados com o nome do passo. Falha no passo não para o fluxo. */
        async step(passo, fn2, settle = 500) {
            try {
                await fn2();
            } catch (e) {
                log(`passo "${passo}" falhou: ${String(e).split('\n')[0]}`);
            }
            await page.waitForTimeout(settle);
            await collect(passo);
        },
        /** Toca no 1º visível que casa (seletor ou texto do botão). */
        async click(what, timeout = 4000) {
            const all =
                what instanceof RegExp
                    ? page.locator('button:visible, [role=button]:visible', { hasText: what })
                    : page.locator(`${what} >> visible=true`);
            await F.press((await inView(all)) ?? all.first(), timeout);
        },
        /** Clique; o botão com enfeite em laço nunca fica "estável" pro Playwright: depois de 2 s, à força. */
        async press(loc, timeout = 4000) {
            await loc.click({ timeout: Math.min(timeout, 2000) }).catch(async (e) => {
                if (timeout <= 2000) throw e;
                // painel com rolagem que encaixa (scroll-snap) devolve o botão pra fora a cada rolagem do Playwright:
                // o clique do próprio DOM, sem rolar
                await loc
                    .click({ timeout: timeout - 2000, force: true })
                    .catch(() => loc.evaluate((b) => b.click(), null, { timeout: 1000 }));
            });
        },
        /** Toca em cada elemento visível dos seletores (abas, "?", linhas que abrem Sheet) e fecha com Esc. */
        async poke(sels, max = 12) {
            for (const sel of sels) {
                const k = Math.min(max, await page.locator(sel).count());
                for (let i = 0; i < k; i++) {
                    const el = page.locator(sel).nth(i);
                    if (!(await el.isVisible().catch(() => false)) || !(await inView(el))) continue;
                    if (await el.evaluate(behind).catch(() => true)) continue;
                    if (NEVER.test((await el.innerText().catch(() => '')) ?? '')) continue;
                    await F.step(
                        `tocar ${sel}[${i}]`,
                        async () => {
                            await el.click({ timeout: 2000 }).catch(() => {});
                            await page.waitForTimeout(450);
                            // o que abriu (folha, menu da carta) é auditado aberto, antes do Esc
                            await collect(`tocar ${sel}[${i}] (aberto)`);
                            await page.keyboard.press('Escape');
                        },
                        350,
                    );
                }
            }
        },
        /**
         * Piloto: a cada volta toca no botão que leva adiante na tela atual (PILOT) até `until()` ou o tempo acabar.
         * `onScreen[tela]` roda uma vez na 1ª visita de cada tela (pra tocar no que é dela).
         */
        async pilot({ until, ms = 120000, onScreen = {}, skip = true }) {
            const t0 = Date.now();
            const visited = new Set();
            let prev = '';
            let same = 0;
            while (Date.now() - t0 < ms) {
                const s = await F.screen();
                if (await until?.(s)) return true;
                // muitas voltas na mesma tela: a saída dela (Pular, Sair) antes do botão de sempre
                same = s === prev ? same + 1 : 0;
                prev = s;
                if (!visited.has(s)) {
                    visited.add(s);
                    if (onScreen[s]) await onScreen[s](F);
                }
                const stuck = same >= 8 && same % 2 === 0 ? (ESCAPE[s] ?? []) : [];
                // em círculo: uma folha aberta pode estar segurando a tela
                if (stuck.length) await page.keyboard.press('Escape');
                const sels = [
                    ...stuck,
                    ...(PILOT[s] ?? []),
                    ...(skip ? ['.bc-skip:not([disabled])'] : []),
                    ...FALLBACK,
                ];
                let did = false;
                for (const sel of sels) {
                    const loc =
                        sel instanceof RegExp
                            ? page.locator('button:visible', { hasText: sel })
                            : page.locator(`${sel} >> visible=true`);
                    const el = await inView(loc);
                    if (!el || !(await el.isVisible().catch(() => false))) continue;
                    if (await el.isDisabled().catch(() => true)) continue;
                    if (await el.evaluate(behind).catch(() => true)) continue;
                    if (NEVER.test((await el.innerText().catch(() => '')) ?? '')) continue;
                    await F.step(`${s}: ${String(sel)}`, () => F.press(el), 700);
                    did = true;
                    break;
                }
                if (!did) await F.step(`${s}: esperando`, () => page.waitForTimeout(800), 0);
            }
            // pra quem for ajustar o PILOT: o que dava pra tocar ali
            const btns = await page
                .locator('button:visible')
                .evaluateAll((bs) => bs.map((b) => `${b.className} "${b.innerText.replace(/\s+/g, ' ').slice(0, 30)}"`))
                .catch(() => []);
            log(`piloto: o tempo acabou na tela ${await F.screen()}; botões: ${btns.join(' | ')}`);
            await page.screenshot({ path: path.join(out, `${size}-${fluxo}-PILOTO.png`) }).catch(() => {});
            return false;
        },
    };
    try {
        await fn(F);
    } catch (e) {
        log(`parou: ${String(e).split('\n')[0]}`);
        await page.screenshot({ path: path.join(out, `${size}-${fluxo}-FALHA.png`) }).catch(() => {});
    }
    await collect('fim');
    await ctx.close();
    log(`${found.size} achado(s)`);
    return found;
}

// o botão que leva adiante em cada tela (o 1º visível e ativo); o FALLBACK vale pra qualquer tela
const PILOT = {
    home: ['.mm-play:not(.off)', '.es-play'],
    draft: ['.cpack-btn', '.fut-action:visible', '.slot.target', '.fc-choose', '.btn.primary.wide'],
    lineup: ['.btn.primary.wide'],
    match: ['button.vs-start:not([disabled])', /2º tempo/, /^Ver resultado/, /Bater|Cobrar|Chutar/],
    'ultimate-match': ['button.vs-start:not([disabled])', /2º tempo/, /^Ver resultado|^Continuar/],
    result: [
        /Escolher recompensa/,
        /^Continuar|^Próxim|^Avançar|^Seguir/,
        '.btn.primary.big',
        '.btn.confirm.big',
        '.res-home',
    ],
    reward: ['.k-sheet .slot.target', '.slot.target', '.fut-action:not(:has-text("Escolhido"))', '.reward-skip'],
    shop: ['.shop-pack-skip', '.btn.confirm:not(.shop-buy)'],
    map: ['.btn.confirm.wide', '.btn.primary.wide', '.cm-node.open'],
    event: ['.btn.primary', '.target-btn', '.ev-opt'],
    treino: ['.tr-mon.bench', '.btn.confirm', '.btn.primary'],
    group: ['.btn.primary', '.btn.confirm'],
    // Time Ultimate: rasgar o pacote, virar o Pick, guardar, abrir todos, o próximo
    ultimate: [
        '.wk-ph-go',
        '.ut-go',
        '.cpack-btn',
        '.ut-pick-all',
        '.ut-pick-opt .btn',
        '.ut-pack-keep',
        '.ut-open-all',
        '.ut-pack-acts .btn.confirm',
        '.ut-b-cta',
        '.es-play',
        'button.btn.confirm',
    ],
};
// a saída de cada tela quando o piloto anda em círculo
const ESCAPE = { reward: ['.reward-skip'], shop: ['.btn.confirm:not(.shop-buy)'] };
const FALLBACK = ['.btn.primary.wide', '.btn.confirm.wide', '.btn.primary.big', '.btn.confirm.big', '.cb-gold'];

// o que tocar em cada tela na 1ª visita: abas, "?", linhas que abrem folha, botões da barra da partida
const SECUNDARIOS = ['[role=tab]', '.k-info', '.k-sheetrow', '.bc-tabs button', '.bc-seg button'];
const explore =
    (extra = []) =>
    async (F) =>
        F.poke([...SECUNDARIOS, ...extra], 6);

/** A partida até o apito: intervalo (2º tempo), pedido de tempo, golpe máximo quando acender; depois Ver resultado. */
async function partida(F, { pular = false, ms = 150000, pularApos = 8000 } = {}) {
    const { page } = F;
    await F.step(
        'versus',
        async () => {
            // o VERSUS (a copa) ou a quadra direto (os ?demo= de partida começam rolando)
            await page
                .locator('button.vs-start:not([disabled]), .bc-skip, .bc-hudbtn, .sl-btn >> visible=true')
                .first()
                .waitFor({ timeout: 40000 });
            if (await F.vis('button.vs-start:not([disabled])')) await F.click('button.vs-start:not([disabled])');
        },
        2500,
    );
    await F.poke(['.bc-hudbtn'], 4);
    let timeout = false;
    const t0 = Date.now();
    while (Date.now() - t0 < ms) {
        if (await F.vis('button:has-text("2º tempo")')) await F.step('intervalo', () => F.click(/2º tempo/), 900);
        if (
            !timeout &&
            (await page
                .locator('.sl-btn:not([disabled])')
                .first()
                .isVisible()
                .catch(() => false))
        ) {
            timeout = true;
            await F.step('pedido de tempo', () => F.click('.sl-btn:not([disabled])'), 1500);
        }
        const max = page.locator('.bc-maxthumb.ready, .sl-max.ready').first();
        if (await max.isVisible().catch(() => false)) await F.step('golpe máximo', () => F.press(max), 2500);
        if (await F.vis('button:has-text("Ver resultado")')) break;
        if (pular && Date.now() - t0 > pularApos && (await F.vis('.bc-skip:not([disabled])')))
            await F.step('pular pro fim', () => F.click('.bc-skip:not([disabled])'), 500);
        await F.step('partida', () => page.waitForTimeout(700), 0);
    }
    await F.step('apito → resultado', () => F.click(/^Ver resultado/, 8000), 2500);
}

const FLUXOS = {
    // a lista de menus de antes (0.8.9): abas, seletores e botões de abrir de cada tela
    async menus(F) {
        const PAGES = [
            ['/', ['.amb-tab', '.news-fab']],
            ['/?demo=colecao', ['.pf-hero', '.pf-name', '.pf-editcard-open', '.pf-level']],
            ['/?demo=sala', ['.tr-ic', '.room-wall:not(:disabled)']],
            ['/?demo=album', ['[role=tab]']],
            ['/?demo=amigos', ['.fr-open', '.fr-more']],
            ['/?lab=kit', ['.k-step-btn', '.k-option', '.k-info', '.k-sheetrow']],
            ['/?demo=novidades', ['[role=tab]', '.k-sheetrow']],
        ];
        for (const [url, sels] of PAGES) {
            await F.go(url);
            await F.poke(sels);
        }
    },
    // 1ª visita → draft → escalação → partida inteira → Resultado → recompensa → ... até o título ou a eliminação
    async copa(F) {
        const { page } = F;
        await F.go('/', { wait: 2500 });
        // balões do tutorial: o 1º acesso tem; o piloto lê e pula
        await F.step('1ª visita: JOGAR', () => F.click('.es-play', 10000), 1500);
        await F.pilot({
            until: (s) => s === 'lineup',
            onScreen: { draft: explore(['.fc-arrow']) },
            ms: 90000,
        });
        await F.poke(['.vt-obj', '.vt-rival', ...SECUNDARIOS], 4);
        for (let jogo = 1; jogo <= 5; jogo++) {
            if ((await F.screen()) !== 'lineup') break;
            await F.step(`jogo ${jogo}: Jogar`, () => F.click('.btn.primary.wide'), 1500);
            // o 1º jogo anda ~75 s (VERSUS, intervalo, pedido de tempo, golpe máximo) e pula: inteiro ele passava dos
            // 150 s do limite no CI e segurava o job da copa acima de 5 min
            await partida(F, { pular: true, pularApos: jogo > 1 ? 8000 : 75000 });
            await F.pilot({
                until: (s) => s === 'lineup' || s === 'home',
                onScreen: { result: explore(['.res-more']), reward: explore() },
                ms: 60000,
            });
            await page.waitForTimeout(500);
        }
        await F.step('de volta na Home', () => page.waitForTimeout(1500));
    },
    // os momentos da partida que a copa curta não garante: golpe máximo, evolução (revelação → Resultado), derrota,
    // acréscimos, pênaltis, campeão
    async partida(F) {
        for (const demo of ['maximo', 'evolucao', 'fim&res=derrota', 'acrescimos', 'penaltis', 'campeao']) {
            await F.go(`/?demo=${demo}`, { wait: 2500 });
            // o campeão já abre no título (a copa inteira joga sozinha)
            if (demo !== 'campeao') {
                await F.step(`${demo}: Jogar`, () => F.click('.btn.primary.wide', 15000), 1500);
                await partida(F, { pular: true, ms: 60000 });
            }
            await F.pilot({
                until: (s) => s !== 'result' && s !== 'match',
                ms: 25000,
                onScreen: { result: explore() },
            });
        }
    },
    async mercado(F) {
        await F.go('/?demo=mercado', { wait: 2500 });
        await F.poke(
            [
                '.shop-sponsor-rail .shop-buy',
                '.shop-rack .shop-buy',
                '.shop-rail-arrow.on',
                '.shop-sponsor-row',
                '.shop-head .k-info',
            ],
            4,
        );
        await F.pilot({ until: (s) => s === 'lineup', ms: 30000 });
        await F.go('/?demo=mt', { wait: 2500 });
        await F.pilot({ until: (s) => s !== 'reward', ms: 30000, onScreen: { reward: explore() } });
    },
    // Rota Índigo: mapa, casas (Treino, Evento, Centro, Pedra, Grupo) e o fim
    async rota(F) {
        for (const [demo, sels] of [
            ['mapa', ['.target-btn', '.k-info']],
            ['treino', ['.tr-mon:not(.still)', '.tr-bed']],
            ['evento', ['.ev-opt']],
            ['centro', []],
            ['pedra', []],
            ['grupo', ['.k-info']],
            ['rota-fim', []],
        ]) {
            await F.go(`/?demo=${demo}`, { wait: 2500 });
            await F.poke([...sels, ...SECUNDARIOS], 4);
            await F.pilot({ until: (s) => s === 'lineup' || s === 'home', ms: 15000 });
        }
    },
    async dia(F) {
        for (const demo of ['dia', 'liga']) {
            await F.go(`/?demo=${demo}`, { wait: 2500 });
            await F.poke(['.k-info', '.k-sheetrow', ...SECUNDARIOS], 4);
        }
    },
    // Duelo: só a sala (criar, o código, voltar)
    async duelo(F) {
        await F.go('/?duelo=1', { wait: 2500 });
        await F.poke(SECUNDARIOS, 4);
        await F.step('voltar', () => F.page.keyboard.press('Escape'));
    },
    // Time Ultimate inteiro pela porta da frente: menu de modos → 1º acesso → pacotes → Pick → Clube/Elenco → Loja,
    // Objetivos, Evolução → partida e pós-jogo
    async ut(F) {
        // 1º acesso pela porta da frente: menu de modos → Time Ultimate → o JOGAR do Início abre o 1º pacote (rasgar,
        // walkout, Pick, guardar), a Loja e as abas
        await F.go('/?lab=ultimate', { wait: 3000 });
        await F.step('menu de modos: Time Ultimate', () => F.click('.mm-s-ultimate'), 900);
        await F.step('JOGAR', () => F.click('.mm-play:not(.off)'), 2500);
        await F.pilot({ until: (s) => s === 'ultimate-match', ms: 60000, skip: false });
        await F.poke(['.ut-tab', '.ut-block', '.bc-seg button', '.ut-grp-head', '.k-sheetrow', '.k-info'], 6);
    },
    // a 2ª metade do Time Ultimate, em paralelo com a 1ª (o CI roda as duas no job do UT); os achados saem como "ut"
    async utmeta(F) {
        // a partida e o pós-jogo (objetivo de gols, Evolução): ?demo=ut-meta começa na partida
        await F.go('/?demo=ut-meta', { wait: 2500 });
        await partida(F, { ms: 120000 });
        await F.pilot({ until: async (s) => s === 'ultimate' && (await F.vis('.ut-tab')), ms: 45000, skip: false });
        // Clube/Elenco com 20 cartas e a faixa: cada vaga (o menu da carta), as listas e os segmentos
        await F.go('/?demo=ut-meta&clube=1', { wait: 2500 });
        await F.step('Clube', () => F.click('#ut-tab-club'), 900);
        await F.poke(['.slot', '.ut-captain-box .k-sheetrow', '.bc-seg button', '.ut-grp-head'], 8);
        // a faixa do Elenco: segurar uma carta (o menu dela, a quadra apagando, a vaga marcada)
        await F.poke(['.ut-strip .slot'], 3);
        // Cartas (a lista): o menu de cada carta
        await F.step('Cartas', () => F.click('.ut-club-seg button:nth-child(2)'), 900);
        await F.poke(['.ut-cards .fut-card2', '.ut-cards button'], 3);
    },
};

// ---------- roda, compara com a lista conhecida e conta ----------

const names = only ? only.split(',') : Object.keys(FLUXOS);
/** O nome do fluxo nas chaves: as metades de um fluxo grande saem com o nome dele. */
const ALIAS = { utmeta: 'ut' };
const keyName = (f) => ALIAS[f] ?? f;
async function runAll(list) {
    const res = new Map();
    const queue = [...list];
    await Promise.all(
        Array.from({ length: Math.max(1, par) }, async () => {
            while (queue.length) {
                const f = queue.shift();
                for (const [k, v] of await runFlow(keyName(f), FLUXOS[f])) res.set(k, v);
            }
        }),
    );
    return res;
}
const found = await runAll(names);
const known = fs.existsSync(KNOWN) ? JSON.parse(fs.readFileSync(KNOWN, 'utf8')) : [];
const knownSet = new Set(known);
let novos = [...found.keys()].filter((k) => !knownSet.has(k));
// achado novo: o fluxo roda de novo e só fica o que repetir (a página tem tempo de verdade; um quadro atrasado no CI
// não pode derrubar a rodada)
if (novos.length && !update) {
    const flows = new Set(novos.map((k) => k.split(' · ')[0]));
    const again = names.filter((f) => flows.has(keyName(f)));
    console.log(`achado novo em ${again.join(', ')}: rodando de novo pra confirmar`);
    const second = await runAll(again);
    novos = novos.filter((k) => second.has(k));
    for (const [k, v] of second) if (!found.has(k)) found.set(k, v);
}
await browser.close();
const ran = new Set(names.map(keyName));
const stale = known.filter((k) => ran.has(k.split(' · ')[0]) && !found.has(k));
const byFlow = {};
for (const [k, v] of found) {
    const f = k.split(' · ')[0];
    byFlow[f] = [...(byFlow[f] ?? []), { achado: k, ...v, novo: novos.includes(k) }];
}
fs.writeFileSync(path.join(out, `teleporte-${size}.json`), JSON.stringify(byFlow, null, 2));
for (const [f, list] of Object.entries(byFlow)) {
    console.log(`\n## ${f}: ${list.length}`);
    for (const x of list)
        console.log(
            `${x.novo ? 'NOVO ' : ''}${x.achado}  (${x.passo}${x.detalhe ? `; ${x.detalhe}` : ''}; ${x.print})`,
        );
}
// exitCode em vez de process.exit: com a saída num pipe (| tee no CI) o exit cortava a lista no meio
if (update) {
    const keep = known.filter((k) => !ran.has(k.split(' · ')[0]));
    const next = [...new Set([...keep, ...found.keys()])].sort();
    fs.writeFileSync(KNOWN, `${JSON.stringify(next, null, 4)}\n`);
    console.log(`\nlista de conhecidos regravada: ${known.length} → ${next.length}`);
} else {
    if (stale.length)
        console.log(
            `\n${stale.length} conhecido(s) não apareceram (consertados? rode com --atualizar):\n${stale.join('\n')}`,
        );
    if (novos.length) {
        console.log(
            `\n${novos.length} achado(s) NOVO(S) (fora de scripts/teleporte-conhecidos.json):\n${novos.join('\n')}`,
        );
        process.exitCode = 1;
    } else console.log(`\nok: nada novo (${found.size} achado(s) conhecidos em ${names.length} fluxo(s))`);
}
