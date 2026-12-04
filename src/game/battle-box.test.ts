import { describe, expect, it } from 'vitest';
import { pt } from '../i18n/pt';
import { BOX_FONT, BOX_MIN_PX, boxFit } from './battle-box';

// CROP_TEXT_SCALE (cinematics.ts, que importa o Phaser): o pin da quadra grande encolhe o texto pra 72%
const CROP_TEXT_SCALE = 0.72;

import { GAME_W } from './court';

/** A-06 da revisão geral: no celular o "Mas errou!" saía com ~8 px na tela e sem dizer de quem. */
describe('caixa de batalha', () => {
    it('a letra tem pelo menos 12 px na tela em qualquer largura, e a caixa cabe na faixa à vista', () => {
        for (const shown of [320, 390, 650, 844, 1100]) {
            for (const crop of [null, GAME_W * 0.6]) {
                const k = crop ? CROP_TEXT_SCALE : 1;
                const avail = crop ?? GAME_W;
                const bs = Math.min(Math.max(1, (GAME_W / shown) * 0.72), 1.3);
                const fit = boxFit(shown / GAME_W, avail, bs, 560, k);
                // o pin aplica k por cima da escala
                const eff = fit.scale * k;
                expect((BOX_FONT * eff * shown) / GAME_W).toBeGreaterThanOrEqual(BOX_MIN_PX - 1e-9);
                expect(fit.width * eff).toBeLessThanOrEqual(avail);
            }
        }
        // no PC fica como era
        expect(boxFit(1100 / GAME_W, GAME_W, 1, 560)).toEqual({ scale: 1, width: 560 });
    });

    it('o golpe que errou diz de quem', () => {
        expect(pt.battle.missed).toContain('{x}');
    });
});
