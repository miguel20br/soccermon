import { describe, expect, it } from 'vitest';
import { ESPECIAL_EVENT, NATAL_EVENT, weeklyEventType } from '../engine/specials';
import { mergeProfileUnlocks } from '../store/missions';
import { DEFAULT_PROFILE } from '../store/profile';
import { activeNews, NEWS, NEXT_NEWS, type NewsCard, unseenNews, weekCard, withSeen } from './news';
import { ULTIMATE_OPENS_AT } from './ultimate/flag';

const at = (iso: string) => Date.parse(iso);
const card = (id: string, date: string, until: string): NewsCard => ({
    id,
    date,
    until,
    title: { pt: id, en: id },
    text: { pt: id, en: id },
    art: 'daily',
});

describe('lista das Notícias', () => {
    it('ids únicos, datas válidas e textos curtos nos dois idiomas', () => {
        const all = [...NEWS, ...NEXT_NEWS, weekCard()];
        expect(new Set(all.map((c) => c.id)).size).toBe(all.length);
        for (const c of all) {
            expect(c.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
            expect(c.until >= c.date).toBe(true);
            for (const l of ['pt', 'en'] as const) {
                expect(c.title[l].split(' ').length).toBeLessThanOrEqual(5);
                expect(c.text[l].length).toBeGreaterThan(0);
                expect(c.text[l].length).toBeLessThanOrEqual(90);
                // o botão diz aonde leva (Miguel, 09/11: nada de "Jogar" pra tudo)
                if (c.to) expect(c.cta?.[l].split(' ').length).toBeLessThanOrEqual(5);
            }
        }
    });

    it('o cartão do Time Ultimate conta até a mesma estreia do modo', () => {
        const ut = NEWS.find((c) => c.to === 'ultimate');
        expect(ut?.opensAt).toBe(ULTIMATE_OPENS_AT);
    });
});

describe('evento da semana', () => {
    it('o mesmo tipo do letreiro, de segunda a domingo, na frente do feed', () => {
        const qua = at('2026-11-25T15:00:00Z');
        const c = weekCard(qua);
        expect(c.type).toBe(weeklyEventType(new Date(qua)));
        expect([c.date, c.until]).toEqual(['2026-11-23', '2026-11-29']);
        expect(activeNews(qua)[0].id).toBe(c.id);
        // semana nova, evento novo: outro id (o pontinho acende de novo)
        expect(weekCard(at('2026-12-01T15:00:00Z')).id).not.toBe(c.id);
        expect(weekCard(at('2026-11-29T15:00:00Z')).id).toBe(c.id);
    });

    it('Evento de Natal (07/12 a 05/01): um cartão só pro evento inteiro, com a arte de Gelo', () => {
        const c = weekCard(at('2026-12-07T15:00:00Z'));
        expect(c.id).toBe(`evento-${NATAL_EVENT}`);
        expect(weekCard(at('2027-01-05T15:00:00Z')).id).toBe(c.id);
        expect([c.date, c.until, c.type]).toEqual(['2026-12-07', '2027-01-05', 'Ice']);
        expect(c.title.pt).toBe('Evento de Natal');
        expect(c.text.pt).toContain('05/01');
        expect(c.text.en).toContain('01/05');
        expect(weekCard(at('2026-12-06T15:00:00Z')).id).not.toBe(c.id);
    });

    it('Semana Fora da Lei (16 a 22/11/2026): o cartão fala da lista, não de um tipo', () => {
        const c = weekCard(at('2026-11-18T15:00:00Z'));
        expect(c.type).toBe(ESPECIAL_EVENT);
        expect(c.title.pt).toBe('Semana Fora da Lei');
        expect(c.title.en).toBe('Outlaw Week');
        expect(c.text.pt).toContain('fora da lei');
    });

    it('a semana especial tem id próprio (o pontinho acende pra quem viu o cartão do tipo no mesmo dia)', () => {
        const c = weekCard(at('2026-11-18T15:00:00Z'));
        expect(c.id).toBe('evento-especial-2026-11-16');
        expect(weekCard(at('2026-11-25T15:00:00Z')).id).toBe('evento-2026-11-23');
    });

    it('segunda e domingo saem do dia de Brasília, em qualquer fuso', () => {
        const tz = process.env.TZ;
        try {
            // Tóquio: segunda 23, 12h lá ainda é domingo 22 em Brasília
            process.env.TZ = 'Asia/Tokyo';
            const leste = weekCard(at('2026-11-23T02:00:00Z'));
            expect([leste.date, leste.until, leste.id]).toEqual([
                '2026-11-16',
                '2026-11-22',
                'evento-especial-2026-11-16',
            ]);
            // Los Angeles: domingo 22, 19h lá já é segunda 23 em Brasília
            process.env.TZ = 'America/Los_Angeles';
            const oeste = weekCard(at('2026-11-23T03:00:00Z'));
            expect([oeste.date, oeste.until, oeste.id]).toEqual(['2026-11-23', '2026-11-29', 'evento-2026-11-23']);
        } finally {
            process.env.TZ = tz;
        }
    });
});

describe('quando o cartão aparece (dia de Brasília)', () => {
    const list = [card('a', '2026-11-09', '2026-11-20')];
    it('do primeiro ao último dia, inclusive', () => {
        expect(activeNews(at('2026-11-09T02:59:00Z'), list)).toHaveLength(0); // 23h59 do dia 8 em Brasília
        expect(activeNews(at('2026-11-09T03:00:00Z'), list)).toHaveLength(1);
        expect(activeNews(at('2026-11-21T02:59:00Z'), list)).toHaveLength(1);
        expect(activeNews(at('2026-11-21T03:00:00Z'), list)).toHaveLength(0);
    });
});

describe('visto no save', () => {
    const now = at('2026-11-10T12:00:00Z');
    const list = [card('a', '2026-11-09', '2026-11-20'), card('b', '2026-11-09', '2026-11-20')];
    it('save antigo (sem o campo): todos os cartões no ar são novos', () => {
        expect(DEFAULT_PROFILE.newsSeen).toBeUndefined();
        expect(unseenNews(undefined, now, list).map((c) => c.id)).toEqual(['a', 'b']);
    });
    it('"Nova" só nos 7 primeiros dias: o cartão de 27/11 não é novidade em 07/12 (01/12)', () => {
        const old = [card('ut', '2026-11-27', '2026-12-31')];
        expect(unseenNews(undefined, at('2026-12-03T12:00:00Z'), old)).toHaveLength(1);
        expect(unseenNews(undefined, at('2026-12-07T12:00:00Z'), old)).toHaveLength(0);
        expect(activeNews(at('2026-12-07T12:00:00Z'), old)).toHaveLength(1);
    });
    it('visto some da conta; repetir não duplica', () => {
        const seen = withSeen(withSeen(undefined, ['a']), ['a']);
        expect(seen).toEqual(['a']);
        expect(unseenNews(seen, now, list).map((c) => c.id)).toEqual(['b']);
    });
    it('visto em qualquer aparelho conta (junção com a nuvem)', () => {
        const merged = mergeProfileUnlocks({ ...DEFAULT_PROFILE, newsSeen: ['a'] }, { newsSeen: ['b', 'a'] });
        expect(merged.newsSeen).toEqual(['a', 'b']);
        expect(mergeProfileUnlocks({ ...DEFAULT_PROFILE }, {}).newsSeen).toBeUndefined();
    });
});
