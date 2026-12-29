import { describe, expect, it } from 'vitest';
import { ABILITY_EFFECTS } from '../engine/abilities';
import { abilityDesc } from './index';

describe('texto da passiva na ficha', () => {
    it('passiva ativa diz o efeito no futsal, não o texto dos jogos', () => {
        expect(abilityDesc('runaway', 'en')).toBe('+6% Pace, +5% Dribbling.');
        expect(abilityDesc('runaway', 'pt')).toBe('+6% Velocidade, +5% Drible.');
        expect(abilityDesc('static', 'pt')).toBe('Quem desarma ele: 30% de chance de paralisia.');
        expect(abilityDesc('shielddust', 'pt')).toBe('Imune a paralisia, veneno e queimadura.');
    });

    it('toda passiva com efeito no motor ganha texto do futsal', () => {
        for (const id of Object.keys(ABILITY_EFFECTS))
            for (const lang of ['pt', 'en'] as const) expect(abilityDesc(id, lang), `${id} ${lang}`).toMatch(/\.$/);
    });

    it('passiva sem efeito continua com o texto dos jogos', () => {
        expect(abilityDesc('damp', 'pt')).not.toBe('');
        expect(abilityDesc('damp', 'pt')).not.toMatch(/Velocidade|Chute/);
    });
});
