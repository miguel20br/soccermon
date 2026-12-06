import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Os 4 detalhes do QA final da 0.10.1 (03/12/2026). Como nos outros consertos de tela, o teste lê o código e cobra a
 * regra do conserto (sem ele, falha). Prints em `v0101/qa-final/consertos`.
 */
const src = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');

describe('QA final da 0.10.1', () => {
    it('Patrocínio na recompensa a 320–375: letra menor só ali e palavra comprida quebra (não corta na direita)', () => {
        const css = src('./styles.css');
        const at = css.indexOf('@media (max-width: 389px) {\n    .reward-pick3 .reward-sp .sp-plate b');
        expect(at).toBeGreaterThan(0);
        const block = css.slice(at, css.indexOf('\n}\n', at));
        expect(block).toMatch(/\.sp-plate b \{\s*--gs: 12px;\s*font-size: var\(--gfs, 12px\);/);
        expect(block).toMatch(/\.sp-name \{\s*font-size: 12px;[^}]*hyphens: auto;/);
        expect(block).toMatch(/:is\(\.sp-plate b, \.sp-name, \.sp-desc\) \{[^}]*overflow-wrap: anywhere;/);
    });

    it('recompensa 2 + 1 no celular alto: o Escolher da 3ª carta não vai pra trás da dica (botão de 44 px)', () => {
        // com 460 o Patrocínio na 3ª vaga ficava com o Escolher atrás da dica a 390, 412 e 430 (a main, com o botão de
        // 29 px, não); 500 = +15 de botão por linha e a carta do Patrocínio, mais alta que a proporção da carta
        const css = src('./styles.css');
        const at = css.indexOf(
            '@media (max-width: 700px) and (orientation: portrait) and (min-height: 790px) {\n    .reward-pick3 {',
        );
        expect(at).toBeGreaterThan(0);
        const block = css.slice(at, css.indexOf('\n}\n', at));
        expect(block).toContain('calc((100 * var(--vh) - 500px) / 2.82)');
        expect(src('./kit/kit.css')).toMatch(/\.btn:is\(\.fut-action, \.shop-buy\) \{\s*min-height: 44px;/);
        // e o palco não encolhe por baixo das cartas: o Patrocínio de texto comprido rola em vez de cobrir a dica
        expect(css).toMatch(
            /@media \(max-width: 700px\) and \(orientation: portrait\) \{\s*\.reward-stage > \.k-stage-body \{\s*overflow: hidden auto;\s*\}\s*\.reward-stage \.cpack-stage \{\s*flex-shrink: 0;/,
        );
    });

    it('Capitão do Clube (UT): a lista mostra a nota na vaga, a mesma conta da quadra (ratingAt), não a da carta', () => {
        const squad = src('./ultimate/Squad.tsx');
        const pick = squad.slice(squad.indexOf('ut-cap-pick'), squad.indexOf('</SheetRow>'));
        expect(squad).toMatch(/const r = ratingAt\(c, role\);/);
        expect(pick).toContain('<b className="cb-num">{r.display}</b>');
        expect(pick).toMatch(/\{r\.fit === 'off' && ` · \$\{t\('ultimate\.club\.off'\)\}`\}/);
        expect(pick).not.toContain('viewInstance(c).overall');
        // a quadra usa a mesma função
        expect(src('./components/FormationBoard.tsx')).toContain('ratingAt(shown, role)');
    });

    it('Duelo no celular alto: a gaveta dos emotes fica no vão embaixo das abas, pros dois lados', () => {
        const dm = src('./duel/DuelMatch.tsx');
        expect(dm).toContain("export const EMOTES_DOCKED = '(max-width: 700px) and (min-height: 780px)';");
        expect(dm).toMatch(/const docked = useMedia\(EMOTES_DOCKED\) && !wide;/);
        expect(dm).toMatch(
            /\{docked && \(\s*<div className="bc-emotes docked">\s*<EmoteBar captain=\{captains\[side\]\} \/>/,
        );
        // nada de "role" na regra: anfitrião e convidado veem a mesma tela
        expect(dm).not.toMatch(/docked[^\n]*role/);
        expect(src('./components/broadcast.css')).toMatch(/\.bc-emotes\.docked \{\s*position: static;/);
    });

    it('teleporte: não toca no que está atrás de um momento aberto (o Playwright rolava a prateleira do Mercado)', () => {
        const tp = src('../../scripts/teleporte.mjs');
        expect(tp).toMatch(/e\.closest\('\[inert\]'\)/);
        expect(tp).toMatch(/querySelectorAll\('\[aria-modal="true"\]'\)\]\.some\(\(m\) => !m\.contains\(e\)\)/);
        expect(tp).toMatch(/if \(await el\.evaluate\(behind\)\.catch\(\(\) => true\)\) continue;/);
        expect(tp).toMatch(/'\.shop-sponsor-rail \.shop-buy',\s*'\.shop-rack \.shop-buy',/);
    });
});

describe('consertos do QA de 05/12 (o coordenador decidiu)', () => {
    it('844x390: o JOGAR do 1º acesso cabe embaixo da quadra sem rolar e o fixo embaixo não desconta a barra da esquerda', () => {
        const css = src('./ultimate/ultimate.css');
        // com 100dvh - 190 o JOGAR (79 px) saía 13 px pra fora da tela em 844x390
        expect(css).toMatch(/\.ut-first \.ut-court\.amb-bd \{\s*min-height: calc\(100dvh - 226px\);/);
        const at = css.indexOf('@media (orientation: landscape) and (max-height: 520px) {\n    .ut-hub {');
        expect(at).toBeGreaterThan(0);
        expect(css.slice(at, css.indexOf('}', at))).toContain('--ut-nav-h: 0px;');
    });

    it('o bloco Loja do Início segura o número até o prêmio chegar, como a aba', () => {
        const home = src('./ultimate/Home.tsx');
        expect(home).toContain('const held = useReveal((q) => heldPacks(q.queue));');
        expect(home).toContain('const packs = Math.max(0, stackCount(u, now) - held);');
        // o hook antes do `return` da tela pós-jogo (regra dos hooks; desde a 0.11.0 a contagem vem antes do prêmio)
        expect(home.indexOf('if (last) {')).toBeGreaterThan(-1);
        expect(home.indexOf('const held = useReveal')).toBeLessThan(home.indexOf('if (last) {'));
    });

    it('Reduzir movimento: o pacote não espera ficar à vista, então o botão invisível de pular não cobre o Escolher', () => {
        const pack = src('./components/CardPack.tsx');
        expect(pack).toContain('if (!inView && !reduce) return;');
        expect(pack).not.toMatch(/\n\s*if \(!inView\) return;\n\s*const stage = stageRef\.current;/);
    });
});
