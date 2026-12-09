import Phaser from 'phaser';
import { drawStatusIcon, ICON_COLOR } from './hit-fx';

/**
 * O momento em que um Pokémon ganha status ou muda um atributo (ideia do playtester, 09/12): hoje só aparece o
 * iconezinho e a setinha, e passa batido. Duas opções em teste no `?lab=status`:
 * - carimbo: o sprite pisca na cor e treme, o ícone grande pula na cabeça e encolhe até o lugar do pequeno;
 *   atributo = três setas atravessando o sprite e o rótulo ("VEL") com a seta desenhada.
 * - aura: onda no chão na cor, o sprite pulsa na cor, faíscas; atributo = coluna de luz subindo ou descendo.
 * Nada mexe no motor: é só a cena reagindo ao evento.
 */
export type StatusFxStyle = 'carimbo' | 'aura';

export interface StatusFxCtx {
    scene: Phaser.Scene;
    sprite: Phaser.GameObjects.Sprite;
    /** Escala dos textos e desenhos (a uiScale da partida). */
    s: number;
    depth: number;
    reduce: boolean;
}

const UP = 0x7dff8a;
const DOWN = 0xff7a7a;

function blink(c: StatusFxCtx, color: number, times: number, ms: number) {
    const { scene, sprite } = c;
    let n = 0;
    const ev = scene.time.addEvent({
        delay: ms,
        repeat: times * 2 - 1,
        callback: () => {
            if (n++ % 2 === 0) sprite.setTint(color).setTintMode(Phaser.TintModes.FILL);
            else sprite.clearTint().setTintMode(Phaser.TintModes.MULTIPLY);
        },
    });
    return ev;
}

function shake(c: StatusFxCtx, px: number, ms: number) {
    if (c.reduce) return;
    const x0 = c.sprite.x;
    c.scene.tweens.add({
        targets: c.sprite,
        x: { from: x0 - px, to: x0 + px },
        duration: 45,
        yoyo: true,
        repeat: Math.max(1, Math.round(ms / 90)),
        onComplete: () => c.sprite.setX(x0),
    });
}

function word(c: StatusFxCtx, x: number, y: number, text: string, color: number, size = 11) {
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
        .setOrigin(0.5)
        .setDepth(c.depth + 2);
}

/** Seta desenhada (chevron) apontando pra cima ou pra baixo, centrada em (0,0). */
function chevron(g: Phaser.GameObjects.Graphics, w: number, up: boolean, color: number) {
    const h = w * 0.55;
    const d = up ? -1 : 1;
    g.lineStyle(Math.max(2, w * 0.28), 0x000000, 1).beginPath();
    g.moveTo(-w / 2, (-d * h) / 2)
        .lineTo(0, (d * h) / 2)
        .lineTo(w / 2, (-d * h) / 2)
        .strokePath();
    g.lineStyle(Math.max(1.5, w * 0.16), color, 1).beginPath();
    g.moveTo(-w / 2, (-d * h) / 2)
        .lineTo(0, (d * h) / 2)
        .lineTo(w / 2, (-d * h) / 2)
        .strokePath();
}

/** Status novo (código do snapshot: 1 paralisia, 2 sono, 3 veneno, 4 queimadura, 5 congelado, 6 confusão, 7 paixão). */
export function statusMoment(c: StatusFxCtx, code: number, label: string, style: StatusFxStyle) {
    const color = ICON_COLOR[code];
    if (!color) return;
    const { scene, sprite, s, depth, reduce } = c;
    const head = sprite.y - sprite.displayHeight - 6 * s;
    if (style === 'carimbo') {
        blink(c, color, 2, 70);
        shake(c, 2 * s, 260);
        const g = scene.add.graphics().setDepth(depth + 1);
        const r = 14 * s;
        drawStatusIcon(g, code, 0, 0, r, 1);
        g.setPosition(sprite.x, head - r).setScale(reduce ? 1 : 0.2);
        const t = word(c, sprite.x, head + 6 * s, label, color, 13).setAlpha(0);
        scene.tweens.add({ targets: g, scale: 1.25, duration: reduce ? 0 : 180, ease: 'Back.easeOut' });
        scene.tweens.add({ targets: t, alpha: 1, duration: 150, delay: 120 });
        // segura e encolhe até onde fica o ícone pequeno (em cima da cabeça, à direita)
        scene.tweens.add({
            targets: g,
            delay: 650,
            duration: 260,
            scale: 0.45,
            x: sprite.x + 12 * s,
            y: head + 4 * s,
            ease: 'Quad.easeIn',
            onComplete: () => g.destroy(),
        });
        scene.tweens.add({
            targets: t,
            alpha: 0,
            y: t.y - 6 * s,
            delay: 650,
            duration: 260,
            onComplete: () => t.destroy(),
        });
        return;
    }
    // aura: onda no chão, sprite pulsando na cor e faíscas
    for (let i = 0; i < 2; i++) {
        const ring = scene.add
            .ellipse(sprite.x, sprite.y, 10 * s, 4 * s)
            .setStrokeStyle(3 * s, color, 1)
            .setDepth(sprite.depth - 1);
        scene.tweens.add({
            targets: ring,
            scaleX: 5,
            scaleY: 5,
            alpha: 0,
            delay: i * 160,
            duration: reduce ? 200 : 520,
            ease: 'Quad.easeOut',
            onComplete: () => ring.destroy(),
        });
    }
    sprite.setTint(color);
    scene.time.delayedCall(700, () => sprite.clearTint());
    if (!reduce)
        for (let i = 0; i < 10; i++) {
            const a = (i / 10) * Math.PI * 2;
            const sq = scene.add
                .rectangle(sprite.x, sprite.y - sprite.displayHeight / 2, 3 * s, 3 * s, color)
                .setDepth(depth + 1);
            scene.tweens.add({
                targets: sq,
                x: sq.x + Math.cos(a) * 22 * s,
                y: sq.y + Math.sin(a) * 16 * s - 6 * s,
                alpha: 0,
                duration: 480,
                ease: 'Quad.easeOut',
                onComplete: () => sq.destroy(),
            });
        }
    const g = scene.add.graphics().setDepth(depth + 1);
    drawStatusIcon(g, code, 0, 0, 10 * s, 1);
    g.setPosition(sprite.x, head - 6 * s);
    const t = word(c, sprite.x, head - 22 * s, label, color, 13);
    scene.tweens.add({
        targets: [g, t],
        y: `-=${8 * s}`,
        alpha: 0,
        delay: 650,
        duration: 300,
        onComplete: () => {
            g.destroy();
            t.destroy();
        },
    });
}

/** Atributo que sobe ou desce (buff/debuff de golpe, passiva, item): `attr` é o rótulo curto ("VEL"). */
export function statMoment(c: StatusFxCtx, attr: string, up: boolean, style: StatusFxStyle) {
    const { scene, sprite, s, depth, reduce } = c;
    const color = up ? UP : DOWN;
    const top = sprite.y - sprite.displayHeight;
    const head = top - 6 * s;
    const label = scene.add.container(sprite.x, head - 4 * s).setDepth(depth + 2);
    const t = word(c, 0, 0, attr, color, 15);
    const arrow = scene.add.graphics();
    chevron(arrow, 13 * s, up, color);
    arrow.setPosition(t.width / 2 + 8 * s, 0);
    t.setX(-6 * s);
    label.add([t, arrow]).setScale(reduce ? 1 : 0.5);
    scene.tweens.add({ targets: label, scale: 1, duration: reduce ? 0 : 200, ease: 'Back.easeOut' });
    scene.tweens.add({
        targets: label,
        y: label.y + (up ? -10 : 6) * s,
        alpha: 0,
        delay: 750,
        duration: 300,
        onComplete: () => label.destroy(),
    });
    if (style === 'carimbo') {
        // três setas atravessando o sprite, uma atrás da outra
        blink(c, color, 1, 90);
        for (let i = 0; i < 3; i++) {
            const g = scene.add.graphics().setDepth(depth + 1);
            chevron(g, 22 * s, up, color);
            const y0 = up ? sprite.y : top;
            const y1 = up ? top - 8 * s : sprite.y + 4 * s;
            g.setPosition(sprite.x, y0).setAlpha(0);
            scene.tweens.add({
                targets: g,
                y: y1,
                alpha: { from: 1, to: 0 },
                delay: i * 90,
                duration: reduce ? 150 : 420,
                ease: 'Quad.easeOut',
                onComplete: () => g.destroy(),
            });
        }
        return;
    }
    // aura: coluna de luz na cor, com faíscas subindo ou descendo
    const col = scene.add
        .rectangle(sprite.x, sprite.y, 30 * s, sprite.displayHeight + 22 * s, color, 0.4)
        .setOrigin(0.5, 1)
        .setDepth(sprite.depth - 1)
        .setScale(1, 0);
    scene.tweens.add({
        targets: col,
        scaleY: 1,
        duration: reduce ? 0 : 180,
        yoyo: true,
        hold: 300,
        onComplete: () => col.destroy(),
    });
    if (!reduce)
        for (let i = 0; i < 8; i++) {
            const x = sprite.x + (i - 3.5) * 3 * s;
            const sq = scene.add.rectangle(x, up ? sprite.y : top, 3.5 * s, 3.5 * s, color).setDepth(depth + 1);
            scene.tweens.add({
                targets: sq,
                y: up ? top - 10 * s : sprite.y + 2 * s,
                alpha: 0,
                delay: (i % 4) * 70,
                duration: 500,
                ease: 'Sine.easeOut',
                onComplete: () => sq.destroy(),
            });
        }
}
