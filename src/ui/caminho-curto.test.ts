import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Caminho mais curto até jogar (frente 3 do plano de experiência, QA de 10/12/2026): o que é só ligação de tela, o
 * teste lê o código e cobra a regra (sem o conserto, falha).
 */
const src = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');

describe('caminho mais curto', () => {
    it('o menu de modos já baixa o Time Ultimate (a tela não fica vazia depois do toque)', () => {
        expect(src('../App.tsx')).toMatch(/setMenu\('on'\);[\s\S]{0,300}if \(ultimateLab\) void loadUltimate\(\)/);
    });
});
