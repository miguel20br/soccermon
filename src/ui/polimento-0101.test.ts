import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Consertos da varredura de polimento da 0.10.1 (01/12/2026) que são só CSS ou JSX: o teste lê o código e cobra a
 * regra que o conserto põe (sem o conserto, falha). Os prints ficaram em `polimento-0101/consertos`.
 */
const src = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');

describe('polimento da 0.10.1', () => {
    it('celular: o botão de pegar carta (Escolher, Escalar, Contratar, Comprar, Tirar) tem 44 px de altura', () => {
        expect(src('./kit/kit.css')).toMatch(
            /@media \(max-width: 999px\) \{\s*\.btn:is\(\.fut-action, \.shop-buy\) \{\s*min-height: 44px;/,
        );
        // a recompensa deitada não encolhe o botão de volta
        expect(src('./styles.css')).not.toMatch(/\.reward-grid \.fut-action \{\s*min-height: 30px/);
    });

    it('Configurações: a página rola (sem lista presa no painel nem zoom de caber) e o Mais opções rola até o Som', () => {
        const css = src('./settings.css');
        expect(css).toMatch(/\.app:has\(> \.k-stage\.settings-screen\) \{\s*height: auto;\s*overflow: visible;/);
        expect(css).not.toMatch(/\.set-panel \{[^}]*overflow-y: auto/);
        expect(src('./screens/Settings.tsx')).toMatch(/getElementById\('set-more'\)[\s\S]{0,40}scrollIntoView/);
    });

    it('Time Ultimate, escolha 1 de 5: tocar na carta escolhe (não abre a ficha com um 2º "Escolher")', () => {
        expect(src('./ultimate/PickMoment.tsx')).toMatch(/<FutCard[\s\S]{0,400}onTap=\{\(\) => setSel\(i\)\}/);
        expect(src('./components/FutCard.tsx')).toMatch(/if \(onTap\) return onTap\(\);\s*open\(inst/);
    });

    it('Clube do UT: a ficha de um titular aberta pela quadra tem Trocar (a troca da vaga dele), não Escalar', () => {
        expect(src('./ultimate/Club.tsx')).toMatch(/swap\s*\?\s*\{ label: t\('ultimate\.why\.swap'\), primary: true/);
        const squad = src('./ultimate/Squad.tsx');
        expect(squad).toMatch(/card\.actions\(c, i >= 0 \? \(\) => setSlot\(i\) : undefined\)/);
        expect(squad).not.toMatch(/actions: card\.actions\(|modalActions=\{card\.actions\(/);
    });

    it('recompensa no 320: a MT não estica a carta (o Escolher dela ficava atrás da dica)', () => {
        expect(src('./styles.css')).toMatch(
            /@media \(max-width: 359px\) \{\s*\.reward-pick3 \.tm-card :is\(\.tm-meta, \.tactic-desc\) \{\s*display: none;/,
        );
    });

    it('Mercado no 320: o Comprar cabe na largura da carta (encostava no da vizinha)', () => {
        expect(src('./shop.css')).toMatch(
            /@media \(max-width: 359px\) \{[^@]*\.shop-rack \.shop-offer > \.btn\.shop-buy \{\s*min-width: 0;\s*padding-inline: 4px;/,
        );
    });

    it('draft deitado: o título fica numa linha pequena (sumia: 3 cartas sem dizer o que se escolhe)', () => {
        const css = src('./draft.css');
        expect(css).not.toMatch(/\.pick-stage \.draft-head \{\s*display: none;/);
        expect(css).not.toMatch(/\.formation-stage \.draft-head \{\s*display: none;/);
        expect(css).toMatch(/:is\(\.pick-stage, \.formation-stage\) \.draft-head h1 \{\s*font-size: 14px;/);
    });

    it('menu de modos no 320: sem o balão do Blue e sem os sprites por cima dos itens e do AO VIVO', () => {
        expect(src('./screens/mode-menu.css')).toMatch(
            /\.mm-say,\s*:is\(\.mm-s-atual, \.mm-s-ultimate\) \.mm-sc \.mm-pt \{\s*display: none;/,
        );
    });

    it('Laboratório: um nome só no celular, deitado e no PC', () => {
        expect(src('./ambientes/Lab.tsx')).not.toContain('labShort');
        expect(src('../i18n/pt/home.ts')).toContain("labTitle: 'Laboratório',");
    });

    it('fim da copa: "Voltar ao início", o mesmo nome da partida e do Duelo (era "Menu")', () => {
        const res = src('./screens/Result.tsx');
        expect(res).not.toContain("t('result.menu')");
        expect(res.match(/res-home" onClick=\{advance\}>\s*\{t\('common\.ui\.backHome'\)\}/g)).toHaveLength(2);
    });

    it('partida no celular: velocidades e Substituir com 44 px, e o Sair com área de toque de 44', () => {
        const bc = src('./components/broadcast.css');
        expect(bc).toMatch(/\.bc-thumb \.speed-seg button \{[^}]*min-height: 44px;/);
        expect(bc).toMatch(/\.app:has\(\.bc\) > \.topbar \.brand::after \{[^}]*inset: -7px -10px;/);
        expect(src('./styles.css')).toMatch(/\.ht-sub-row \.btn \{\s*min-height: 44px;/);
    });

    it('Mercado: o chip do Patrocínio não muda de largura de Comprar pra Comprado (pulava pro lado)', () => {
        expect(src('./shop.css')).toMatch(/\.k-sponsor > \.shop-buy \{[^}]*min-width: 96px;/);
    });

    it('escalação da copa no celular alto: a quadra mede pela altura, pro banco caber acima do Jogar', () => {
        expect(src('./vestiario.css')).toMatch(
            /\.vt:has\(\.vt-door\) \.formation-board \.court \{\s*width: min\(100%, calc\(\(100 \* var\(--svh\) - 430px\)/,
        );
    });

    it('Estádio: as placas Modos e Ranking de hoje têm área de toque de 44 px', () => {
        expect(src('./ambientes/ambientes.css')).toMatch(
            /\.es-rank::before,\s*\.es-tomodes::before \{[^}]*inset: -5px -2px;/,
        );
    });
});
