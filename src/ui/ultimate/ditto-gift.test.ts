import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { useGame } from '../../store/game-store';
import { NATAL_GIFT, natalGiftDays, newUltimate } from '../../store/ultimate/ultimate';
import { GAGS, gagWait, giftScroll, nextGag, nightAt } from './DittoGift';

/** O presente do Ditto no Início e nos Objetivos (0.10.1). */
const src = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
/** Hora de Brasília (UTC-3). */
const brt = (s: string) => Date.parse(`${s}-03:00`);

describe('presente do Ditto', () => {
    it('aparece desde o começo do evento de Natal com os dias que faltam pro 25; chega de 25/12 a 05/01; some depois', () => {
        const g = { gifts: [] as string[] };
        expect(natalGiftDays(g, brt('2026-12-06T23:59'))).toBeNull();
        expect(natalGiftDays(g, brt('2026-12-07T00:01'))).toBe(18);
        expect(natalGiftDays(g, brt('2026-12-21T12:00'))).toBe(4);
        expect(natalGiftDays(g, brt('2026-12-24T23:59'))).toBe(1);
        expect(natalGiftDays(g, brt('2026-12-25T00:00'))).toBe(0);
        expect(natalGiftDays(g, brt('2027-01-05T23:59'))).toBe(0);
        expect(natalGiftDays(g, brt('2027-01-06T00:00'))).toBeNull();
        expect(natalGiftDays({ gifts: [NATAL_GIFT] }, brt('2026-12-21T12:00'))).toBeNull();
        expect(natalGiftDays({ gifts: [NATAL_GIFT] }, brt('2026-12-25T12:00'))).toBeNull();
    });

    it('no Início é o 1º slide (no lugar do aviso de texto) e nos Objetivos vem menor', () => {
        const home = src('./Home.tsx');
        expect(home).toContain('node: <DittoGift days={gift} />');
        expect(home).toMatch(/gift !== null \? \[\.\.\.all\.filter\(\(x\) => x\.id === 'event'\)/);
        expect(src('./Goals.tsx')).toContain(
            "{period === 'event' && gift !== null && <DittoGift days={gift} small />}",
        );
        expect(home + src('./Goals.tsx')).not.toContain('ultimate.event.gift');
    });

    it('no dia 25 o toque abre e o prêmio vem uma vez só, pelo ultimateGift (não chega mais sozinho ao abrir o modo)', () => {
        const gift = src('./DittoGift.tsx');
        expect(gift).toContain('at(wait + GIVE_MS, () => give());');
        expect(gift).toContain('disabled={!!beat}');
        expect(gift).toMatch(/const tap = \(\) => \{\s+if \(beat\) return;/);
        expect(src('./Ultimate.tsx')).not.toContain('ultimateGift');
        useGame.setState({ ultimate: newUltimate('ditto', brt('2026-12-01T12:00')) });
        const picks = useGame.getState().ultimate.picks.length;
        expect(useGame.getState().ultimateGift(brt('2026-12-24T12:00'))).toBe(false);
        expect(useGame.getState().ultimateGift(brt('2026-12-25T12:00'))).toBe(true);
        expect(useGame.getState().ultimateGift(brt('2026-12-25T12:01'))).toBe(false);
        expect(useGame.getState().ultimate.picks.length).toBe(picks + 1);
        expect(natalGiftDays(useGame.getState().ultimate, brt('2026-12-25T12:02'))).toBeNull();
    });

    it('com Reduzir movimento (ou no dia 25) não sorteia gracinha; de noite cochila; perto do dia 25 treme e vem mais seguido', () => {
        for (const days of [1, 4, 18])
            for (const night of [false, true]) expect(nextGag({ days, night, reduce: true })).toBeNull();
        expect(nextGag({ days: 0, night: false, reduce: false })).toBeNull();
        expect(nextGag({ days: 9, night: true, reduce: false })).toBe('soninho');
        const roll = (days: number) =>
            new Set(Array.from({ length: 40 }, (_, i) => nextGag({ days, night: false, reduce: false }, () => i / 40)));
        expect(roll(9).has('tremedeira')).toBe(false);
        expect(roll(2).has('tremedeira')).toBe(true);
        expect([...roll(9)].every((g) => g && g in GAGS)).toBe(true);
        expect(nextGag({ days: 9, night: false, reduce: false, last: 'espiada' }, () => 0)).not.toBe('espiada');
        expect(gagWait(1, () => 1)).toBeLessThan(gagWait(18, () => 0));
        expect(nightAt(brt('2026-12-21T23:30'))).toBe(true);
        expect(nightAt(brt('2026-12-21T05:30'))).toBe(true);
        expect(nightAt(brt('2026-12-21T12:00'))).toBe(false);
        // sem Reduzir movimento conferido no componente, a regra não vale na tela
        expect(src('./DittoGift.tsx')).toContain('if (!seen || reduce) return;');
    });
});

describe('presente à vista antes de abrir (QA 05/12)', () => {
    it('em 390x844, na dobra atrás da barra de baixo (64 px), rola o que falta pra ele caber inteiro', () => {
        // o "Era o Ditto!" acontecia com metade do presente atrás da barra
        expect(giftScroll({ top: 690, bottom: 820 }, 844, 64)).toBe(52);
    });
    it('já inteiro à vista: não rola; acima do topo: sobe até ele', () => {
        expect(giftScroll({ top: 300, bottom: 430 }, 844, 64)).toBe(0);
        expect(giftScroll({ top: -40, bottom: 90 }, 844, 64)).toBe(-52);
    });
    it('o toque no dia rola até ele antes da animação começar', () => {
        const src = readFileSync('src/ui/ultimate/DittoGift.tsx', 'utf8');
        expect(src).toMatch(/giftScroll\(el\.getBoundingClientRect\(\)/);
        expect(src).toMatch(/at\(wait, \(\) => setBeat\('squash'\)\)/);
    });
});
