import Phaser from 'phaser';
import { atlasKey, createSpeciesAnims, footOrigin, preloadSpecies, resolveAnim } from '../animation-manager';
import { GAME_H, GAME_W } from '../court';
import { BASE_SPRITE_SCALE } from '../quality';
import { statMoment, statusMoment } from '../status-fx';

/**
 * Palco do momento de status (?lab=status, só dev e prévias; opção carimbo, aprovada em 09/12): a quadra no tamanho da
 * partida e dois Pokémon na escala dela recebendo a mesma sequência em laço; o da direita corre de um lado pro outro
 * (o efeito tem que ir junto).
 */
type Passo = { status: number; label: string } | { attr: string; up: boolean };
const SEQ: Passo[] = [
    { status: 1, label: 'PARALISADO' },
    { attr: 'VEL', up: true },
    { status: 4, label: 'QUEIMADO' },
    { attr: 'CHU', up: false },
    { status: 2, label: 'DORMINDO' },
    { attr: 'DES', up: true },
    { status: 6, label: 'CONFUSO' },
];
const PASSO_MS = 1500;

export class StatusLabScene extends Phaser.Scene {
    constructor() {
        super('StatusLab');
    }

    preload() {
        for (const id of [25, 94]) preloadSpecies(this, id);
    }

    create(data: { reduce?: boolean }) {
        const g = this.add.graphics().setDepth(-10);
        for (let i = 0; i < GAME_W / 24 + 1; i++)
            g.fillStyle(i % 2 ? 0xc68649 : 0xcf9358, 1).fillRect(i * 24, 0, 24, GAME_H);
        g.lineStyle(2, 0xffffff, 0.8).lineBetween(GAME_W / 2, 0, GAME_W / 2, GAME_H);
        g.strokeCircle(GAME_W / 2, GAME_H / 2, 66);
        // a uiScale da partida: textos crescem quando o canvas encolhe na tela
        const ui = () => Math.min(Math.max(1, (GAME_W / (this.scale.displaySize.width || GAME_W)) * 0.72), 2);
        const mons = (
            [
                [25, GAME_W / 2 - 90, false],
                [94, GAME_W / 2 + 90, true],
            ] as const
        ).map(([id, x, runs]) => {
            createSpeciesAnims(this, id);
            const anim = resolveAnim(id, 'Idle');
            const sprite = this.add
                .sprite(x, GAME_H / 2 + 30, atlasKey(id))
                .setScale(BASE_SPRITE_SCALE)
                .setDepth(10);
            sprite.play(`${id}/${anim}/0`).setOrigin(0.5, footOrigin(id, anim));
            if (runs)
                this.tweens.add({
                    targets: sprite,
                    x: x + 120,
                    duration: 2200,
                    yoyo: true,
                    repeat: -1,
                    ease: 'Sine.easeInOut',
                });
            return sprite;
        });
        let i = 0;
        const step = () => {
            const p = SEQ[i++ % SEQ.length];
            for (const sprite of mons) {
                const headDy = sprite.displayHeight * sprite.originY;
                const c = { scene: this, sprite, headDy, s: ui(), depth: 500, reduce: !!data?.reduce };
                if ('status' in p) statusMoment(c, p.status, p.label);
                else statMoment(c, p.attr, p.up);
            }
        };
        this.time.addEvent({ delay: PASSO_MS, loop: true, callback: step, startAt: PASSO_MS - 400 });
        (window as unknown as { __statusLab?: unknown }).__statusLab = this;
    }
}
