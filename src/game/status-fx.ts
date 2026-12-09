import Phaser from 'phaser';
import { drawStatusIcon, ICON_COLOR } from './hit-fx';

/**
 * O momento em que um Pokémon ganha status ou muda um atributo (ideia do playtester, opção "carimbo" aprovada pelo
 * Miguel em 09/12; conceito em ?lab=status). Status: o sprite pisca na cor e treme, o ícone grande pula na cabeça com
 * o nome e encolhe até o lugar do ícone pequeno. Atributo: três setas atravessam o sprite e o rótulo ("VEL") sobe com
 * a seta desenhada. Tudo segue o Pokémon (container preso ao sprite); nada mexe no motor.
 */
export interface StatusFxCtx {
    scene: Phaser.Scene;
    sprite: Phaser.GameObjects.Sprite;
    /** Do pé ao alto da cabeça, em px do mundo. */
    headDy: number;
    /** Escala dos textos e desenhos (a uiScale da partida). */
    s: number;
    depth: number;
    reduce: boolean;
    /** Onde a tremida mexe (na partida, o deslocamento somado à posição que vem do motor); sem, o próprio sprite. */
    jolt?: { x: number };
    /** Depois da piscada: devolve a cor de status/edição do sprite. */
    retint?: () => void;
}

const UP = 0x7dff8a;
const DOWN = 0xff7a7a;

/** Container preso ao pé do sprite até ser destruído; na beira da câmera encosta pra dentro (o nome não corta). */
function follow(c: StatusFxCtx, half: number) {
    const box = c.scene.add.container(c.sprite.x, c.sprite.y).setDepth(c.depth);
    const stick = () => {
        const v = c.scene.cameras.main.worldView;
        const x = v.width > 2 * half ? Phaser.Math.Clamp(c.sprite.x, v.x + half, v.right - half) : c.sprite.x;
        box.setPosition(x, c.sprite.y);
    };
    stick();
    c.scene.events.on('postupdate', stick);
    box.once('destroy', () => c.scene.events.off('postupdate', stick));
    return box;
}

function blink(c: StatusFxCtx, color: number, times: number, ms: number) {
    const { scene, sprite } = c;
    let n = 0;
    scene.time.addEvent({
        delay: ms,
        repeat: times * 2 - 1,
        callback: () => {
            if (n++ % 2 === 0) sprite.setTint(color).setTintMode(Phaser.TintModes.FILL);
            else {
                sprite.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
                c.retint?.();
            }
        },
    });
}

function shake(c: StatusFxCtx, px: number, ms: number) {
    if (c.reduce) return;
    const t = c.jolt ?? c.sprite;
    const x0 = t.x;
    c.scene.tweens.add({
        targets: t,
        x: { from: x0 - px, to: x0 + px },
        duration: 45,
        yoyo: true,
        repeat: Math.max(1, Math.round(ms / 90)),
        onComplete: () => {
            t.x = x0;
        },
    });
}

function word(c: StatusFxCtx, x: number, y: number, text: string, color: number, size: number) {
    return c.scene.add
        .text(x, y, text, {
            fontFamily: 'Galmuri11, monospace',
            fontSize: `${Math.round(size * c.s)}px`,
            fontStyle: 'bold',
            color: Phaser.Display.Color.IntegerToColor(color).rgba,
            stroke: '#000000',
            strokeThickness: 4,
            resolution: 2,
        })
        .setOrigin(0.5);
}

/** Seta desenhada (chevron) pra cima ou pra baixo, centrada em (0,0). */
function chevron(g: Phaser.GameObjects.Graphics, w: number, up: boolean, color: number) {
    const h = w * 0.55;
    const d = up ? -1 : 1;
    for (const [lw, col] of [
        [Math.max(2, w * 0.28), 0x000000],
        [Math.max(1.5, w * 0.16), color],
    ] as const) {
        g.lineStyle(lw, col, 1).beginPath();
        g.moveTo(-w / 2, (-d * h) / 2);
        g.lineTo(0, (d * h) / 2);
        g.lineTo(w / 2, (-d * h) / 2);
        g.strokePath();
    }
}

/** Status novo (código do snapshot: 1 paralisia, 2 sono, 3 veneno, 4 queimadura, 5 congelado, 6 confusão, 7 paixão). */
export function statusMoment(c: StatusFxCtx, code: number, label: string) {
    const color = ICON_COLOR[code];
    if (!color) return;
    const { scene, s, reduce } = c;
    blink(c, color, 2, 70);
    shake(c, 2 * s, 260);
    const box = follow(c, 44 * s);
    const head = -c.headDy - 6 * s;
    const r = 14 * s;
    const g = scene.add.graphics();
    drawStatusIcon(g, code, 0, 0, r, 1);
    g.setPosition(0, head - r).setScale(reduce ? 1.25 : 0.2);
    const t = word(c, 0, head + 12 * s, label, color, 13).setAlpha(0);
    box.add([g, t]);
    scene.tweens.add({ targets: g, scale: 1.25, duration: reduce ? 0 : 180, ease: 'Back.easeOut' });
    scene.tweens.add({ targets: t, alpha: 1, duration: 150, delay: 120 });
    // segura e encolhe até onde fica o ícone pequeno (à direita da cabeça, MatchScene.drawReactions)
    scene.tweens.add({
        targets: g,
        delay: 650,
        duration: 260,
        scale: 0.6,
        x: 17 * s,
        y: head + 3 * s,
        ease: 'Quad.easeIn',
    });
    scene.tweens.add({
        targets: t,
        alpha: 0,
        y: t.y - 6 * s,
        delay: 650,
        duration: 260,
        onComplete: () => box.destroy(),
    });
}

/** Atributos que sobem ou descem (golpe de reforço ou de enfraquecimento): `label` é a sigla da carta ("VEL"). */
export function statMoment(c: StatusFxCtx, label: string, up: boolean) {
    const { scene, s, reduce } = c;
    const color = up ? UP : DOWN;
    blink(c, color, 1, 90);
    const box = follow(c, 34 * s);
    const head = -c.headDy - 10 * s;
    const t = word(c, -6 * s, 0, label, color, 15);
    const arrow = scene.add.graphics();
    chevron(arrow, 13 * s, up, color);
    arrow.setPosition(t.width / 2 + 2 * s, 0);
    const tag = scene.add.container(0, head, [t, arrow]).setScale(reduce ? 1 : 0.5);
    box.add(tag);
    scene.tweens.add({ targets: tag, scale: 1, duration: reduce ? 0 : 200, ease: 'Back.easeOut' });
    scene.tweens.add({
        targets: tag,
        y: head + (up ? -10 : 6) * s,
        alpha: 0,
        delay: 750,
        duration: 300,
        onComplete: () => box.destroy(),
    });
    // três setas atravessando o sprite, uma atrás da outra
    for (let i = 0; i < 3; i++) {
        const g = scene.add.graphics();
        chevron(g, 22 * s, up, color);
        g.setPosition(0, up ? 0 : -c.headDy).setAlpha(0);
        box.addAt(g, 0);
        scene.tweens.add({
            targets: g,
            y: up ? -c.headDy - 8 * s : 4 * s,
            alpha: { from: 1, to: 0 },
            delay: i * 90,
            duration: reduce ? 150 : 420,
            ease: 'Quad.easeOut',
        });
    }
}
