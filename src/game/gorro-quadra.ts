import type Phaser from 'phaser';
import { type GorroTipo, gorroRects } from '../ui/ambientes/gorro-pixel';

/**
 * Gorro de Natal na partida, só na carta Evento de Natal (`isNatalCard`): o mesmo gorro em pixel dos menus
 * (`gorro-pixel.ts`), na âncora da espécie (`gorro-ancoras.json`, as 151) e seguindo a cabeça quadro a quadro em
 * TODAS as animações da quadra e da folha extra (andar, chute, passe, carga, dor, tropeço, comemorações, Sit do fim
 * de jogo): `public/assets/field/gorro.json`, de `scripts/build-gorro-quadros.ts`. A cena só carrega o arquivo com
 * carta de Natal em campo (`GORRO_JSON`, ~1 MB fora do bundle).
 */
export const GORRO_JSON = 'gorro-quadra';
// /assets fica 1 semana no cache (vercel.json): ao regerar o arquivo, suba o `v`
export const GORRO_URL = 'assets/field/gorro.json?v=1';
/** id → desenho e, por animação e linha (direção), [x0, y0, espelho0, x1, ...]: o canto do gorro em px do quadro. */
type Quadra = Record<string, { t: GorroTipo; a: Record<string, number[][]> }>;

/** Onde vai o gorro no quadro `i` da linha `row` da animação, em px do quadro; null sem dado. */
export function gorroQuadra(data: Quadra | undefined, speciesId: number, anim: string, row: number, i: number) {
    const sp = data?.[speciesId];
    const rows = sp?.a[anim];
    const r = rows?.[row] ?? rows?.[0];
    if (!sp || !r || r.length < 3) return null;
    const k = (i % (r.length / 3)) * 3;
    return { tipo: sp.t, flip: r[k + 2] === 1, x: r[k], y: r[k + 1] };
}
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
 * inclinação e na transparência dele, logo acima dele. Sem o arquivo carregado ou sem a espécie, some.
 */
export function placeGorro(
    hat: Phaser.GameObjects.Image,
    sprite: Phaser.GameObjects.Sprite,
    speciesId: number,
    show = true,
) {
    const [anim, row, i] = String(sprite.frame.name).split('/');
    const data = hat.scene.cache.json.get(GORRO_JSON) as Quadra | undefined;
    const p = show && sprite.visible ? gorroQuadra(data, speciesId, anim, Number(row), Number(i)) : null;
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
