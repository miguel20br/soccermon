import Phaser from 'phaser';
import { t } from '../i18n';
import { screenToWorld } from './cine';
import { COMBO_BAND_H, comboBandsY } from './combo-cutin';
import { GAME_H, GAME_W } from './court';
import { claimOverlay, onOverlayClaim, PRIO_GOAL, PRIO_MOVE } from './overlay-slot';

/**
 * Efeitos cinematográficos da partida:
 * - holofote: escurece a quadra e ilumina quem usou o golpe (e o alvo), com a faixa do nome do golpe;
 * - câmera lenta: multiplicador de velocidade que volta suave ao normal;
 * - drama: texto gigante ("NA TRAAAVE!", "GOOOOOL!", "QUE DEFESA!") com zoom e tremida.
 * A cena consulta `focused` para desenhar os Pokémon em destaque acima do escurecimento.
 */
export const FOCUS_DEPTH = 7100;

type Pinnable = Phaser.GameObjects.Container;
const hexColor = (n: number) => `#${n.toString(16).padStart(6, '0')}`;

/** Tamanho dos textos presos dentro do recorte do clipe (cabem na faixa e seguem legíveis no 9:16). */
export const CROP_TEXT_SCALE = 0.72;
/** Até onde (px do canvas) vai o texto de drama no alto (GOOOOL!, QUE DEFESA!): o letreiro do N1/N2 não entra aí. */
const DRAMA_BOTTOM = GAME_H * 0.17 + 80;

/** Quanto a faixa do N3 (retrato, golpe e tipo) fica parada na tela antes de sair (tempo real). */
const SUPER_HOLD_MS = 1500;

export class Cinematics {
    readonly focused = new Set<number>();
    private readonly dim: Phaser.GameObjects.Rectangle;
    private readonly spots = new Map<number, Phaser.GameObjects.Image>();
    private banner: Phaser.GameObjects.Container | null = null;
    private readonly pins = new Map<Pinnable, { sx: number; sy: number; scale: number }>();
    /**
     * Clipe 9:16 (src/ui/clip-recorder.ts): só a faixa [x, x + w] da tela entra no vídeo. Os textos presos vão pra
     * dentro dela (menores), senão a faixa do golpe e a caixa de narração ficavam cortadas.
     */
    crop: { x: number; w: number } | null = null;
    /** As faixas do cut-in de dupla na tela (`duoCutIn`). */
    private duo: Phaser.GameObjects.Container[] = [];
    /** Feixe atacante → alvo e mira no alvo, redesenhados a cada quadro durante o holofote. */
    private readonly beam: Phaser.GameObjects.Graphics;
    private pair: { attacker: number; target: number | null; color: number } | null = null;
    private dramaUntil = 0;
    private dramaHolder: Phaser.GameObjects.Container | null = null;
    /**
     * O letreiro do N1/N2 na tela (`maxTag`) e o alto dele (px): sai rápido quando o golpe seguinte entra ou quando o
     * texto de drama cairia em cima dele (o GOOOOL!).
     */
    private tagHolder: Phaser.GameObjects.Container | null = null;
    private tagTop = 0;
    /**
     * As peças do letreiro, feitas uma vez por cena (duas: a que sai some enquanto a nova entra). Criar um texto mede a
     * fonte lendo os pixels de volta da GPU, e no meio do lance isso era um quadro de 40 a 48 ms (04/11/2026).
     */
    private readonly tagKits: TagKit[];
    private tagNext = 0;
    /** Até quando (tempo real) o texto de drama fica na tela. */
    private dramaTextUntil = 0;
    /** O texto de drama na tela é de prioridade (`drama` `top`) e o texto que espera ele sair (só o último espera). */
    private dramaTop = false;
    private dramaWait: Phaser.Time.TimerEvent | null = null;
    private spotlightUntil = 0;
    private slowFrom = 0;
    private slowUntil = 0;
    private slowValue = 1;
    /** Escala extra para textos quando a tela é pequena (celular). */
    uiScale = 1;
    /**
     * A câmera de cinema (cine.ts) no comando: os textos presos usam o quadro exato dela (meio, zoom e giro), senão
     * giravam com a quadra e ficavam um quadro atrasados.
     */
    rig: { active: boolean; view: { x: number; y: number; zoom: number; rot: number } } | null = null;

    constructor(private readonly scene: Phaser.Scene) {
        this.tagKits = [makeTagKit(scene), makeTagKit(scene)];
        // apagado (fillAlpha 0) ele fica invisível: o Phaser desenhava o retângulo transparente em todo quadro
        this.dim = scene.add
            .rectangle(GAME_W / 2, GAME_H / 2, GAME_W * 2, GAME_H * 2, 0x05060f, 0)
            .setDepth(7000)
            .setVisible(false);
        this.beam = scene.add.graphics().setDepth(FOCUS_DEPTH + 40);
        // celular: outra sobreposição pegou a vaga (overlay-slot.ts) e a faixa do golpe ou o texto de drama saem
        const off = onOverlayClaim((id) => {
            if (id !== 'banner' && this.banner) {
                const b = this.banner;
                this.banner = null;
                scene.tweens.add({ targets: b, alpha: 0, duration: 200, onComplete: () => b.destroy() });
            }
            if (id !== 'drama' && this.dramaHolder) {
                const h = this.dramaHolder;
                this.dramaHolder = null;
                this.dramaTextUntil = 0;
                scene.tweens.killTweensOf(h.list);
                scene.tweens.add({ targets: h, alpha: 0, duration: 200, onComplete: () => h.destroy() });
            }
        });
        scene.events.once('shutdown', off);
        scene.events.once('destroy', off);
        if (!scene.textures.exists('spotlight')) {
            const size = 256;
            const tex = scene.textures.createCanvas('spotlight', size, size);
            const ctx = tex?.getContext();
            if (ctx && tex) {
                const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
                g.addColorStop(0, 'rgba(255,255,255,0.9)');
                g.addColorStop(0.35, 'rgba(255,255,240,0.45)');
                g.addColorStop(1, 'rgba(255,255,255,0)');
                ctx.fillStyle = g;
                ctx.fillRect(0, 0, size, size);
                tex.refresh();
            }
        }
    }

    /** Multiplicador de velocidade atual (1 = normal). */
    speedFactor(now: number): number {
        if (now >= this.slowUntil) return 1;
        // segura o lento e volta suave nos últimos 35% do efeito
        const total = this.slowUntil - this.slowFrom;
        const t = (now - this.slowFrom) / total;
        if (t < 0.65) return this.slowValue;
        const k = (t - 0.65) / 0.35;
        return this.slowValue + (1 - this.slowValue) * k * k;
    }

    slowMotion(now: number, value: number, durationMs: number) {
        const until = now + durationMs;
        if (until > this.slowUntil || value < this.speedFactor(now)) {
            this.slowFrom = now;
            this.slowUntil = until;
            this.slowValue = value;
        }
    }

    get spotlightActive() {
        return this.scene.time.now < this.spotlightUntil;
    }

    /** Holofote em quem usou o golpe (+ alvo), faixa com o nome e câmera lenta. */
    spotlight(opts: {
        focus: { idx: number; x: number; y: number }[];
        color: number;
        moveName: string;
        userName: string;
        userColor: number;
        targetName?: string;
        targetColor?: number;
        withBall?: boolean;
        durationMs?: number;
        /** Quanto a quadra escurece (padrão 0,58): no voo do N3 só um pouco, o rastro do tipo no chão segue à vista. */
        dim?: number;
    }) {
        const now = this.scene.time.now;
        const duration = opts.durationMs ?? 950;
        const extending = this.spotlightActive;
        this.spotlightUntil = Math.max(this.spotlightUntil, now + duration);
        for (const f of opts.focus) this.focused.add(f.idx);

        this.scene.tweens.killTweensOf(this.dim);
        this.dim.setVisible(true);
        this.scene.tweens.add({ targets: this.dim, fillAlpha: opts.dim ?? 0.58, duration: extending ? 60 : 160 });

        for (const [i, f] of opts.focus.entries()) {
            // o mesmo Pokémon já em foco reaproveita a luz dele
            if (this.spots.has(f.idx)) continue;
            const spot = this.scene.add
                .image(f.x, f.y - 14, 'spotlight')
                .setDepth(FOCUS_DEPTH - 50)
                .setBlendMode(Phaser.BlendModes.ADD)
                .setTint(i === 0 ? 0xffffff : opts.color)
                .setScale(0)
                .setAlpha(0.95);
            this.scene.tweens.add({ targets: spot, scale: i === 0 ? 0.75 : 0.55, duration: 180, ease: 'Back.easeOut' });
            this.spots.set(f.idx, spot);
        }
        const [attacker, target] = opts.focus;
        this.pair = { attacker: attacker.idx, target: target?.idx ?? null, color: opts.color };
        this.showBanner(opts, duration);
        this.slowMotion(now, 0.3, duration);
        // câmera enquadra atacante e alvo juntos
        if (target) {
            const cam = this.scene.cameras.main;
            cam.pan((attacker.x + target.x) / 2, (attacker.y + target.y) / 2 - 10, 220, 'Sine.easeOut', true);
            cam.zoomTo(1.12, 220, 'Sine.easeOut', true);
            this.scene.time.delayedCall(duration, () => {
                if (this.scene.time.now < this.dramaUntil) return; // um gol/defesa assumiu a câmera
                cam.pan(GAME_W / 2, GAME_H / 2, 380, 'Sine.easeInOut', true);
                cam.zoomTo(1, 380, 'Sine.easeInOut', true);
            });
        }
        this.scene.time.delayedCall(duration, () => {
            if (this.scene.time.now + 5 < this.spotlightUntil) return; // outro golpe estendeu o holofote
            this.clearSpotlight();
        });
    }

    /**
     * Zoom curto num lance (o drible com nome): entra em 180 ms e volta pro meio depois de `holdMs`, a não ser que um
     * gol, uma defesa ou um golpe tenha assumido a câmera nesse meio tempo.
     */
    punchIn(x: number, y: number, zoom: number, holdMs: number) {
        const cam = this.scene.cameras.main;
        cam.pan(x, y - 10, 180, 'Sine.easeOut', true);
        cam.zoomTo(zoom, 180, 'Sine.easeOut', true);
        this.scene.time.delayedCall(holdMs, () => {
            if (this.scene.time.now < this.dramaUntil || this.spotlightActive) return;
            cam.pan(GAME_W / 2, GAME_H / 2, 380, 'Sine.easeInOut', true);
            cam.zoomTo(1, 380, 'Sine.easeInOut', true);
        });
    }

    /** Atualiza a posição das luzes para acompanhar os Pokémon em destaque. */
    followSpots(positions: Map<number, { x: number; y: number }>) {
        for (const [idx, spot] of this.spots) {
            const p = positions.get(idx);
            if (p) spot.setPosition(p.x, p.y - 14);
        }
        this.drawBeam(positions);
    }

    /** Seta do atacante até o alvo + mira girando em volta do alvo. */
    private drawBeam(positions: Map<number, { x: number; y: number }>) {
        const g = this.beam;
        g.clear();
        if (!this.pair || this.pair.target === null) return;
        const a = positions.get(this.pair.attacker);
        const b = positions.get(this.pair.target);
        if (!a || !b) return;
        const ax = a.x;
        const ay = a.y - 16;
        const bx = b.x;
        const by = b.y - 16;
        const dx = bx - ax;
        const dy = by - ay;
        const d = Math.hypot(dx, dy) || 1;
        const ux = dx / d;
        const uy = dy / d;
        const stop = 24; // a seta para antes da mira
        const ex = bx - ux * stop;
        const ey = by - uy * stop;
        const pulse = 0.6 + 0.4 * Math.sin(this.scene.time.now / 90);
        g.lineStyle(9, this.pair.color, 0.25 * pulse).lineBetween(ax, ay, ex, ey);
        g.lineStyle(4, this.pair.color, 0.95).lineBetween(ax, ay, ex, ey);
        // ponta da seta
        const px = -uy;
        const py = ux;
        g.fillStyle(this.pair.color, 1).fillTriangle(
            ex + ux * 12,
            ey + uy * 12,
            ex - ux * 4 + px * 9,
            ey - uy * 4 + py * 9,
            ex - ux * 4 - px * 9,
            ey - uy * 4 - py * 9,
        );
        // mira vermelha no alvo
        const rot = this.scene.time.now / 300;
        g.lineStyle(3, 0xff3b3b, 0.95).strokeCircle(bx, by, 20);
        for (let i = 0; i < 4; i++) {
            const ang = rot + (i * Math.PI) / 2;
            g.lineBetween(
                bx + Math.cos(ang) * 14,
                by + Math.sin(ang) * 14,
                bx + Math.cos(ang) * 27,
                by + Math.sin(ang) * 27,
            );
        }
    }

    /**
     * Duelo da bicuda: a quadra escurece e só `idxs` ficam acesos, por cima do escuro, até `duelEnd` (nenhum holofote
     * de golpe apaga no meio).
     */
    duel(idxs: number[]) {
        for (const i of idxs) this.focused.add(i);
        this.spotlightUntil = Number.POSITIVE_INFINITY;
        this.scene.tweens.killTweensOf(this.dim);
        this.dim.setVisible(true);
        this.scene.tweens.add({ targets: this.dim, fillAlpha: 0.66, duration: 250 });
    }

    duelEnd() {
        this.spotlightUntil = 0;
        this.clearSpotlight();
    }

    private clearSpotlight() {
        this.focused.clear();
        this.pair = null;
        this.beam.clear();
        this.scene.tweens.add({
            targets: this.dim,
            fillAlpha: 0,
            duration: 250,
            onComplete: () => this.dim.setVisible(false),
        });
        for (const spot of this.spots.values()) {
            this.scene.tweens.add({ targets: spot, alpha: 0, duration: 250, onComplete: () => spot.destroy() });
        }
        this.spots.clear();
    }

    // ------------------------------------------------------------------ textos presos na tela
    /**
     * Prende um objeto a uma posição da TELA (coordenadas 0..GAME_W × 0..GAME_H), compensando pan e zoom
     * da câmera: textos de interface não crescem nem saem de quadro quando a câmera aproxima do lance.
     */
    pin(obj: Pinnable, sx: number, sy: number, scale = 1) {
        this.pins.set(obj, { sx, sy, scale });
        this.applyPin(obj);
    }

    unpin(obj: Pinnable) {
        this.pins.delete(obj);
    }

    updatePins() {
        for (const obj of this.pins.keys()) {
            if (!obj.active) this.pins.delete(obj);
            else this.applyPin(obj);
        }
    }

    private applyPin(obj: Pinnable) {
        const pin = this.pins.get(obj);
        if (!pin) return;
        const cam = this.scene.cameras.main;
        const view = cam.worldView;
        const z = cam.zoom || 1;
        // antes do primeiro render o worldView ainda está zerado
        const vx = view.width > 0 ? view.x : 0;
        const vy = view.height > 0 ? view.y : 0;
        const c = this.crop;
        const sx = c ? c.x + (pin.sx * c.w) / GAME_W : pin.sx;
        const k = c ? CROP_TEXT_SCALE : 1;
        const r = this.rig?.active ? this.rig.view : null;
        if (r) {
            const p = screenToWorld(r, r.zoom, r.rot, cam.width, cam.height, sx, pin.sy);
            obj.setPosition(p.x, p.y).setRotation(-r.rot);
            obj.setScale((pin.scale * k) / r.zoom);
            return;
        }
        if (obj.rotation) obj.setRotation(0);
        obj.setPosition(vx + sx / z, vy + pin.sy / z);
        obj.setScale((pin.scale * k) / z);
    }

    /**
     * Faixa curta de bola parada (escanteio): título grande e linha de baixo, no mesmo canto da faixa do golpe. Sem
     * câmera lenta nem tremida (a câmera lenta fica pra quando vira chance) e só aparece/some no alfa.
     */
    /** Quanto falta (ms, tempo real) pro texto de drama sair da tela (0 = já saiu). */
    dramaTextLeft(): number {
        return Math.max(0, this.dramaTextUntil - this.scene.time.now);
    }

    setPieceBanner(title: string, sub: string, color: number, duration = 1600) {
        if (!claimOverlay('banner', PRIO_MOVE, duration)) return;
        this.banner?.destroy();
        const s = Math.min(this.uiScale, 1.3);
        const style = (size: number, c: string) => ({
            fontFamily: 'Galmuri11, monospace',
            fontSize: `${Math.round(size * s)}px`,
            fontStyle: 'bold',
            color: c,
            stroke: '#000000',
            strokeThickness: 4,
            resolution: 2,
        });
        const small = this.scene.add.text(0, 0, sub.toUpperCase(), style(13, '#ffffff')).setOrigin(0, 0.5);
        const big = this.scene.add.text(0, 0, title, style(22, '#ffffff')).setOrigin(0, 0.5);
        const pad = 12 * s;
        const w = Math.max(small.width, big.width) + pad * 2;
        const h = 54 * s;
        big.setPosition(pad, h * 0.36);
        small.setPosition(pad, h * 0.74);
        const g = this.scene.add.graphics();
        g.fillStyle(0x0d1024, 0.92).fillRoundedRect(-3, -3, w + 6, h + 6, 10);
        g.fillStyle(color, 1).fillRoundedRect(0, 0, w, h, 8);
        g.fillStyle(0xffffff, 0.18).fillRoundedRect(0, 0, w, h / 2, { tl: 8, tr: 8, bl: 0, br: 0 });
        const inner = this.scene.add.container(0, 0, [g, big, small]).setAlpha(0);
        const banner = this.scene.add.container(0, 0, [inner]).setDepth(9500);
        this.banner = banner;
        this.pin(banner, 14, 14);
        this.scene.tweens.add({ targets: inner, alpha: 1, duration: 180 });
        this.scene.tweens.add({
            targets: inner,
            alpha: 0,
            delay: Math.max(400, duration - 200),
            duration: 220,
            onComplete: () => banner.destroy(),
        });
    }

    /** Faixa compacta com o nome do golpe, no canto superior esquerdo (não cobre o lance). */
    private showBanner(
        opts: {
            userName: string;
            moveName: string;
            color: number;
            userColor: number;
            targetName?: string;
            targetColor?: number;
            withBall?: boolean;
        },
        duration: number,
    ) {
        if (!claimOverlay('banner', PRIO_MOVE, duration + 200)) return;
        this.banner?.destroy();
        const { moveName, color } = opts;
        const s = Math.min(this.uiScale, 1.3);
        const lineStyle = (c: string) => ({
            fontFamily: 'Galmuri11, monospace',
            fontSize: `${Math.round(14 * s)}px`,
            fontStyle: 'bold',
            color: c,
            stroke: '#000000',
            strokeThickness: 4,
            resolution: 2,
        });
        // linha de cima: quem ataca (cor do time) → quem é atingido (cor do time adversário)
        const parts = [this.scene.add.text(0, 0, opts.userName.toUpperCase(), lineStyle(hexColor(opts.userColor)))];
        if (opts.targetName) {
            parts.push(this.scene.add.text(0, 0, ' → ', lineStyle('#ffffff')));
            parts.push(
                this.scene.add.text(
                    0,
                    0,
                    opts.targetName.toUpperCase(),
                    lineStyle(hexColor(opts.targetColor ?? 0xffffff)),
                ),
            );
        } else {
            parts.push(
                this.scene.add.text(
                    0,
                    0,
                    opts.withBall ? t('match.castShot') : t('match.castUsed'),
                    lineStyle('#ffffff'),
                ),
            );
        }
        let cursor = 0;
        for (const t of parts) {
            t.setOrigin(0, 0.5).setX(cursor);
            cursor += t.width;
        }
        const small = this.scene.add.container(0, 0, parts);
        (small as unknown as { width: number }).width = cursor;
        const big = this.scene.add
            .text(0, 0, moveName.toUpperCase(), {
                fontFamily: 'Galmuri11, monospace',
                fontSize: `${Math.round(22 * s)}px`,
                fontStyle: 'bold',
                color: '#ffffff',
                stroke: '#000000',
                strokeThickness: 5,
                resolution: 2,
            })
            .setOrigin(0, 0.5);
        const pad = 12 * s;
        const w = Math.max(cursor, big.width) + pad * 2;
        const h = 54 * s;
        small.setPosition(pad, h * 0.3);
        big.setPosition(pad, h * 0.66);
        const g = this.scene.add.graphics();
        g.fillStyle(0x0d1024, 0.92).fillRoundedRect(-3, -3, w + 6, h + 6, 10);
        g.fillStyle(color, 1).fillRoundedRect(0, 0, w, h, 8);
        g.fillStyle(0xffffff, 0.18).fillRoundedRect(0, 0, w, h / 2, { tl: 8, tr: 8, bl: 0, br: 0 });
        // conteúdo animado dentro de um container preso à tela
        const inner = this.scene.add.container(0, 0, [g, small, big]).setAlpha(0);
        inner.x = -24;
        const banner = this.scene.add.container(0, 0, [inner]).setDepth(9500);
        this.banner = banner;
        this.pin(banner, 14, 14);
        this.scene.tweens.add({ targets: inner, x: 0, alpha: 1, duration: 200, ease: 'Back.easeOut' });
        this.scene.tweens.add({
            targets: inner,
            alpha: 0,
            delay: Math.max(400, duration - 200),
            duration: 220,
            onComplete: () => banner.destroy(),
        });
    }

    /**
     * Hitstop do N3: a tela inteira tingida da cor do tipo, sumindo em `ms` (a quadra congela por fora, na cena). Fica
     * abaixo da bola (`depth`).
     */
    hitTint(color: number, ms: number, alpha: number, depth: number) {
        const r = this.scene.add
            .rectangle(GAME_W / 2, GAME_H / 2, GAME_W * 3, GAME_H * 3, color, alpha)
            .setDepth(depth)
            .setBlendMode(Phaser.BlendModes.ADD);
        this.scene.tweens.add({
            targets: r,
            fillAlpha: 0,
            duration: ms,
            ease: 'Quad.easeIn',
            onComplete: () => r.destroy(),
        });
    }

    /**
     * Fundo da cena do especial N3 (estilo Super de jogo de luta): a quadra some atrás da cor do tipo (escurecida) e
     * linhas de velocidade saem do capitão (`x`, `y`, no mundo), piscando a cada 60 ms; somem no fim (`ms`). Fica entre
     * o escurecimento e quem está em foco (`focused`): o capitão e a bola aparecem por cima. "Reduzir movimento": as
     * linhas ficam paradas e mais fracas.
     */
    superScene(opts: { x: number; y: number; color: number; ms: number; reduce: boolean }) {
        const scene = this.scene;
        const depth = FOCUS_DEPTH - 60;
        const dark = Phaser.Display.Color.IntegerToColor(opts.color).darken(35).color;
        const bg = scene.add.rectangle(GAME_W / 2, GAME_H / 2, GAME_W * 3, GAME_H * 3, dark, 0).setDepth(depth);
        const lines = scene.add.graphics().setDepth(depth + 1);
        const draw = () => {
            lines.clear();
            for (let i = 0; i < 36; i++) {
                const a = (i / 36) * Math.PI * 2 + Math.random() * 0.12;
                const w = 0.012 + Math.random() * 0.03;
                const r0 = 70 + Math.random() * 60;
                const r1 = GAME_W * 1.2;
                lines.fillStyle(i % 3 ? 0xffffff : opts.color, opts.reduce ? 0.25 : 0.55 + Math.random() * 0.35);
                lines.fillTriangle(
                    opts.x + Math.cos(a) * r0,
                    opts.y + Math.sin(a) * r0,
                    opts.x + Math.cos(a - w) * r1,
                    opts.y + Math.sin(a - w) * r1,
                    opts.x + Math.cos(a + w) * r1,
                    opts.y + Math.sin(a + w) * r1,
                );
            }
            if (opts.reduce) return;
            // raios saindo do capitão (em zigue-zague, redesenhados a cada piscada): a energia do especial
            for (let b = 0; b < 4; b++) {
                const a = Math.random() * Math.PI * 2;
                let px = opts.x + Math.cos(a) * 26;
                let py = opts.y + Math.sin(a) * 26;
                const pts = [px, py];
                for (let j = 0; j < 6; j++) {
                    const r = 22 + Math.random() * 18;
                    const aa = a + (Math.random() - 0.5) * 0.9;
                    px += Math.cos(aa) * r;
                    py += Math.sin(aa) * r;
                    pts.push(px, py);
                }
                for (const [wd, c, al] of [
                    [7, opts.color, 0.45],
                    [2.5, 0xffffff, 1],
                ] as const) {
                    lines.lineStyle(wd, c, al).beginPath().moveTo(pts[0], pts[1]);
                    for (let j = 2; j < pts.length; j += 2) lines.lineTo(pts[j], pts[j + 1]);
                    lines.strokePath();
                }
            }
        };
        draw();
        const flicker = opts.reduce ? null : scene.time.addEvent({ delay: 60, loop: true, callback: draw });
        lines.setAlpha(0);
        scene.tweens.add({ targets: bg, fillAlpha: 0.88, duration: 90 });
        scene.tweens.add({ targets: lines, alpha: 1, duration: 90 });
        scene.tweens.add({
            targets: [bg, lines],
            alpha: 0,
            delay: Math.max(0, opts.ms - 140),
            duration: 160,
            onComplete: () => {
                flicker?.remove();
                bg.destroy();
                lines.destroy();
            },
        });
    }

    /**
     * Faixa do especial (N3, estilo Super de jogo de luta): diagonal atravessando a tela com o retrato PMD do capitão, o
     * nome do golpe e o tipo em letra grande. Entra deslizando em 200 ms, fica ~0,6 s e sai pro outro lado em 220 ms
     * ("Reduzir movimento": só aparece e some). Abaixo da bola (`depth`): ela nunca some atrás da faixa.
     */
    superBanner(opts: {
        portrait: string | null;
        move: string;
        typeLabel: string;
        /** Nota do toque (PERFEITO!/BOM) dentro da faixa, ao lado do efeito. */
        note: { text: string; color: string } | null;
        color: number;
        typeInk: number;
        fromRight: boolean;
        reduce: boolean;
        depth: number;
        /** Vence os textos de drama (assinatura): o que chegar enquanto a faixa está na tela espera ela sair. */
        top?: boolean;
        /** Quanto ela fica (ms): a cena do especial, pra sair no chute e não cobrir o gol no voo da bola. */
        holdMs?: number;
        /** Altura na tela (fração; padrão 0,6): o duelo da bicuda põe embaixo de quem chuta. */
        y?: number;
        /** Quem usou (o "X usou" numa placa em cima do golpe; o N3 de linha). */
        who?: string;
        /**
         * Entrada e saída mais calmas (ms; o drible com nome): um movimento só, com fade, sem o texto correndo atrás da
         * faixa. Sem isso, a do golpe: entra em 200 ms (o texto em 300) e sai em 220.
         */
        calm?: { inMs: number; outMs: number };
    }) {
        const scene = this.scene;
        const hold = opts.holdMs ?? SUPER_HOLD_MS;
        claimOverlay('super', PRIO_GOAL, hold + 420);
        if (opts.top) {
            this.dramaTop = true;
            this.dramaTextUntil = Math.max(this.dramaTextUntil, scene.time.now + hold + 220);
        }
        const s = Math.min(this.uiScale, 1.6);
        const W = (GAME_W * 1.6) / s;
        const h = 84;
        const k = 18;
        const band = scene.add.graphics();
        const para = (dx: number, dy: number, hh: number) => [
            new Phaser.Math.Vector2(-W / 2 + dx, -hh / 2 + dy),
            new Phaser.Math.Vector2(W / 2 + dx, -hh / 2 + dy),
            new Phaser.Math.Vector2(W / 2 - k + dx, hh / 2 + dy),
            new Phaser.Math.Vector2(-W / 2 - k + dx, hh / 2 + dy),
        ];
        band.fillStyle(0x0d1024, 0.95).fillPoints(para(0, 7, h + 10), true);
        band.fillStyle(opts.color, 1).fillPoints(para(0, 0, h), true);
        band.fillStyle(0xffffff, 0.3).fillRect(-W / 2, -h / 2, W, 4);
        band.fillStyle(0x0d1024, 0.3).fillRect(-W / 2, h / 2 - 9, W, 9);
        const content: Phaser.GameObjects.GameObject[] = [];
        let x = 0;
        const size = 84;
        if (opts.portrait && scene.textures.exists(opts.portrait)) {
            const frame = scene.add.graphics();
            frame.fillStyle(0x0d1024, 1).fillRect(4, -size / 2 + 4, size, size);
            frame.fillStyle(0xffffff, 1).fillRect(-3, -size / 2 - 3, size + 6, size + 6);
            // atrás do retrato sem fundo: a cor do tipo, mais escura que a faixa
            frame.fillStyle(Phaser.Display.Color.IntegerToColor(opts.color).darken(28).color, 1);
            frame.fillRect(0, -size / 2, size, size);
            const img = scene.add
                .image(size / 2, 0, opts.portrait)
                .setDisplaySize(size, size)
                .setFlipX(opts.fromRight);
            content.push(frame, img);
            x = size + 16;
        }
        const big = scene.add
            .text(x, -15, opts.move.toUpperCase(), {
                fontFamily: 'Galmuri11, monospace',
                fontSize: '44px',
                fontStyle: 'bold',
                color: '#ffffff',
                stroke: '#0d1024',
                strokeThickness: 7,
                resolution: 2,
            })
            .setOrigin(0, 0.5);
        const tag = scene.add
            .text(x + 10, 27, opts.typeLabel.toUpperCase(), {
                fontFamily: 'Galmuri11, monospace',
                fontSize: '22px',
                fontStyle: 'bold',
                color: Phaser.Display.Color.IntegerToColor(opts.typeInk).rgba,
                resolution: 2,
            })
            .setOrigin(0, 0.5);
        const tagBg = scene.add.graphics();
        tagBg.fillStyle(0x0d1024, 1).fillRoundedRect(x, 27 - 14, tag.width + 20, 28, 4);
        content.push(big, tagBg, tag);
        if (opts.who) {
            // "NINETALES USOU": a placa em cima do nome do golpe, saindo da faixa
            const who = scene.add
                .text(x + 12, -h / 2 - 12, opts.who.toUpperCase(), {
                    fontFamily: 'Galmuri11, monospace',
                    fontSize: '20px',
                    fontStyle: 'bold',
                    color: '#ffffff',
                    resolution: 2,
                })
                .setOrigin(0, 0.5);
            const plate = scene.add.graphics();
            plate.fillStyle(0x0d1024, 1).fillRoundedRect(x, -h / 2 - 27, who.width + 24, 30, 5);
            plate.lineStyle(2, opts.color, 1).strokeRoundedRect(x, -h / 2 - 27, who.width + 24, 30, 5);
            content.push(plate, who);
        }
        let tagEnd = tag.width + 20;
        if (opts.note) {
            const note = scene.add
                .text(x + tagEnd + 18, 27, opts.note.text, {
                    fontFamily: 'Galmuri11, monospace',
                    fontSize: '22px',
                    fontStyle: 'bold',
                    color: opts.note.color,
                    stroke: '#0d1024',
                    strokeThickness: 6,
                    resolution: 2,
                })
                .setOrigin(0, 0.5);
            content.push(note);
            tagEnd += 18 + note.width;
        }
        // nome comprido (PANCADA DO SNORLAX no celular em pé): retrato, golpe e nota encolhem até caber com folga
        const full = x + Math.max(big.width, tagEnd);
        const fit = Math.min(1, ((GAME_W / s) * 0.8) / full);
        const width = full * fit;
        const group = scene.add.container(-width / 2, 0, content).setScale(fit);
        const inner = scene.add.container(0, 0, [band, group]).setRotation(-0.1);
        const holder = scene.add.container(0, 0, [inner]).setDepth(opts.depth);
        this.pin(holder, GAME_W / 2, GAME_H * (opts.y ?? 0.6), s);
        const dir = opts.fromRight ? -1 : 1;
        const off = GAME_W / s;
        const out = () => holder.destroy();
        const calm = opts.calm;
        if (opts.reduce) {
            inner.setAlpha(0);
            scene.tweens.add({ targets: inner, alpha: 1, duration: calm?.inMs ?? 200 });
            scene.tweens.add({ targets: inner, alpha: 0, delay: hold, duration: calm?.outMs ?? 220, onComplete: out });
            return;
        }
        if (calm) {
            // desliza um quarto da tela e acende junto; sai do mesmo jeito pro outro lado
            inner.setAlpha(0);
            inner.x = -dir * off * 0.25;
            scene.tweens.add({ targets: inner, x: 0, alpha: 1, duration: calm.inMs, ease: 'Quart.easeOut' });
            scene.tweens.add({
                targets: inner,
                x: dir * off * 0.25,
                alpha: 0,
                delay: hold,
                duration: calm.outMs,
                ease: 'Quad.easeIn',
                onComplete: out,
            });
            return;
        }
        inner.x = -dir * off;
        group.x += dir * 90;
        scene.tweens.add({ targets: inner, x: 0, duration: 200, ease: 'Cubic.easeOut' });
        scene.tweens.add({ targets: group, x: -width / 2, duration: 300, ease: 'Cubic.easeOut' });
        scene.tweens.add({
            targets: inner,
            x: dir * off,
            delay: hold,
            duration: 220,
            ease: 'Cubic.easeIn',
            onComplete: out,
        });
    }

    /** O letreiro do N1/N2 na tela dá a vez (o texto de drama, o golpe seguinte): sai em 120 ms. */
    dropTag() {
        const tag = this.tagHolder;
        this.tagHolder = null;
        if (!tag?.visible) return;
        this.scene.tweens.killTweensOf(tag.list);
        this.scene.tweens.add({ targets: tag, alpha: 0, duration: 120, onComplete: () => this.hideTag(tag) });
    }

    private hideTag(holder: Phaser.GameObjects.Container) {
        holder.setVisible(false);
        this.unpin(holder);
    }

    /**
     * Letreiro do golpe máximo N1/N2 e da bicuda (a escada N1 < N2 < N3 < Counter, Miguel 04/11/2026): a faixa diagonal
     * do N3 em ponto pequeno, colada em quem chutou (`x, y`: px do canvas com a quadra inteira, o plano em que a câmera
     * fica no voo; a faixa vai acima da cabeça, `y`, ou embaixo dos pés, `feet`, se em cima ela bateria no texto de drama
     * do alto e sairia antes de dar pra ler), crescendo pro lado do ataque (`dir`) e presa à janela que aparece (no
     * celular em pé a quadra anda atrás dela). O nome grande, a etiqueta (nível, tipo) e a nota; `who` e o retrato só nos
     * maiores (`big`: N2 e bicuda). Entra em 120 ms, fica parada `hold` ms e some em 160 ms, sem segurar a partida.
     * Monta nas peças prontas da cena (`tagKits`): só troca texto e redesenha as formas. Reduzir movimento: só aparece e
     * some.
     */
    maxTag(opts: {
        x: number;
        y: number;
        feet: number;
        dir: 1 | -1;
        title: string;
        tag: string;
        note: { text: string; color: string } | null;
        who?: string;
        portrait: string | null;
        big: boolean;
        color: number;
        typeInk: number;
        hold: number;
        reduce: boolean;
        depth: number;
    }) {
        const scene = this.scene;
        claimOverlay('drama', PRIO_GOAL, opts.hold + 160);
        this.dramaTextUntil = Math.max(this.dramaTextUntil, scene.time.now + opts.hold + 160);
        this.dropTag();
        const kit = this.tagKits[this.tagNext];
        this.tagNext = (this.tagNext + 1) % this.tagKits.length;
        const { holder, inner } = kit;
        scene.tweens.killTweensOf([holder, inner]);
        const s = Math.min(this.uiScale, 1.6);
        const size = opts.big ? 62 : 0;
        const pad = 12;
        let x = pad;
        const face = !!size && !!opts.portrait && scene.textures.exists(opts.portrait);
        kit.frame.clear();
        kit.img.setVisible(face);
        if (face && opts.portrait) {
            kit.frame.fillStyle(0xffffff, 1).fillRect(x - 2, -size / 2 - 2, size + 4, size + 4);
            kit.frame.fillStyle(Phaser.Display.Color.IntegerToColor(opts.color).darken(28).color, 1);
            kit.frame.fillRect(x, -size / 2, size, size);
            kit.img
                .setTexture(opts.portrait)
                .setPosition(x + size / 2, 0)
                .setDisplaySize(size, size)
                .setFlipX(opts.dir < 0);
            x += size + 10;
        }
        const big = opts.big ? kit.big : kit.small;
        (opts.big ? kit.small : kit.big).setVisible(false);
        big.setVisible(true).setPosition(x, -11).setText(opts.title.toUpperCase());
        const tag = kit.tag
            .setColor(Phaser.Display.Color.IntegerToColor(opts.typeInk).rgba)
            .setText(opts.tag.toUpperCase())
            .setPosition(x + 8, 23);
        kit.chip
            .clear()
            .fillStyle(0x0d1024, 1)
            .fillRoundedRect(x, 23 - 15, tag.width + 16, 30, 4);
        let tagEnd = x + tag.width + 16;
        kit.note.setVisible(!!opts.note);
        if (opts.note) {
            kit.note
                .setColor(opts.note.color)
                .setText(opts.note.text)
                .setPosition(tagEnd + 10, 23);
            tagEnd += 10 + kit.note.width;
        }
        const w = Math.max(x + big.width, tagEnd) + pad + 6;
        const h = opts.big ? 82 : 76;
        const k = 10;
        const para = (dx: number, dy: number, ww: number, hh: number) => [
            new Phaser.Math.Vector2(dx + k, -hh / 2 + dy),
            new Phaser.Math.Vector2(dx + ww + k, -hh / 2 + dy),
            new Phaser.Math.Vector2(dx + ww - k, hh / 2 + dy),
            new Phaser.Math.Vector2(dx - k, hh / 2 + dy),
        ];
        kit.band
            .clear()
            .fillStyle(0x0d1024, 0.95)
            .fillPoints(para(-4, 4, w + 8, h + 8), true);
        kit.band.fillStyle(opts.color, 1).fillPoints(para(0, 0, w, h), true);
        kit.band.fillStyle(0xffffff, 0.3).fillRect(0, -h / 2, w, 3);
        kit.plate.clear();
        kit.who.setVisible(!!opts.who);
        if (opts.who) {
            const who = kit.who.setText(opts.who.toUpperCase()).setPosition(x + 10, -h / 2 - 14);
            kit.plate.fillStyle(0x0d1024, 1).fillRoundedRect(x, -h / 2 - 31, who.width + 20, 32, 4);
            kit.plate.lineStyle(2, opts.color, 1).strokeRoundedRect(x, -h / 2 - 31, who.width + 20, 32, 4);
        }
        // cresce pro lado do ataque a partir de quem chutou (o gol fica livre) e cabe na tela
        inner.x = opts.dir > 0 ? -w * 0.18 : -w * 0.82;
        holder.setDepth(opts.depth).setAlpha(1).setVisible(true);
        // a janela que aparece (px do canvas) e o tamanho de verdade da faixa nela (a janela encolhe o que é preso)
        const c = this.crop;
        const vx = c?.x ?? 0;
        const vw = c?.w ?? GAME_W;
        const ck = c ? CROP_TEXT_SCALE : 1;
        const fit = Math.min(s, (0.9 * vw) / ((w + 12) * ck));
        const u = fit * ck;
        const left = Phaser.Math.Clamp(opts.x + inner.x * u, vx + 8, Math.max(vx + 8, vx + vw - 8 - w * u));
        const cx = left - inner.x * u;
        // do meio ao alto da faixa (com a placa do "X usou") e à base dela
        const up = ((opts.who ? 32 : 0) + h / 2) * u;
        const down = (h / 2 + 5) * u;
        let cy = opts.y - down - 6 * u;
        if (cy - up < DRAMA_BOTTOM) cy = opts.feet + up + 10 * u;
        cy = Math.min(cy, GAME_H - 6 - down);
        this.pin(holder, c ? ((cx - vx) * GAME_W) / vw : cx, cy, fit);
        this.tagHolder = holder;
        this.tagTop = cy - up;
        inner.setAlpha(0).setScale(opts.reduce ? 1 : 0.7, opts.reduce ? 1 : 0.5);
        scene.tweens.add({ targets: inner, alpha: 1, scaleX: 1, scaleY: 1, duration: 120, ease: 'Back.easeOut' });
        scene.tweens.add({
            targets: inner,
            alpha: 0,
            delay: 120 + opts.hold,
            duration: 160,
            onComplete: () => {
                if (this.tagHolder === holder) this.tagHolder = null;
                this.hideTag(holder);
            },
        });
    }

    /**
     * Cut-in do especial N3 (Inazuma, Super de luta): o rosto do capitão enorme (o retrato PMD estourando a faixa, com
     * dois rastros na cor do tipo) atravessando o alto da tela, com listras e linhas de velocidade, na cena (`ms`).
     * "Reduzir movimento": só aparece e some.
     */
    superCutIn(opts: {
        portrait: string | null;
        color: number;
        fromRight: boolean;
        ms: number;
        reduce: boolean;
        depth: number;
        /** Altura na tela (fração; padrão 0,27). */
        y?: number;
        /** Altura da faixa (px do jogo; padrão 104, o do N3). */
        h?: number;
        /** Inclinação da faixa (rad; padrão 0,06). */
        tilt?: number;
    }) {
        const scene = this.scene;
        if (!opts.portrait || !scene.textures.exists(opts.portrait)) return null;
        const s = Math.min(this.uiScale, 1.6);
        const W = (GAME_W * 1.6) / s;
        const h = opts.h ?? 104;
        const band = scene.add.graphics();
        band.fillStyle(0x0d1024, 0.96).fillRect(-W / 2, -h / 2 - 8, W, h + 16);
        band.fillStyle(opts.color, 1).fillRect(-W / 2, -h / 2 - 8, W, 6);
        band.fillStyle(opts.color, 1).fillRect(-W / 2, h / 2 + 2, W, 6);
        // linhas de velocidade atrás dos olhos
        for (let i = 0; i < 14; i++) {
            const y = -h / 2 + (i + 0.5) * (h / 14);
            band.fillStyle(i % 3 ? 0xffffff : opts.color, 0.12).fillRect(-W / 2, y, W, 2);
        }
        const tex = scene.textures.get(opts.portrait).getSourceImage() as HTMLImageElement;
        const ph = tex.height || 40;
        // o retrato inteiro, maior que a faixa (estoura em cima e embaixo), com dois rastros atrás dele (o avanço)
        const scale = (h * 1.3) / ph;
        const dir0 = opts.fromRight ? 1 : -1;
        const ghosts = [0.18, 0.4].map((a, i) =>
            scene.add
                .image(dir0 * (2 - i) * 46, 0, opts.portrait as string)
                .setScale(scale)
                .setFlipX(opts.fromRight)
                .setTint(opts.color)
                .setAlpha(a),
        );
        const img = scene.add.image(0, 0, opts.portrait).setScale(scale).setFlipX(opts.fromRight);
        const glow = scene.add.graphics();
        glow.fillStyle(opts.color, 0.3).fillCircle(0, 0, h * 0.62);
        const inner = scene.add.container(0, 0, [band, glow, ...ghosts, img]).setRotation(opts.tilt ?? 0.06);
        const holder = scene.add.container(0, 0, [inner]).setDepth(opts.depth);
        this.pin(holder, GAME_W / 2, GAME_H * (opts.y ?? 0.27), s);
        const dir = opts.fromRight ? 1 : -1;
        const out = () => holder.destroy();
        const stay = Math.max(200, opts.ms - 260);
        if (opts.reduce) {
            inner.setAlpha(0);
            scene.tweens.add({ targets: inner, alpha: 1, duration: 160 });
            scene.tweens.add({ targets: inner, alpha: 0, delay: stay, duration: 160, onComplete: out });
            return holder;
        }
        // entra rápido, desliza devagar (o "olhar" atravessando) e sai pro outro lado
        inner.x = -dir * (W / 2);
        img.x = dir * 30;
        scene.tweens.add({ targets: inner, x: 0, duration: 150, delay: 60, ease: 'Cubic.easeOut' });
        scene.tweens.add({ targets: img, x: -dir * 30, duration: stay + 150, delay: 60, ease: 'Linear' });
        scene.tweens.add({
            targets: inner,
            x: dir * (W / 2),
            scaleY: 0.2,
            delay: stay + 60,
            duration: 160,
            ease: 'Cubic.easeIn',
            onComplete: out,
        });
        return holder;
    }

    /**
     * Cut-in de dupla do combo de sinergia (`combo-cutin.ts`): os retratos dos dois em faixas finas por cima e por baixo
     * do letreiro (`box`, o que o `drama` devolve), cada um na cor do tipo, entrando de lados opostos e se cruzando.
     */
    duoCutIn(
        box: { top: number; bottom: number },
        sides: { portrait: string | null; color: number; fromRight: boolean }[],
        opts: { ms: number; reduce: boolean; depth: number },
    ) {
        const u = Math.min(this.uiScale, 1.6) * (this.crop ? CROP_TEXT_SCALE : 1);
        const y = comboBandsY(box, (COMBO_BAND_H / 2 + 8) * u);
        sides.forEach((side, i) => {
            // inclinadas ao contrário uma da outra (um V aberto em volta do nome) e menos que a do N3: cobrem menos a quadra
            const at = i ? { y: y.bottom / GAME_H, tilt: -0.03 } : { y: y.top / GAME_H, tilt: 0.03 };
            const band = this.superCutIn({ ...side, ...opts, ...at, h: COMBO_BAND_H });
            if (band) this.duo.push(band);
        });
    }

    /** Outro letreiro chegou (a defesa ou o gol do próprio chute): as faixas do combo saem logo, sem ficar sob ele. */
    private dropDuo() {
        for (const band of this.duo) {
            if (!band.active) continue;
            const inner = band.list[0] as Phaser.GameObjects.Container;
            this.scene.tweens.killTweensOf([inner, ...inner.list]);
            this.scene.tweens.add({ targets: band, alpha: 0, duration: 120, onComplete: () => band.destroy() });
        }
        this.duo = [];
    }

    /** Texto grande de drama no alto da tela (a câmera centraliza o lance; o texto não o cobre). */
    drama(
        text: string,
        opts: {
            color: string;
            stroke: string;
            at?: { x: number; y: number };
            sub?: string;
            /** A linha `sub` vai em cima do texto (não embaixo): embaixo ela cai sobre os nomes de quem está em quadra. */
            subAbove?: boolean;
            /** Curto: sai mais cedo (a defesa que vira escanteio dá a vez pra faixa do escanteio). */
            short?: boolean;
            /**
             * Vence as outras (o golpe máximo com assinatura): enquanto ele está na tela, o texto novo espera ele sair
             * (combo, gol…); se outro chega na espera, o mais velho some.
             */
            top?: boolean;
            /** Quanto ele fica parado antes de sumir (ms; padrão 1,25 s, `short` 0,7 s): o duelo da bicuda segura mais. */
            hold?: number;
        },
    ): { top: number; bottom: number } | null {
        const now = this.scene.time.now;
        if (this.dramaTop && !opts.top && now < this.dramaTextUntil) {
            this.dramaWait?.remove();
            this.dramaWait = this.scene.time.delayedCall(this.dramaTextUntil - now, () => {
                this.dramaWait = null;
                this.drama(text, opts);
            });
            return null;
        }
        // texto comum entra agora: o que esperava é mais velho e some (o que espera uma assinatura nova continua)
        if (!opts.top) {
            this.dramaWait?.remove();
            this.dramaWait = null;
        }
        this.dramaTop = !!opts.top;
        this.dropDuo();
        if (this.tagTop < DRAMA_BOTTOM) this.dropTag();
        const fadeAt = opts.hold ?? (opts.short ? 700 : 1250);
        claimOverlay('drama', PRIO_GOAL, fadeAt + 330);
        this.slowMotion(now, 0.25, 1100);
        this.dramaUntil = now + 1500;
        this.banner?.destroy();
        this.banner = null;
        const cam = this.scene.cameras.main;
        if (opts.at) {
            cam.pan(opts.at.x, opts.at.y, 220, 'Sine.easeOut', true);
            cam.zoomTo(1.18, 220, 'Sine.easeOut', true);
            this.scene.time.delayedCall(1000, () => {
                cam.pan(GAME_W / 2, GAME_H / 2, 450, 'Sine.easeInOut', true);
                cam.zoomTo(1, 450, 'Sine.easeInOut', true);
            });
        }
        cam.shake(380, 0.006);
        // cabe na largura da quadra mesmo no celular
        const s = Math.min(this.uiScale, 1.1, (GAME_W * 0.9) / (text.length * 42));
        const t = this.scene.add
            .text(0, 0, text, {
                fontFamily: 'Galmuri11, monospace',
                fontSize: `${Math.round(60 * s)}px`,
                fontStyle: 'bold',
                color: opts.color,
                stroke: opts.stroke,
                strokeThickness: 10,
                resolution: 2,
            })
            .setOrigin(0.5)
            .setScale(0.2);
        const children: Phaser.GameObjects.GameObject[] = [t];
        let below = t.height / 2;
        let above = below;
        if (opts.sub) {
            const sub = this.scene.add
                .text(0, 40 * s, opts.sub, {
                    fontFamily: 'Galmuri11, monospace',
                    fontSize: `${Math.round(17 * s)}px`,
                    color: '#ffffff',
                    stroke: '#000000',
                    strokeThickness: 4,
                    resolution: 2,
                })
                .setOrigin(0.5)
                .setAlpha(0);
            this.scene.tweens.add({ targets: sub, alpha: 1, delay: 180, duration: 200 });
            children.push(sub);
            if (opts.subAbove) {
                sub.setY(-(t.height / 2 + sub.height / 2 + 2 * s));
                above = t.height / 2 + sub.height + 2 * s;
            } else below = 40 * s + sub.height / 2;
        }
        // um texto de drama por vez: o novo substitui o anterior
        if (this.dramaHolder) {
            this.scene.tweens.killTweensOf(this.dramaHolder.list);
            this.dramaHolder.destroy();
        }
        const holder = this.scene.add.container(0, 0, children).setDepth(9800);
        this.dramaHolder = holder;
        // cabe na faixa que aparece: na quadra grande do celular (`crop`) só ~metade da quadra está na tela e o
        // "GOLPE MÁXIMO N2!" saía cortado nas duas bordas; medido no texto de verdade, com o esticão da entrada (1,12)
        const shown = this.crop ? this.crop.w / CROP_TEXT_SCALE : GAME_W;
        const fit = Math.min(1, (0.9 * shown) / (Math.max(t.width, 1) * 1.12));
        this.pin(holder, GAME_W / 2, GAME_H * 0.17, fit);
        // entra esticado na horizontal e "assenta"
        this.scene.tweens.add({ targets: t, scaleX: 1.12, scaleY: 1, duration: 240, ease: 'Back.easeOut' });
        this.scene.tweens.add({ targets: t, scaleX: 1, delay: 240, duration: 280, ease: 'Sine.easeInOut' });
        this.dramaTextUntil = now + fadeAt + 330;
        this.scene.tweens.add({
            targets: children,
            alpha: 0,
            delay: fadeAt,
            duration: 330,
            onComplete: () => holder.destroy(),
        });
        // o alto do nome e a base da linha de baixo, em px da tela (o cut-in de dupla encosta nelas)
        const k = fit * (this.crop ? CROP_TEXT_SCALE : 1);
        return { top: GAME_H * 0.17 - above * k, bottom: GAME_H * 0.17 + below * k };
    }
}

/** As peças de um letreiro do N1/N2 (`Cinematics.maxTag`), feitas uma vez e escondidas até o uso. */
interface TagKit {
    holder: Phaser.GameObjects.Container;
    inner: Phaser.GameObjects.Container;
    band: Phaser.GameObjects.Graphics;
    frame: Phaser.GameObjects.Graphics;
    chip: Phaser.GameObjects.Graphics;
    plate: Phaser.GameObjects.Graphics;
    img: Phaser.GameObjects.Image;
    /** O nome do golpe: o grande (N2, bicuda) e o menor (N1). */
    big: Phaser.GameObjects.Text;
    small: Phaser.GameObjects.Text;
    tag: Phaser.GameObjects.Text;
    note: Phaser.GameObjects.Text;
    who: Phaser.GameObjects.Text;
}

function makeTagKit(scene: Phaser.Scene): TagKit {
    const text = (px: number, stroke = 0) =>
        scene.add
            .text(0, 0, '', {
                fontFamily: 'Galmuri11, monospace',
                fontSize: `${px}px`,
                fontStyle: 'bold',
                color: '#ffffff',
                ...(stroke ? { stroke: '#0d1024', strokeThickness: stroke } : {}),
                resolution: 2,
            })
            .setOrigin(0, 0.5);
    const [band, frame, chip, plate] = [0, 1, 2, 3].map(() => scene.add.graphics());
    const img = scene.add.image(0, 0, '__DEFAULT').setVisible(false);
    const kit = { band, frame, chip, plate, img, big: text(40, 7), small: text(34, 7), tag: text(21) };
    const note = text(21, 5);
    const who = text(21);
    const inner = scene.add
        .container(0, 0, [band, frame, img, kit.big, kit.small, chip, kit.tag, note, plate, who])
        .setRotation(-0.08);
    const holder = scene.add.container(0, 0, [inner]).setVisible(false);
    return { ...kit, note, who, inner, holder };
}
