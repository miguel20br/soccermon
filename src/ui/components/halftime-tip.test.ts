import { describe, expect, it, vi } from 'vitest';

vi.mock('idb-keyval', () => ({ get: async () => undefined, set: async () => {}, del: async () => {} }));
vi.mock('../../game/audio', () => ({ playSfx: () => {} }));

import { liga as ligaEn } from '../../i18n/en/liga';
import { liga } from '../../i18n/pt/liga';
import { match } from '../../i18n/pt/match';
import { htHintKey, htNameAt, htTip, share } from './HalftimePanel';

/**
 * Revisão de textos, bloco 3 (25/10): o cansado já aparece no quadro e no "trocar?", a dica não repete. E o "Ainda tem
 * o 2º tempo inteiro" vale pra quem não está na frente, perdendo inclusive.
 */
describe('dica do intervalo', () => {
    it('chute do rival pesa primeiro, depois posse sem chute, depois o placar', () => {
        expect(htTip(1, 4, 50, false)).toBe('tipShots');
        expect(htTip(2, 3, 65, true)).toBe('tipPossession');
        expect(htTip(3, 2, 50, true)).toBe('tipAhead');
        expect(htTip(3, 2, 50, false)).toBe('tipEven');
    });

    it('a dica do cansado saiu do dicionário', () => {
        expect('tipTired' in match.ht).toBe(false);
    });
});

/** Placar de TV do intervalo: a barra de dois lados é a parte do seu time (0 x 0 fica no meio, sem dividir por zero). */
describe('barra do intervalo', () => {
    it('divide pelo total e para no meio sem chute nenhum', () => {
        expect(share(10, 4)).toBeCloseTo(10 / 14);
        expect(share(0, 3)).toBe(0);
        expect(share(0, 0)).toBe(0.5);
    });
});

/** A-02 da revisão geral: o intervalo dizia "Haunter" com o Gengar já em quadra (o nome vinha só da troca). */
describe('nome no intervalo', () => {
    const roster = [{ name: 'Haunter' }, { name: 'Onix' }] as never;
    const ev = (e: Record<string, unknown>) => e as never;
    it('quem evoluiu no 1º tempo aparece com o nome novo; a troca depois da evolução vale', () => {
        const events = [
            ev({ type: 'evolve', tick: 100, by: 0, team: 0, uid: 'h', from: 93, into: 94, role: 'ALA' }),
            ev({ type: 'halftime', tick: 200 }),
            ev({ type: 'kickoff', tick: 260 }),
        ];
        expect(htNameAt({ roster, events }, 0)).toBe('Gengar');
        expect(htNameAt({ roster, events }, 1)).toBe('Onix');
        const sub = ev({ type: 'sub', tick: 230, outIdx: 0, in: 'Gloom', out: 'Gengar' });
        expect(htNameAt({ roster, events: [...events.slice(0, 2), sub, events[2]] }, 0)).toBe('Gloom');
        // evolução do 2º tempo ainda não vale no intervalo
        const late = [events[1], events[2], ev({ type: 'evolve', tick: 300, by: 0, from: 93, into: 94 })];
        expect(htNameAt({ roster, events: late }, 0)).toBe('Haunter');
    });
});

/** QA da 0.11.0: na Liga a ordem do intervalo só vale no próximo trecho; o "Tática também muda agora" enganava. */
describe('linha de baixo do intervalo', () => {
    it('na Liga fala do próximo trecho, fora dela a tática muda agora', () => {
        expect(htHintKey(false)).toBe('match.ht.tacticHint');
        expect(htHintKey(true)).toBe('liga.htHint');
        expect(liga.htHint).toMatch(/próximo trecho/);
        expect(ligaEn.htHint).toMatch(/next stretch/);
    });
});
