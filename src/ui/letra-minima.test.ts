import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// Piso de letra (QA 0.11.0): nenhum texto da interface abaixo de 12 px. A carta (pokecard2.css) tem a escala decidida
// na galeria ?cards=1 e os labs são ferramentas internas: ficam de fora. O lint visual (npm run teleporte) confere o
// resultado na tela; este teste pega o número escrito no CSS antes de chegar lá.
const FORA = /pokecard2\.css$|retro-cards\.css$|-lab\.css$/;
// Linha com "exceção do piso" no comentário fica de fora: lugar em que 12 px piorava a tela (a vaga da escalação no
// 320x568, QA 0.11.1). Cada uma explica o porquê no CSS e entra na lista de conhecidos do teleporte.
const EXCECAO = /exceção do piso/;

function css(dir: string): string[] {
    return readdirSync(dir).flatMap((n) => {
        const p = join(dir, n);
        return statSync(p).isDirectory() ? css(p) : p.endsWith('.css') && !FORA.test(p) ? [p] : [];
    });
}

describe('letra mínima de 12 px no CSS', () => {
    it('font-size e font com px menor que 12', () => {
        const achados: string[] = [];
        for (const f of css('src')) {
            readFileSync(f, 'utf8')
                .split('\n')
                .forEach((l, i) => {
                    const fs = l.match(
                        /(?:font-size|--gs):\s*(?:var\([^,]+,\s*)?(?:max|min|clamp)?\(?\s*(\d+(?:\.\d+)?)px/,
                    );
                    const sh = l.match(/^\s*\d{3}\s+(\d+(?:\.\d+)?)px/);
                    const n = Number((fs ?? sh)?.[1]);
                    if ((fs || sh) && n < 12 && !EXCECAO.test(l)) achados.push(`${f}:${i + 1} ${l.trim()}`);
                });
        }
        expect(achados).toEqual([]);
    });

    it('a vaga da escalação no celular baixo (320x568) fica como na 0.11.0: sprite de 24 px, sem nome cortado', () => {
        const css = readFileSync('src/ui/vestiario.css', 'utf8');
        const bloco = css.slice(
            css.indexOf('@media (max-width: 400px) and (max-height: 720px) and (orientation: portrait)') + 1,
        );
        expect(bloco).toMatch(/^[^@]*\.vt \.formation-board \.slot img \{\s+height: 24px;/);
        expect(bloco).toMatch(/^[^@]*\.slot-name \{\s+font-size: 9px;/);
    });

    it('no 320 a coluna de "% vitórias" do Perfil é mais larga (a 12 px cortava em "% vitóri…")', () => {
        const css = readFileSync('src/ui/profile/armario.css', 'utf8');
        expect(css).toMatch(
            /@media \(max-width: 359px\) \{\s+\.pf-stats-open\.bc-tile \{\s+grid-template-columns: minmax\(0, 1fr\) minmax\(0, 1fr\) minmax\(0, 1\.3fr\)/,
        );
    });

    it('no 320 a etiqueta do cabeçalho tira o espaço entre letras (a 12 px cortava "LOSANGO (1-2…")', () => {
        const css = readFileSync('src/ui/broadcast-kit.css', 'utf8');
        expect(css).toMatch(
            /@media \(max-width: 359px\) \{\s+\.bc-screenhead > \.bc-tag \{\s+padding-inline: 6px;\s+letter-spacing: 0;/,
        );
    });

    it('vaga com selo de edição não mostra o "· fora" (a 12 px passava por baixo do selo e escondia a nota)', () => {
        const css = readFileSync('src/ui/styles.css', 'utf8');
        expect(css).toMatch(/\.slot:has\(\.slot-edition\) \.slot-off \{\s+display: none;/);
    });

    it('a aba Objetivos do Time Ultimate cabe no 390 (a 12 px cortava em "OBJETIV…")', () => {
        const css = readFileSync('src/ui/ultimate/ultimate.css', 'utf8');
        expect(css).toMatch(
            /@media \(max-width: 480px\) \{\s+\.ut-tab \{\s+padding: 0;\s+\}\s+\.ut-tab-lbl \{\s+letter-spacing: 0;/,
        );
    });

    it('o "C" do capitão na vaga fica no tamanho que cabe no círculo (a 12 px virava um "r" no celular)', () => {
        const css = readFileSync('src/ui/styles.css', 'utf8');
        expect(css).toMatch(
            /\.slot \.captain-badge \{\s+top: -8px;\s+right: -8px;\s+width: 16px;\s+height: 16px;\s+font-size: 10px;/,
        );
        expect(css).toMatch(/\.prancheta \.slot \.captain-badge \{[^}]*font-size: 9px;/);
    });
});
