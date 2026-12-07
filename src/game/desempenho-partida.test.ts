import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const read = (f: string) => readFileSync(`src/game/${f}`, 'utf8');

// onda 2 de desempenho da partida (0.11.1): o que o Phaser desenhava em todo quadro sem aparecer na tela
describe('partida sem desenho à toa', () => {
    it('faixa da torcida e placas entram na textura da quadra, não num Graphics por quadro', () => {
        const court = read('court.ts');
        expect(court).not.toMatch(/add\.graphics\(\)\.setDepth\(-999\)/);
        expect(court).toMatch(/decor\?\.\(g\);\s*g\.setScale\(res\)/);
    });

    it('o rótulo das setinhas vazio fica apagado', () => {
        expect(read('scenes/MatchScene.ts')).toMatch(/view\.badge\.setText\(arrows\)\.setAlpha\(arrows \? 1 : 0\)/);
    });

    it('o escurecimento do holofote nasce invisível e some quando apaga', () => {
        const cine = read('cinematics.ts');
        expect(cine).toMatch(/0x05060f, 0\)\s*\.setDepth\(7000\)\s*\.setVisible\(false\)/);
        expect(cine).toMatch(/fillAlpha: 0,[\s\S]{0,60}onComplete: \(\) => this\.dim\.setVisible\(false\)/);
    });
});
