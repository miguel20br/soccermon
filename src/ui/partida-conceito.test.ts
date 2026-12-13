import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { conceitoOf } from './partida-conceito';

describe('conceito da partida no celular (?partida=a|b)', () => {
    it('sem o parâmetro nem nada guardado, a partida de sempre', () => {
        expect(conceitoOf('', null)).toBeNull();
        expect(conceitoOf('?partida=x', null)).toBeNull();
    });
    it('a URL escolhe, a aba lembra e o off desliga', () => {
        expect(conceitoOf('?partida=a', null)).toBe('a');
        expect(conceitoOf('?partida=b', 'a')).toBe('b');
        expect(conceitoOf('?demo=fim', 'b')).toBe('b');
        expect(conceitoOf('?partida=off', 'b')).toBeNull();
    });
    it('todo o CSS do conceito fica atrás da classe dele (sem o parâmetro nada muda)', () => {
        const css = readFileSync('src/ui/components/partida-conceito.css', 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
        const selectors = [...css.matchAll(/([^{}@]+)\{/g)]
            .map((m) => m[1].trim())
            .filter((s) => s && !/^(from|to|\d+%)$/.test(s) && !/^(media|keyframes)\b/.test(s));
        for (const s of selectors) {
            // só a seta escondida do "Golpe máximo" vale fora do conceito (display: none)
            if (s === '.mx-legend .mx-chev') continue;
            expect(s, s).toMatch(/\.bc-p[ab]\b|:is\(\.bc-pa, \.bc-pb\)/);
        }
    });
});
