import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { pt } from '../i18n/pt';

/**
 * Consertos de tela da revisão geral (04/12/2026) que são só CSS ou JSX, na 0.10.2: o teste lê o código e cobra a regra
 * que o conserto põe (sem o conserto, falha). Detalhe de cada achado em revisao-geral/achados.md; prints em qa-0102.
 */
const src = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');

describe('revisão geral: consertos de tela da 0.10.2', () => {
    it('A-12: caiu perto, "Revanche" é o botão gordo da barra e "Nova copa" vira o link do lado', () => {
        const res = src('./screens/Result.tsx');
        expect(res).toMatch(/const revenge = eliminated && rematchFirst\(run\)/);
        expect(res).toMatch(/className="btn primary big"\s*data-testid="rematch"/);
    });

    it('A-01 e A-08: a fita "Do rival" fica em cima da carta, fora da arte; 4 opções em grade 2x2 no celular em pé', () => {
        const css = src('./styles.css');
        expect(css).toMatch(/\.reward-pick3 \.fut-ribbon \{\s*top: auto;\s*bottom: 100%;/);
        expect(css).toMatch(/\.reward-pick3\.is-quad \{\s*--k-n: 2;/);
        expect(css).toContain('.reward-pick3:not(.is-quad) > :nth-child(3)');
        expect(src('./screens/Reward.tsx')).toMatch(/run\.rewards\.length === 4 \? ' is-quad' : ''/);
    });

    it('A-10: o "Pronto!" da MT tem caixa (o painel dentro de painel ficava sem fundo) e não repete título nem efeito', () => {
        expect(src('./kit/kit.css')).toMatch(
            /\.panel :is\(\.panel, \.bc-surface\):not\(\.modal, \.k-sheet, \.ht-panel, \.modal-backdrop > \*\)/,
        );
        const tm = src('./components/TmTeach.tsx');
        expect(tm).not.toContain("t('reward.tm.whoLearns'");
        expect(tm).not.toMatch(/\{' '\}\s*<span className="tm-move-desc">\{moveFutsal\(move\)\}/);
    });

    it('A-16: o visitante na Copa do Dia vê por que não entra no ranking e o botão de entrar', () => {
        const draft = src('./screens/Draft.tsx');
        expect(draft).toMatch(/function UnrankedNote\(\)/);
        expect(draft).toMatch(/t\('liga\.daily\.unrankedGuest'\)[\s\S]{0,200}signInWithGoogle\(\)/);
    });

    it('R-01: no celular em pé o Mercado empilha as prateleiras (Pacote, item e MT à vista, sem rolar de lado)', () => {
        expect(src('./shop.css')).toMatch(
            /@media \(max-width: 700px\) and \(orientation: portrait\) \{[\s\S]*?\.shop-rack \.shop-rail-track \{\s*flex-direction: column;/,
        );
    });

    it('QA 0.11.0: no celular em pé o cartão do item cresce com o texto (a 4ª linha da Pedra Eterna saía cortada)', () => {
        expect(src('./shop.css')).toMatch(
            /@media \(max-width: 700px\) and \(orientation: portrait\) \{[\s\S]*?\.shop-rack \.reward-pick3 \.item-card \{\s*aspect-ratio: auto;\s*min-height: calc\(var\(--fut-w\) \* 1\.41\);/,
        );
    });

    it('A-03: a dica do golpe máximo espera a bola rolar (não abre no intervalo)', () => {
        expect(src('./screens/Match.tsx')).toMatch(
            /!halftime &&\s*\(!jogoFirst[\s\S]{0,120}pause=\{maxBusy \|\| !!halftime\}/,
        );
    });

    it('A-04: os nomes das táticas concordam com "a tática"', () => {
        expect(pt.common.tactic.balanced).toBe('Equilibrada');
        expect(pt.common.tactic.offensive).toBe('Ofensiva');
        expect(JSON.stringify(pt.match)).not.toMatch(/tática Ofensivo|o Ofensivo|de Equilibrado/);
    });

    it('V-04: a neve fica atrás das cartas e dos botões; o festão continua por cima', () => {
        expect(src('./ambientes/natal.css')).toMatch(/\.natal-neve-fundo \{[^}]*position: fixed;[^}]*z-index: -1;/);
        expect(src('./ambientes/Neve.tsx')).toMatch(
            /<div className="natal-capa" aria-hidden>\s*<div className="natal-festao">\s*<Luzes \/>/,
        );
    });

    it('U-13: o clipe não desenha com a cena morta; o Google Tradutor não reescreve o jogo', () => {
        expect(src('./clip-recorder.ts')).toMatch(
            /private draw\(\) \{[\s\S]{0,300}if \(!this\.scene\.sys\?\.isActive\(\)\) return;/,
        );
        const html = readFileSync('index.html', 'utf8');
        expect(html).toContain('<div id="root" translate="no">');
        expect(html).toContain('<meta name="google" content="notranslate" />');
    });
});
