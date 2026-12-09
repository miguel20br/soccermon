import Phaser from 'phaser';
import { atlasKey, createSpeciesAnims, footOrigin, preloadSpecies, resolveAnim } from '../animation-manager';
import { GAME_H, GAME_W } from '../court';
import { BASE_SPRITE_SCALE } from '../quality';
import { type StatusFxStyle, statMoment, statusMoment } from '../status-fx';

/**
 * Palco do conceito do momento de status (?lab=status, só dev e prévias): a quadra no tamanho da partida, dois
 * Pokémon na escala dela, o da esquerda com a opção "carimbo" e o da direita com a "aura", recebendo a mesma
 * sequência em laço (status, atributo subindo, atributo descendo).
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
        const s = ui();
        const mons = (
            [
                [25, GAME_W / 2 - 90, 'carimbo'],
                [94, GAME_W / 2 + 90, 'aura'],
            ] as const
        ).map(([id, x, style]) => {
            createSpeciesAnims(this, id);
            const anim = resolveAnim(id, 'Idle');
            const sprite = this.add
                .sprite(x, GAME_H / 2 + 30, atlasKey(id))
                .setScale(BASE_SPRITE_SCALE)
                .setDepth(10);
            sprite.play(`${id}/${anim}/0`).setOrigin(0.5, footOrigin(id, anim));
            this.add
                .text(x, GAME_H / 2 + 60, style === 'carimbo' ? 'A · CARIMBO' : 'B · AURA', {
                    fontFamily: 'Galmuri11, monospace',
                    fontSize: `${Math.round(10 * s)}px`,
                    fontStyle: 'bold',
                    color: '#ffffff',
                    stroke: '#000000',
                    strokeThickness: 4,
                    resolution: 2,
                })
                .setOrigin(0.5, 0);
            return { sprite, style: style as StatusFxStyle };
        });
        let i = 0;
        const step = () => {
            const p = SEQ[i++ % SEQ.length];
            for (const m of mons) {
                const c = { scene: this, sprite: m.sprite, s: ui(), depth: 500, reduce: !!data?.reduce };
                if ('status' in p) statusMoment(c, p.status, p.label, m.style);
                else statMoment(c, p.attr, p.up, m.style);
            }
        };
        this.time.addEvent({ delay: PASSO_MS, loop: true, callback: step, startAt: PASSO_MS - 400 });
        (window as unknown as { __statusLab?: unknown }).__statusLab = this;
    }
}
