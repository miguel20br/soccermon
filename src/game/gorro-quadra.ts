import type Phaser from 'phaser';
import { gorroAt } from '../ui/ambientes/Gorro';
import { type GorroTipo, gorroRects } from '../ui/ambientes/gorro-pixel';

/**
 * Gorro de Natal na partida, só na carta Evento de Natal (`isNatalCard`): o mesmo gorro em pixel dos menus
 * (`gorro-pixel.ts`), na âncora da espécie (`gorro-ancoras.json`) e seguindo a cabeça quadro a quadro
 * (`gorro-quadros.json`: Idle, Pose e Walk). As folhas do campo têm os mesmos quadros das do menu.
 * ponytail: nas animações sem a cabeça seguida (chute, passe, dor, comemoração) o gorro some; seguir elas pede ler os
 * atlas do campo no `scripts/build-gorro-quadros.ts` (fase 2).
 */
function texture(scene: Phaser.Scene, tipo: GorroTipo, flip: boolean) {
    const key = `gorro-${tipo}${flip ? '-f' : ''}`;
    if (scene.textures.exists(key)) return key;
    const { w, h, rects } = gorroRects(tipo, flip);
    const tex = scene.textures.createCanvas(key, w, h);
    const ctx = tex?.getContext();
    if (!tex || !ctx) return key;
    for (const r of rects) {
        ctx.fillStyle = r.c;
        ctx.fillRect(r.x, r.y, r.w, 1);
    }
    tex.refresh();
    return key;
}

/** O gorro (escondido até o primeiro `placeGorro`), canto de cima à esquerda na origem. */
export const makeGorro = (scene: Phaser.Scene) =>
    scene.add
        .image(0, 0, texture(scene, 'longo', false))
        .setOrigin(0, 0)
        .setVisible(false);

/**
 * Põe o gorro na cabeça do sprite, no quadro que ele mostra agora (nome do quadro `Anim/linha/i`), na escala, na
 * inclinação e na transparência dele, logo acima dele. Sem âncora ou sem a cabeça seguida nesse quadro, some.
 */
export function placeGorro(
    hat: Phaser.GameObjects.Image,
    sprite: Phaser.GameObjects.Sprite,
    speciesId: number,
    show = true,
) {
    const [anim, row, i] = String(sprite.frame.name).split('/');
    const p = show && sprite.visible ? gorroAt(speciesId, Number(row), anim, Number(i)) : null;
    if (!p) {
        hat.setVisible(false);
        return;
    }
    const key = texture(hat.scene, p.tipo, p.flip);
    if (hat.texture.key !== key) hat.setTexture(key);
    // do pé (origem do sprite) até o canto do gorro, em px do quadro; depois escala e giro do sprite
    const lx = (p.x - sprite.displayOriginX) * sprite.scaleX;
    const ly = (p.y - sprite.displayOriginY) * sprite.scaleY;
    const cos = Math.cos(sprite.rotation);
    const sin = Math.sin(sprite.rotation);
    hat.setPosition(sprite.x + lx * cos - ly * sin, sprite.y + lx * sin + ly * cos)
        .setRotation(sprite.rotation)
        .setScale(sprite.scaleX, sprite.scaleY)
        .setAlpha(sprite.alpha)
        .setDepth(sprite.depth + 0.01)
        .setVisible(true);
}
