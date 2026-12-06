import { describe, expect, it, vi } from 'vitest';

// a tela de prêmio (RewardReveal, de onde vem o PrizeArt) toca som
vi.mock('zzfx', () => ({ zzfx: () => undefined, ZZFX: {} }));

import { DESAFIO_FROM } from '../../store/desafio-natal';
import { dhms } from './DesafioNatal';

describe('timer do Evento de Natal', () => {
    it('conta dias, horas, minutos e segundos até 07/12 e para no zero', () => {
        const at = (s: number) => dhms(s * 1000);
        expect(at(6 * 86400 + 13 * 3600 + 10 * 60 + 5)).toBe('6d 13:10:05');
        expect(at(3 * 3600 + 7)).toBe('03:00:07');
        expect(at(59)).toBe('00:00:59');
        expect(at(-5)).toBe('00:00:00');
        // segunda 30/11 às 18h (quando a 0.10.0 sobe): faltam 6 dias e 6 horas
        expect(dhms(DESAFIO_FROM - Date.parse('2026-11-30T18:00:00-03:00'))).toBe('6d 06:00:00');
    });
});
