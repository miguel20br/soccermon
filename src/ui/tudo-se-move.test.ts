import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// ADR 0011 (tudo se move): texto que troca no mesmo lugar não troca seco. O padrão é o `k-swap` (src/ui/motion.css):
// key nova no elemento, o React monta o novo e ele entra com fade. O `npm run teleporte` acusava estes como "trocou".
const read = (f: string) => readFileSync(f, 'utf8');

describe('k-swap: troca de texto com passagem', () => {
    it('a classe anima a entrada, sem prender o elemento (nem both nem forwards)', () => {
        const css = read('src/ui/motion.css');
        const rule = css.match(/\.k-swap\s*\{([^}]*)\}/)?.[1] ?? '';
        expect(rule).toMatch(/animation:\s*swap-in\b/);
        expect(rule).not.toMatch(/\b(both|forwards)\b/);
        expect(css).toMatch(/@keyframes swap-in\s*\{[^}]*opacity:\s*0/);
    });

    // cada troca que o teleporte achou nos fluxos (05/12/2026): o texto novo ganha key própria e entra com k-swap
    it.each([
        ['src/ui/screens/Draft.tsx', /<h1 key=\{title\} className="k-swap">/],
        ['src/ui/screens/Draft.tsx', /<p key=\{hint\} className="muted k-swap">/],
        ['src/ui/screens/Reward.tsx', /<h2 key=\{passing \? 'pass' : 'pick'\} className="k-swap">/],
        ['src/ui/screens/Reward.tsx', /<span key=\{chosen === i \? 'chosen' : 'pick'\} className="k-swap">/],
        ['src/ui/components/HallParade.tsx', /<span key=\{i < total \? 'skip' : 'close'\} className="k-swap">/],
        ['src/ui/components/MatchHud.tsx', /<span key=\{clock\.text \? clock\.main : 'minuto'\} className="k-swap">/],
    ])('%s troca com k-swap (%s)', (file, re) => {
        expect(read(file)).toMatch(re);
    });
});

// Onda 1 (05/12/2026): os 15 cortes secos de maior impacto do mapa (docs/planos/nada-teleporta.md). Cada um tinha uma
// linha em scripts/teleporte-conhecidos.json; aqui fica a peça que tira o corte, e o teste quebra se ela sair.
describe('onda 1: os 15 que todo jogador vê', () => {
    it.each([
        // 1. VERSUS: sai como cortina (as metades vão pros lados)
        ['src/ui/components/VersusIntro.tsx', /className=\{`vs-overlay vsp[^\n]*\n[\s\S]*?data-exit\n/],
        ['src/ui/components/versus.css', /\.vsp\.is-leaving \.vsp-side \{\s*animation: vsp-side-out/],
        // 2. narração: a linha entra descendo; a de gol com pop
        ['src/ui/styles.css', /\.feed-line \{[^}]*animation: feed-in/],
        ['src/ui/styles.css', /\.feed-line\.goal \{[^}]*animation: feed-goal/],
        // 3. apito → Resultado: o momento final sai com fade, a barra da copa desce, o desmaio entra com fade
        ['src/ui/kit/MomentStage.tsx', /className=\{`k-moment \$\{className\}`\}[\s\S]*?data-exit\n/],
        ['src/ui/kit/kit.css', /\.k-cupbar \{[^}]*animation: cupbar-in/],
        ['src/ui/styles.css', /\.rh-faint \{\s*animation: row-in/],
        // 4. pular pro fim: sai encolhendo
        ['src/ui/screens/Match.tsx', /className="bc-skip"[\s\S]{0,240}data-exit="shrink"/],
        // 5. o anel do golpe máximo nasce do botão
        ['src/ui/components/sideline.css', /\.sl-ring \{\s*animation: sl-ring-in/],
        ['src/ui/components/sideline.css', /\.sl-ring-target \{\s*animation: sl-target-in/],
        // 6. pedido de tempo: o texto troca com k-swap e o botão sai encolhendo
        ['src/ui/components/Sideline.tsx', /<small key=\{children\} className="k-swap">/],
        [
            'src/ui/components/Sideline.tsx',
            /className="sl-btn"[\s\S]{0,160}data-exit="shrink"[\s\S]{0,80}title=\{a\.timeoutHint\}/,
        ],
        // 7. evolução: falas com k-swap, a saída com fade de 300 ms
        [
            'src/ui/components/EvolutionOverlay.tsx',
            /<span key=\{phase === 'done' \? 'said' : 'saying'\} className="k-swap">/,
        ],
        [
            'src/ui/components/EvolutionOverlay.tsx',
            /<small key=\{phase === 'done' \? 'done' : 'run'\} className="k-swap">/,
        ],
        ['src/ui/styles.css', /\.evo-overlay\.is-leaving\.is-leaving \{\s*animation: leave-fade 300ms/],
        // 8. o Escalar golpes da escalação sai encolhendo
        ['src/ui/components/FutCard.tsx', /className="fut-full fut-pick"[^\n]*data-exit="shrink"/],
        // 9. o pacote: pular no meio do rasgo estoura e apaga; a prévia da carta entra com fade
        ['src/ui/components/CardPack.tsx', /className="cpack-btn"[\s\S]{0,200}data-exit\n/],
        ['src/ui/styles.css', /\.cpack-btn\.is-leaving \.cpack \{\s*animation: cpack-pop-out/],
        ['src/ui/styles.css', /\.is-played > \.cpack-btn\.is-leaving \{\s*visibility: hidden/],
        ['src/ui/styles.css', /\.fut-peek \{[^}]*animation: row-in/],
        // 10. recompensa: o lugar das ações do 2º passo fica guardado; elas entram com fade
        ['src/ui/screens/Reward.tsx', /className=\{`row reward-pass-actions\$\{passing \? ' is-on' : ''\}`\}/],
        ['src/ui/motion.css', /\.reward-pass-actions:not\(\.is-on\) \{\s*visibility: hidden/],
        // 11. emote silenciado encolhe pro rosto antes de sair
        [
            'src/ui/duel/Emotes.tsx',
            /setShown\(\(s\) => s && \{ \.\.\.s, leaving: true \}\);\s*window\.setTimeout\(showNote, LEAVE_MS\)/,
        ],
        ['src/ui/duel/Emotes.tsx', /setTheirs\(\(s\) => s && \{ \.\.\.s, leaving: true \}\)/],
        // e a saída é uma animação nova (com o mesmo nome da entrada o navegador a dava por acabada)
        ['src/ui/duel/emotes.css', /\.emote-pop\.leaving \{\s*animation: emote-leave /],
        // 12. aviso de cansaço: entra e troca de nome com k-swap
        ['src/ui/components/MatchHud.tsx', /<span key=\{tired\.name\} className="bc-warn k-swap">/],
        // 13. contadores do Time Ultimate contam
        ['src/ui/ultimate/Ultimate.tsx', /<i className="ut-dot ut-count" aria-hidden data-exit="shrink">\s*<CountUp/],
        ['src/ui/ultimate/Home.tsx', /<i className="ut-count" data-exit="shrink">\s*<CountUp/],
        ['src/ui/ultimate/Chemistry.tsx', /<b className="ut-chem-avg">\s*<CountUp/],
        ['src/ui/components/FormationBoard.tsx', /<span className=\{`slot-rating \$\{r\.fit\}`\}>\s*<CountText/],
        ['src/ui/ultimate/ClubStrip.tsx', /<span className=\{`slot-rating \$\{r\.fit\}`\}>\s*<CountText/],
        // 14. guardar o pacote: as cartas voam até a aba Clube
        [
            'src/ui/ultimate/Ultimate.tsx',
            /flyInto\(\s*\[\.\.\.document\.querySelectorAll\('\.ut-pack-moment \.fut-card2'\)\],\s*document\.querySelector\('#ut-tab-club/,
        ],
        ['src/ui/ultimate/Ultimate.tsx', /className="btn confirm big ut-open-all"[\s\S]{0,240}data-exit="shrink"/],
        // 15. walkout: a carta acende nos primeiros 160 ms (nunca nasce acesa) e a cena se declara no relógio
        ['src/ui/kit/WalkoutStage.tsx', /rotateY[^\n]*\n\s*cardOp = ramp\(t, plan\.card, plan\.card \+ 160\);/],
        ['src/ui/kit/WalkoutStage.tsx', /data-motion="relogio"/],
    ])('%s (%s)', (file, re) => {
        expect(read(file)).toMatch(re);
    });

    it('a cópia que sai encolhendo (data-exit="shrink") sai do fluxo e os vizinhos deslizam', () => {
        const src = read('src/ui/exit-motion.ts');
        expect(src).toMatch(/if \(ghost\.dataset\.exit === 'shrink'\) lift\(ghost\);/);
        expect(read('src/ui/motion.css')).toMatch(
            /\.is-leaving\.is-leaving\[data-exit="shrink"\] \{\s*animation-name: leave-shrink/,
        );
    });
});

describe('Reduzir movimento vira fade curto, nunca corte (ADR 0011, regra 4)', () => {
    it('o CSS não zera mais as animações: 120 ms, sem atraso, uma volta', () => {
        const css = read('src/ui/motion.css');
        const rule = css.match(/\[data-reduce-motion="true"\] \*:not\(\.vs-progress\),[^{]*\{([^}]*)\}/)?.[1] ?? '';
        expect(rule).toMatch(/animation-duration: 120ms !important/);
        expect(rule).toMatch(/transition-duration: 120ms !important/);
        expect(rule).not.toMatch(/0\.01ms/);
    });

    it('a saída (exit-motion) e a troca de tela (View Transition) não desligam com ele', () => {
        expect(read('src/ui/exit-motion.ts')).not.toMatch(
            /if \(reduceMotionOn\(\)\) return;\n\s*for \(const m of list\)/,
        );
        expect(read('src/ui/view-transition.ts')).not.toMatch(/!reduceMotionOn\(\) &&/);
        expect(read('src/main.tsx')).toMatch(/startReduceMotionFade\(\);/);
    });

    it('fadeOnly: só a opacidade anda; o resto fica parado no lugar do fim (ou sai, na cópia que está saindo)', async () => {
        const { fadeOnly } = await import('./reduce-motion-fade');
        // entrada (row-in): sem quadro de fim, o deslocamento sai e fica o fade
        expect(fadeOnly([{ offset: 0, opacity: 0, translate: '0 6px', easing: 'ease' }])).toEqual([
            { offset: 0, opacity: 0, easing: 'ease' },
        ]);
        // painel que desliza e fica: já começa no lugar do fim, sem andar
        expect(
            fadeOnly([
                { offset: 0, translate: '100% 0' },
                { offset: 1, translate: '0 0' },
            ]),
        ).toEqual([
            { offset: 0, translate: '0 0' },
            { offset: 1, translate: '0 0' },
        ]);
        // a cópia saindo (a metade do VERSUS indo pro lado): não anda, só apaga com quem a contém
        expect(fadeOnly([{ offset: 1, translate: '-100% 0' }], false)).toEqual([{ offset: 1 }]);
        expect(fadeOnly([{ offset: 1, opacity: 0, scale: 0.85 }], false)).toEqual([{ offset: 1, opacity: 0 }]);
    });
});

// 2ª rodada: onde o JS pulava a animação inteira com Reduzir movimento, o elemento fica no lugar novo e aparece com o
// fade curto (rmFade), nunca pula seco
describe('Reduzir movimento no JS: fade curto no lugar do pulo', () => {
    it('rmFade anima só a opacidade, em 120 ms', async () => {
        const { rmFade, RM_MS } = await import('./reduce-motion-fade');
        const calls: unknown[][] = [];
        const el = { animate: (...a: unknown[]) => calls.push(a) } as unknown as Element;
        rmFade(el, null, undefined);
        expect(calls).toEqual([[[{ opacity: 0 }, { opacity: 1 }], { duration: RM_MS, easing: 'ease-out' }]]);
    });

    it.each([
        ['src/ui/swap-motion.ts', /if \(reduceMotionOn\(\)\) \{\s*rmFade\(el\);/],
        ['src/ui/ultimate/ClubStrip.tsx', /if \(reduceMotionOn\(\)\) rmFade\(el\);/],
        ['src/ui/ultimate/ClubStrip.tsx', /if \(reduceMotionOn\(\)\) return rmFade\(el\);/],
        [
            'src/ui/screens/ModeMenu.tsx',
            /if \(reduceMotionOn\(\)\) rmFade\(\.\.\.stack\.querySelectorAll\('\.mm-slice'\)\);/,
        ],
        ['src/ui/ambientes/Rota.tsx', /if \(from !== target\) rmFade\(worldRef\.current\);/],
        ['src/ui/components/CardPack.tsx', /rmFade\(\.\.\.cards\);/],
        ['src/ui/exit-motion.ts', /if \(reduceMotionOn\(\)\) \{\s*rmFade\(s\);/],
    ])('%s usa o fade (%s)', (file, re) => {
        expect(read(file)).toMatch(re);
    });
});
