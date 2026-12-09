import { describe, expect, it } from 'vitest';
import { common } from '../i18n/pt/common';
import { boostLabel } from './boost-label';

describe('rótulo do momento de atributo', () => {
    const short = common.attrShort as Record<string, string>;
    it('estágio vira a sigla da carta, no máximo duas, e o sentido', () => {
        expect(boostLabel({ spe: 2 }, short)).toEqual({ label: 'VEL', up: true });
        expect(boostLabel({ atk: 2 }, short)).toEqual({ label: 'CHU FOR', up: true });
        expect(boostLabel({ atk: -1 }, short)).toEqual({ label: 'CHU FOR', up: false });
        expect(boostLabel({ atk: 1, def: 1 }, short)?.label.split(' ')).toHaveLength(2);
        expect(boostLabel({ atk: 1, spe: -1 }, short)?.up).toBe(true);
        expect(boostLabel({}, short)).toBeNull();
    });
});
