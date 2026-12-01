import type Phaser from 'phaser';
import { describe, expect, it } from 'vitest';
import { gorroAt } from '../ui/ambientes/Gorro';
import { placeGorro } from './gorro-quadra';

/** Imagem e sprite de mentira: só o que o `placeGorro` lê e escreve. */
function fake(frame: string, o: Partial<Record<string, number | boolean>> = {}) {
    const hat = {
        scene: { textures: { exists: () => true } },
        texture: { key: '' },
        st: {} as Record<string, unknown>,
        setTexture(k: string) {
            this.texture.key = k;
            return this;
        },
        setPosition(x: number, y: number) {
            Object.assign(this.st, { x, y });
            return this;
        },
        setRotation(r: number) {
            this.st.rotation = r;
            return this;
        },
        setScale(sx: number, sy: number) {
            Object.assign(this.st, { sx, sy });
            return this;
        },
        setAlpha(a: number) {
            this.st.alpha = a;
            return this;
        },
        setDepth(d: number) {
            this.st.depth = d;
            return this;
        },
        setVisible(v: boolean) {
            this.st.visible = v;
            return this;
        },
    };
    const sprite = {
        frame: { name: frame },
        visible: true,
        x: 100,
        y: 200,
        displayOriginX: 16,
        displayOriginY: 30,
        scaleX: 2,
        scaleY: 2,
        rotation: 0,
        alpha: 1,
        depth: 200,
        ...o,
    };
    placeGorro(hat as unknown as Phaser.GameObjects.Image, sprite as unknown as Phaser.GameObjects.Sprite, 25);
    return hat;
}

describe('gorro de Natal na partida', () => {
    it('vai na cabeça do quadro do Walk, na escala do sprite e logo acima dele', () => {
        const p = gorroAt(25, 2, 'Walk', 1);
        expect(p).not.toBeNull();
        if (!p) return;
        const hat = fake('Walk/2/1');
        expect(hat.st).toMatchObject({
            visible: true,
            x: 100 + (p.x - 16) * 2,
            y: 200 + (p.y - 30) * 2,
            sx: 2,
            depth: 200.01,
        });
        expect(hat.texture.key).toBe(`gorro-${p.tipo}${p.flip ? '-f' : ''}`);
    });

    it('some no chute e com o sprite escondido', () => {
        expect(fake('Shoot/2/1').st.visible).toBe(false);
        expect(fake('Walk/2/1', { visible: false }).st.visible).toBe(false);
    });
});
