import { readFileSync } from 'node:fs';
import type Phaser from 'phaser';
import { describe, expect, it } from 'vitest';
import { GORRO_JSON, gorroQuadra, placeGorro } from './gorro-quadra';

const DATA = JSON.parse(readFileSync('public/assets/field/gorro.json', 'utf8'));

/** Imagem e sprite de mentira: só o que o `placeGorro` lê e escreve. */
function fake(frame: string, o: Partial<Record<string, number | boolean>> = {}) {
    const hat = {
        scene: {
            textures: { exists: () => true },
            cache: { json: { get: (k: string) => (k === GORRO_JSON ? DATA : undefined) } },
        },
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
    it('vai na cabeça do quadro, na escala do sprite e logo acima dele', () => {
        const p = gorroQuadra(DATA, 25, 'Walk', 2, 1);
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

    it('fica no chute, na dor e na comemoração; some só com o sprite escondido', () => {
        // o gorro sumia no chute e na comemoração (só Idle, Pose e Walk tinham a cabeça seguida)
        for (const f of ['Shoot/2/1', 'Attack/6/3', 'Hurt/0/0', 'Hop/2/4', 'Charge/4/2', 'Sit/0/1'])
            expect(fake(f).st.visible, f).toBe(true);
        expect(fake('Walk/2/1', { visible: false }).st.visible).toBe(false);
    });

    it('as 151 espécies têm a cabeça seguida em todo quadro de toda animação da quadra e da folha extra', () => {
        for (let id = 1; id <= 151; id++) {
            for (const dir of ['', 'extra/']) {
                const atlas = JSON.parse(readFileSync(`public/assets/field/${dir}${id}.json`, 'utf8')) as {
                    frames: Record<string, { frame: { w: number; h: number } }>;
                };
                for (const [name, { frame }] of Object.entries(atlas.frames)) {
                    const [anim, row, i] = name.split('/');
                    const p = gorroQuadra(DATA, id, anim, Number(row), Number(i));
                    expect(p, `${id} ${name}`).not.toBeNull();
                    if (!p) continue;
                    // o gorro encosta no quadro (sem âncora perdida no meio do campo)
                    expect(p.x + 16 > 0 && p.x < frame.w && p.y + 13 > 0 && p.y < frame.h, `${id} ${name}`).toBe(true);
                }
            }
        }
    });
});
