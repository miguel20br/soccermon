import { describe, expect, it } from 'vitest';
import { dockBalloon, needsScroll, placeBalloon } from './place';

describe('placeBalloon (dica com o dedo)', () => {
    const b = { width: 280, height: 60 };
    it('deixa o vão do dedo entre a linha e o alvo', () => {
        const p = placeBalloon({ left: 100, top: 100, width: 80, height: 40 }, b, 390, 844, 34);
        expect(p.side).toBe('below');
        expect(p.top).toBe(100 + 40 + 34);
    });
    it('alvo que ocupa a tela: a linha fica dentro dele, não no pé da tela (lá mora o botão de jogar)', () => {
        const p = placeBalloon({ left: 12, top: 60, width: 366, height: 700 }, b, 390, 844, 34);
        expect(p.side).toBe('inside');
        expect(p.top + b.height).toBeLessThanOrEqual(60 + 700);
        expect(p.top + b.height).toBeLessThan(844 - 76);
    });
});

describe('dockBalloon (dica encaixada na partida do celular)', () => {
    // 390x844: cabine 526-672, barra dos 4 botões 680-764, barra da velocidade 775-844
    const hudbar = { left: 12, top: 680, width: 366, height: 84 };
    const thumb = { left: 0, top: 775, width: 390, height: 69 };
    const cabine = { top: 526, bottom: 672 };
    it('alvo nos 4 botões: a linha cobre a barra da velocidade e cresce pra cima sem tampar a cabine', () => {
        const q = dockBalloon(thumb, hudbar, 79, 844);
        expect(q.side).toBe('below');
        expect(q.top + 79).toBeLessThanOrEqual(844);
        expect(q.top).toBeGreaterThan(cabine.bottom);
    });
    it('alvo na estrela: a linha cobre os 4 botões, do tamanho deles, e não sobe na cabine', () => {
        const star = { left: 224, top: 782, width: 102, height: 58 };
        const p = dockBalloon(hudbar, star, 70, 844);
        expect(p.side).toBe('above');
        expect(p.top).toBe(hudbar.top);
        expect(p.width).toBe(hudbar.width);
        expect(p.arrow).toBe(224 + 51 - 12);
    });
});

describe('needsScroll', () => {
    it('alvo que cabe na tela não rola (nem perto da borda)', () => {
        expect(needsScroll({ top: 20, bottom: 70 }, 720)).toBe(false);
        expect(needsScroll({ top: 640, bottom: 700 }, 720)).toBe(false);
    });
    it('alvo cortado rola', () => {
        expect(needsScroll({ top: -5, bottom: 40 }, 720)).toBe(true);
        expect(needsScroll({ top: 680, bottom: 760 }, 720)).toBe(true);
    });
});
