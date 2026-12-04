import type Phaser from 'phaser';
import { overlayBusy } from './overlay-slot';

/** Fonte da caixa (px do jogo) e o mínimo dela na tela (guia da marca: nada abaixo de 12 px). */
export const BOX_FONT = 15;
export const BOX_MIN_PX = 12;

/**
 * Escala e largura (px do jogo) da caixa pra a letra ter pelo menos `BOX_MIN_PX` na tela (A-06 da revisão geral: no
 * celular o "Mas errou!" saía com ~8 px). `pxPerGame` = px de tela por px do jogo; `avail` = a largura da quadra à vista
 * (px do jogo; a faixa da quadra grande no celular); `bs` = a escala de antes; `k` = o fator que o `pin` ainda aplica
 * (CROP_TEXT_SCALE com a quadra grande). A caixa estreita pra caber na faixa com a escala maior.
 */
export function boxFit(pxPerGame: number, avail: number, bs: number, width: number, k = 1) {
    const eff = Math.max(bs * k, BOX_MIN_PX / (BOX_FONT * Math.max(1e-3, pxPerGame)));
    return { scale: eff / k, width: Math.min(width, (avail - 24) / eff) };
}

/**
 * Caixa de texto estilo batalha Pokémon ("Pikachu usou Thunderbolt!") na parte de baixo da quadra.
 * Mensagens entram numa fila curta; se o jogo estiver acelerado, as mais antigas são descartadas.
 */
export class BattleBox {
    readonly container: Phaser.GameObjects.Container;
    private readonly text: Phaser.GameObjects.Text;
    private readonly g: Phaser.GameObjects.Graphics;
    private readonly queue: string[] = [];
    private showingUntil = 0;
    private visible = false;

    constructor(
        private readonly scene: Phaser.Scene,
        x: number,
        y: number,
        width: number,
    ) {
        this.g = scene.add.graphics();
        const g = this.g;
        this.text = scene.add
            .text(0, 0, '', {
                fontFamily: 'Galmuri11, monospace',
                fontSize: `${BOX_FONT}px`,
                color: '#303030',
                wordWrap: { width: width - 32 },
                resolution: 2,
            })
            .setOrigin(0, 0.5);
        this.container = scene.add.container(x, y, [g, this.text]).setDepth(8000).setAlpha(0);
        this.setWidth(width);
    }

    /** Redesenha a caixa com outra largura (px do jogo, antes da escala do container). */
    setWidth(width: number) {
        const h = 46;
        this.g
            .clear()
            .fillStyle(0x2a3050, 1)
            .fillRoundedRect(-width / 2 - 3, -h / 2 - 3, width + 6, h + 6, 10)
            .fillStyle(0xf8f8f0, 1)
            .fillRoundedRect(-width / 2, -h / 2, width, h, 8)
            .lineStyle(2, 0xd06040, 1)
            .strokeRoundedRect(-width / 2 + 4, -h / 2 + 4, width - 8, h - 8, 6);
        this.text.setX(-width / 2 + 16).setWordWrapWidth(width - 32);
    }

    push(message: string) {
        this.queue.push(message);
        while (this.queue.length > 3) this.queue.shift();
    }

    /**
     * Sai da frente (gol, faixa do golpe máximo): esquece a fila e some; o que chegar nos próximos `holdMs` espera a
     * faixa sair.
     */
    clear(now: number, holdMs = 0) {
        this.queue.length = 0;
        this.showingUntil = now + holdMs;
        if (this.visible) {
            this.visible = false;
            this.scene.tweens.killTweensOf(this.container);
            this.scene.tweens.add({ targets: this.container, alpha: 0, duration: 200 });
        }
    }

    /** `speed` encurta o tempo de leitura quando o jogo está acelerado. */
    update(now: number, speed: number) {
        // celular: gol, golpe ou reação na tela; a narração espera (overlay-slot.ts)
        if (overlayBusy()) {
            if (this.visible) this.clear(now);
            return;
        }
        if (now < this.showingUntil) return;
        const next = this.queue.shift();
        if (next) {
            this.text.setText(next);
            this.showingUntil = now + 1500 / Math.min(Math.max(speed, 1), 3);
            if (!this.visible) {
                this.visible = true;
                this.scene.tweens.add({ targets: this.container, alpha: 1, duration: 120 });
            }
        } else if (this.visible) {
            this.visible = false;
            this.scene.tweens.add({ targets: this.container, alpha: 0, duration: 200 });
        }
    }
}
