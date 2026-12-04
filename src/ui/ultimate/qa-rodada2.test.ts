import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * QA da 0.10.0, rodada 2 (28/11/2026): consertos de tela que são só CSS ou JSX. O teste lê o código e cobra a regra
 * do conserto (sem ele, falha). Os prints de antes e depois ficaram em `qa-0010/rodada2`.
 */
const src = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');

describe('QA da 0.10.0, rodada 2', () => {
    it('Evoluções em 320: as duas cartas encolhem (a regra ganha do `.fut-wrap.sm` de 140px)', () => {
        // mesma especificidade perdia pro styles.css, que vem depois no bundle
        expect(src('./ultimate.css')).toMatch(/\n\.ut-evo-cards \.fut-wrap\.sm \{\s+--fut-w: min\(130px/);
    });

    it('pílula "NN · fora" no 390: usa o respiro da vaga e não vira "56 · f…"', () => {
        const css = src('../styles.css');
        const rule = (sel: string) => {
            const i = css.indexOf(`\n${sel} {`);
            expect(i, sel).toBeGreaterThan(-1);
            return css.slice(i, css.indexOf('}', i));
        };
        // a vaga tem 4px de respiro de cada lado (2px na prancheta da partida); 100% cortava o texto em 1 px
        expect(rule('.slot.sc .slot-rating')).toContain('max-width: calc(100% + 8px)');
        expect(rule('.prancheta .slot .slot-rating')).toContain('max-width: calc(100% + 4px)');
        // no 320 a vaga quase não tem respiro: continua no 100%
        expect(css).toMatch(
            /max-width: 359px\) and \(orientation: portrait\) \{\s+\.slot\.sc \.slot-rating \{\s+max-width: 100%;/,
        );
    });

    it('Desafio de Montagem cheio: diz que está cheio (antes "Nenhuma carta sua serve agora", que não era verdade)', () => {
        expect(src('./Challenges.tsx')).toMatch(/st\.have >= st\.need \? \([\s\S]{0,300}ultimate\.sbc\.full/);
    });

    it('escolher golpes: golpe sem poder mostra o tipo dele (Horn Drill é golpe físico, não "Status")', () => {
        const picker = src('../components/MovePicker.tsx');
        expect(picker).not.toContain('pickStatus');
        expect(picker).toMatch(
            /MOVES\[m\]\.power > 0 \? MOVES\[m\]\.power : d\.team\.modal\.kindName\[moveProfile\(m\)\.kind\]/,
        );
    });

    it('partida do UT retomada: a prancheta (Trocar) também avisa que as ordens estão travadas, como a Tática', () => {
        expect(src('../screens/Match.tsx')).toMatch(
            /\{locked && <span className="error-text">\{t\('ultimate\.match\.locked'\)\}/,
        );
    });

    it('prancheta da partida em 320: só a nota (laranja), sem o " · fora" que virava "56 · ···"', () => {
        expect(src('../components/FormationBoard.tsx')).toContain(
            '<span className="slot-off">{t(\'team.board.off\')}</span>',
        );
        expect(src('../styles.css')).toMatch(
            /max-width: 359px\) and \(orientation: portrait\) \{\s+\.prancheta \.slot \.slot-off \{\s+display: none;/,
        );
    });

    it('Loja, aba Ouro: o preço leva o ícone da Ficha (antes "91 4800", dois números colados)', () => {
        expect(src('./Shop.tsx')).toMatch(
            /<small className="ut-chip-price">\s+<HudIcon kind="coin" \/>\s+\{cardPrice\(id\)\}/,
        );
    });

    it('Copa de Natal: o treinador rival fala de Gelo, não a fala de sempre ("encare os dragões")', () => {
        expect(src('../screens/Match.tsx')).toContain(
            'natalCup={!solo && !!cupRun?.daily && isNatalCup(cupRun.daily)}',
        );
        expect(src('../components/VersusIntro.tsx')).toMatch(/natalCup && host\s+\? t\('match\.vs\.natal'\)/);
    });

    it('partida do Time Ultimate sem Pular pro fim (entrar e pular em série farmava Evolução; Miguel, 04/12)', () => {
        const match = src('../screens/Match.tsx');
        expect(match).toMatch(/\{!ultimate && \(\s+<button\s+type="button"\s+className="bc-skip"/);
        expect(src('../../i18n/pt/ultimate.ts')).not.toContain('assistir ou pular');
    });
});
