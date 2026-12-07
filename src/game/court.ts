import type Phaser from 'phaser';
import { FUTSAL_5 } from '../engine/config';
import { natalOn, neonOn } from '../ui/tema';
import { type CourtTheme, drawFloor, WOOD } from './court-themes';

export const PPM = 22; // pixels por metro
export const MARGIN = 44;
export const { length: L, width: W, goalWidth: GW } = FUTSAL_5.pitch;
export const GAME_W = L * PPM + MARGIN * 2;
export const GAME_H = W * PPM + MARGIN * 2;

export const toPx = (x: number, y: number) => ({ x: MARGIN + x * PPM, y: MARGIN + y * PPM });

/**
 * Quadra da partida: o Graphics (~26 mil comandos) vira textura uma vez e entra como imagem; desenhado direto, o
 * Phaser refazia a malha dele em todo quadro (~30% da thread com CPU 4x). A textura tem `res` px por px do jogo
 * (`courtRes`: o dobro no mínimo, pros zooms dos lances, até 1.6, continuarem nítidos; 3 com o canvas a 3). `decor`
 * desenha por cima, na mesma textura, o que é fixo na quadra (faixa da torcida, placas: `drawBanner`, `drawBoards`).
 */
export function drawCourt(
    scene: Phaser.Scene,
    theme: CourtTheme = WOOD,
    res = 2,
    neon = neonOn,
    decor?: (g: Phaser.GameObjects.Graphics) => void,
) {
    const key = 'court-baked';
    const bake = () => {
        const g = courtGraphics(scene, theme, neon);
        // o pano da faixa e as placas (`decor`) por cima, na mesma textura: Graphics à parte refaziam a malha em todo quadro
        decor?.(g);
        g.setScale(res);
        if (scene.textures.exists(key)) scene.textures.remove(key);
        scene.textures
            .addDynamicTexture(key, GAME_W * res, GAME_H * res)
            ?.draw(g)
            .render();
        g.destroy();
    };
    bake();
    const img = scene.add
        .image(0, 0, key)
        .setOrigin(0)
        .setScale(1 / res)
        .setDepth(-1000);
    // o contexto WebGL perdido (celular em segundo plano, memória) apaga a textura desenhada: refaz quando ele volta
    const renderer = scene.renderer;
    const restore = () => {
        bake();
        img.setTexture(key);
    };
    renderer.on('restorewebgl', restore);
    // a cena acabando ou a quadra refeita em outra resolução
    img.once('destroy', () => renderer.off('restorewebgl', restore));
    return img;
}

/** Resolução da textura da quadra pra um canvas com `res` px por px do jogo (2 no mínimo; inteira). */
export const courtRes = (res: number) => Math.max(2, Math.ceil(res - 0.05));

/**
 * Quadra de futsal com a bola no círculo central (a pokébola como símbolo saiu, brand guide): madeira por padrão,
 * ou a do ginásio (`COURTS` em court-themes.ts). Um Graphics só (o lab de quadras tira foto dele; a partida usa
 * `drawCourt`).
 */
export function courtGraphics(scene: Phaser.Scene, theme: CourtTheme = WOOD, neon = neonOn) {
    const g = scene.add.graphics();
    const tl = toPx(0, 0);
    const box = { x: tl.x - 14, y: tl.y - 14, w: L * PPM + 28, h: W * PPM + 28 };
    g.fillStyle(theme.surround, 1).fillRect(0, 0, GAME_W, GAME_H);
    if (theme.rim === undefined) drawFloor(g, theme.floor, box);
    else {
        g.fillStyle(theme.rim, 1).fillRect(box.x, box.y, box.w, box.h);
        drawFloor(g, theme.floor, { x: tl.x, y: tl.y, w: L * PPM, h: W * PPM });
    }
    theme.decor?.(g, box, { w: GAME_W, h: GAME_H });
    if (neon) neonTubes(g, box);
    if (natalOn) natalLights(g, box);
    g.fillStyle(theme.area, theme.areaAlpha);
    areaPath(g, 0, true);
    areaPath(g, 1, true);

    g.lineStyle(2, 0xffffff, 0.95);
    g.strokeRect(tl.x, tl.y, L * PPM, W * PPM);
    const mid = toPx(L / 2, W / 2);
    g.lineBetween(mid.x, tl.y, mid.x, tl.y + W * PPM);
    g.strokeCircle(mid.x, mid.y, 3 * PPM);
    // a bola de futsal pintada no meio: disco claro, o pentágono do centro e as 5 costuras
    const R = 2.2 * PPM;
    const vx = (i: number, r: number) => mid.x + r * Math.sin((i * 2 * Math.PI) / 5);
    const vy = (i: number, r: number) => mid.y - r * Math.cos((i * 2 * Math.PI) / 5);
    g.fillStyle(0xffffff, 0.35).fillCircle(mid.x, mid.y, R);
    g.fillStyle(0x0e1430, 0.4).beginPath();
    for (let i = 0; i < 5; i++) g[i ? 'lineTo' : 'moveTo'](vx(i, 0.42 * R), vy(i, 0.42 * R));
    g.closePath().fillPath();
    g.lineStyle(2, 0x0e1430, 0.4);
    for (let i = 0; i < 5; i++) g.lineBetween(vx(i, 0.42 * R), vy(i, 0.42 * R), vx(i, R), vy(i, R));
    g.lineStyle(2, 0xffffff, 0.95).strokeCircle(mid.x, mid.y, R);

    g.lineStyle(2, 0xffffff, 0.95);
    areaPath(g, 0, false);
    areaPath(g, 1, false);
    for (const side of [0, 1]) {
        const p1 = toPx(side === 0 ? 6 : L - 6, W / 2);
        const p2 = toPx(side === 0 ? 10 : L - 10, W / 2);
        g.fillStyle(0xffffff, 1).fillCircle(p1.x, p1.y, 2.5).fillCircle(p2.x, p2.y, 2.5);
        const top = toPx(side === 0 ? -1 : L, W / 2 - GW / 2);
        g.fillStyle(0xffffff, 0.25).fillRect(top.x, top.y, PPM, GW * PPM);
        g.lineStyle(1, 0xffffff, 0.5);
        for (let i = 1; i < 6; i++) {
            g.lineBetween(top.x, top.y + (i * GW * PPM) / 6, top.x + PPM, top.y + (i * GW * PPM) / 6);
        }
        g.lineStyle(3, 0xffffff, 1).strokeRect(top.x, top.y, PPM, GW * PPM);
    }
    return g;
}

/**
 * Noite Neon (ui/tema.ts): tubo de neon em volta do piso, rosa nas laterais e azul nos fundos. Fica na
 * borda do piso (a borda do canvas some no zoom da câmera) e é assado junto com a textura, sem custo por quadro.
 */
function neonTubes(g: Phaser.GameObjects.Graphics, b: { x: number; y: number; w: number; h: number }) {
    const r = b.x + b.w;
    const d = b.y + b.h;
    for (const [w, a] of [
        [16, 0.22],
        [9, 0.45],
        [4, 1],
    ] as const) {
        const core = w === 4;
        g.lineStyle(w, core ? 0xffc4e6 : 0xff4fa0, a);
        g.lineBetween(b.x, b.y, r, b.y).lineBetween(b.x, d, r, d);
        g.lineStyle(w, core ? 0xd2f6ff : 0x3fd0ff, a);
        g.lineBetween(b.x, b.y + 6, b.x, d - 6).lineBetween(r, b.y + 6, r, d - 6);
    }
}

/**
 * Natal (ui/tema.ts): cordão de pisca-pisca em volta do piso, no alambrado (fio escuro e lâmpadas de pixel nas 4 cores
 * da marca, com um halo). Assado junto com a textura da quadra: parado e sem custo por quadro.
 */
function natalLights(g: Phaser.GameObjects.Graphics, b: { x: number; y: number; w: number; h: number }) {
    const COLORS = [0xe8423f, 0xffcb05, 0x58c26b, 0x3a7bd5];
    const o = 7; // o fio passa 7 px pra fora do piso
    const x0 = b.x - o;
    const y0 = b.y - o;
    const x1 = b.x + b.w + o;
    const y1 = b.y + b.h + o;
    g.lineStyle(2, 0x05081a, 0.9).strokeRect(x0, y0, x1 - x0, y1 - y0);
    const step = 22;
    const bulb = (x: number, y: number, k: number) => {
        const c = COLORS[k % COLORS.length];
        g.fillStyle(c, 0.3).fillRect(x - 6, y - 6, 12, 12);
        g.fillStyle(0x05081a, 1).fillRect(x - 2, y - 5, 4, 2);
        g.fillStyle(c, 1).fillRect(x - 3, y - 3, 6, 6);
        g.fillStyle(0xffffff, 0.75).fillRect(x - 2, y - 2, 2, 2);
    };
    let k = 0;
    for (let x = x0 + step / 2; x < x1; x += step, k++) {
        bulb(x, y0, k);
        bulb(x, y1, k + 2);
    }
    k = 0;
    for (let y = y0 + step; y < y1 - step / 2; y += step, k++) {
        bulb(x0, y, k + 1);
        bulb(x1, y, k + 3);
    }
}

type Paint = (g: Phaser.GameObjects.Graphics) => void;

/**
 * Faixa da torcida (pano com dois paus) na beira de cima da quadra, no meio da metade do time (o time 0 defende a
 * esquerda). Grande o bastante pra ler a 390 px: ocupa a margem e a sobra do piso, sem passar da linha lateral. Cria o
 * texto e devolve o desenho do pano, que vai na textura da quadra (`drawCourt`, `decor`).
 */
export function drawBanner(scene: Phaser.Scene, team: 0 | 1, text: string, color: number, ink: number): Paint {
    const h = 34;
    const y = 8;
    const half = (L * PPM) / 2;
    const label = scene.add
        .text(0, 0, text, {
            fontFamily: 'Galmuri11, monospace',
            fontSize: '30px',
            color: `#${ink.toString(16).padStart(6, '0')}`,
            resolution: 3,
        })
        .setOrigin(0.5)
        .setDepth(-998);
    const w = Math.min(half - 20, label.width + 28);
    label.setScale(Math.min(1, (w - 16) / label.width));
    const x = MARGIN + team * half + (half - w) / 2;
    label.setPosition(x + w / 2, y + h / 2 + 1);
    return (g) => {
        g.fillStyle(0x2b1a0e, 1)
            .fillRect(x - 4, y - 3, 4, h + 8)
            .fillRect(x + w, y - 3, 4, h + 8);
        // pano: bordas em onda e dobras
        const n = 14;
        // fillPoints só lê x e y (o tipo pede Vector2)
        type Pts = Phaser.Math.Vector2[];
        const pts: { x: number; y: number }[] = [];
        for (let i = 0; i <= n; i++) pts.push({ x: x + (i * w) / n, y: y + Math.sin(i * 0.9 + team * 2) * 1.6 });
        for (let i = n; i >= 0; i--)
            pts.push({ x: x + (i * w) / n, y: y + h + Math.sin(i * 0.9 + team * 2 + 1) * 1.6 });
        g.fillStyle(0x000000, 0.35).fillPoints(pts.map((p) => ({ x: p.x, y: p.y + 3 })) as Pts, true);
        g.fillStyle(color, 1).fillPoints(pts as Pts, true);
        for (let i = 1; i < 6; i++) g.fillStyle(0x000000, 0.1).fillRect(x + (i * w) / 6 - 3, y, 6, h);
    };
}

/**
 * Placas de patrocínio (Patrocínios da copa, src/engine/sponsors.ts) na beira de cima da metade do rival (na Copa o
 * rival não tem faixa): cor da marca, nome curto em branco e um brilho de LED. Ficam embaixo dos jogadores. Cria os
 * nomes e devolve o desenho das placas, que vai na textura da quadra (`drawCourt`, `decor`).
 */
export function drawBoards(scene: Phaser.Scene, boards: readonly { text: string; color: number }[]): Paint {
    const h = 34;
    const y = 8;
    const half = (L * PPM) / 2;
    const gap = 10;
    const w = Math.min(200, (half - 20 - gap * (boards.length - 1)) / boards.length);
    const x0 = MARGIN + half + (half - (w * boards.length + gap * (boards.length - 1))) / 2;
    boards.forEach((b, i) => {
        const x = x0 + i * (w + gap);
        const label = scene.add
            .text(x + w / 2, y + h / 2 + 1, b.text, {
                fontFamily: 'Galmuri11, monospace',
                fontSize: '24px',
                fontStyle: 'bold italic',
                color: '#ffffff',
                resolution: 3,
            })
            .setOrigin(0.5)
            .setDepth(-998);
        label.setScale(Math.min(1, (w - 12) / label.width));
    });
    return (g) =>
        boards.forEach((b, i) => {
            const x = x0 + i * (w + gap);
            g.fillStyle(0x000000, 0.4).fillRect(x, y + 3, w, h);
            g.fillStyle(b.color, 1).fillRect(x, y, w, h);
            g.fillStyle(0xffffff, 0.2).fillRect(x, y, w, 5);
            g.fillStyle(0x000000, 0.2).fillRect(x, y + h - 5, w, 5);
        });
}

/** Área do futsal: dois quartos de círculo de 6 m a partir das traves, unidos por um segmento. */
function areaPath(g: Phaser.GameObjects.Graphics, side: 0 | 1, fill: boolean) {
    const r = 6 * PPM;
    const postTop = toPx(side === 0 ? 0 : L, W / 2 - GW / 2);
    const postBot = toPx(side === 0 ? 0 : L, W / 2 + GW / 2);
    g.beginPath();
    g.moveTo(postTop.x, postTop.y - r);
    if (side === 0) {
        g.arc(postTop.x, postTop.y, r, -Math.PI / 2, 0, false);
        g.lineTo(postBot.x + r, postBot.y);
        g.arc(postBot.x, postBot.y, r, 0, Math.PI / 2, false);
    } else {
        g.arc(postTop.x, postTop.y, r, -Math.PI / 2, -Math.PI, true);
        g.lineTo(postBot.x - r, postBot.y);
        g.arc(postBot.x, postBot.y, r, Math.PI, Math.PI / 2, true);
    }
    if (fill) {
        g.lineTo(postBot.x, postBot.y + r);
        g.closePath();
        g.fillPath();
    } else {
        g.strokePath();
    }
}

/** Textura da bola de futsal (gerada uma vez). */
export function ensureBallTexture(scene: Phaser.Scene) {
    if (scene.textures.exists('ball')) return;
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    const r = 8;
    g.fillStyle(0xffffff, 1).fillCircle(r + 1, r + 1, r);
    g.fillStyle(0x1d1d1d, 1);
    // pentágono central + "gomos" nas bordas
    const cx = r + 1;
    const cy = r + 1;
    const pent = Array.from({ length: 5 }, (_, i) => {
        const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
        return { x: cx + Math.cos(a) * 3.2, y: cy + Math.sin(a) * 3.2 };
    });
    g.fillPoints(pent as Phaser.Math.Vector2[], true);
    for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + Math.PI / 5 + (i * 2 * Math.PI) / 5;
        g.fillCircle(cx + Math.cos(a) * 7.2, cy + Math.sin(a) * 7.2, 1.8);
    }
    g.lineStyle(1.5, 0x222222, 1).strokeCircle(cx, cy, r);
    g.generateTexture('ball', r * 2 + 2, r * 2 + 2);
    g.destroy();
}

/**
 * A rede do gol `side` (0 = o da esquerda) estufando com a bola que entrou na altura `yPx` (px da tela): o fundo vai pra
 * fora (até 0,9 m: cabe na beira da quadra) e os fios abrem em volta de onde a bola bateu, tremendo até parar (`ms`).
 * Desenhada por cima da rede pintada, embaixo dos Pokémon. "Reduzir movimento": estufa uma vez e volta, sem tremer.
 */
export function netRipple(scene: Phaser.Scene, side: 0 | 1, yPx: number, color: number, reduce: boolean, ms = 1500) {
    const g = scene.add.graphics().setDepth(0);
    const out = side === 0 ? -1 : 1;
    const x0 = toPx(side === 0 ? 0 : L, 0).x;
    const top = toPx(0, W / 2 - GW / 2).y;
    const h = GW * PPM;
    const hit = Math.min(1, Math.max(0, (yPx - top) / h));
    // o tanto que cada ponto da rede anda: 0 nas traves e na linha do gol, o máximo onde a bola bateu
    const near = (f: number) => Math.sin(Math.PI * f) * (0.35 + 0.65 * Math.exp(-((f - hit) * (f - hit)) / 0.06));
    const draw = (t: number) => {
        // estufa na hora e vai murchando, tremendo (sec = segundos)
        const sec = (t * ms) / 1000;
        const amp = (reduce ? 1 : Math.exp(-1.4 * sec) * (0.75 + 0.25 * Math.cos(20 * sec))) * (1 - t) * 0.9 * PPM;
        // o ponto (d = 0 na linha do gol, 1 no fundo; f = 0 numa trave, 1 na outra)
        const at = (d: number, f: number) => ({
            x: x0 + out * d * (PPM + amp * near(f)),
            y: top + f * h + Math.sign(f - hit) * amp * 0.3 * Math.sin(Math.PI * d) * near(f),
        });
        const line = (pts: { x: number; y: number }[]) => {
            g.beginPath().moveTo(pts[0].x, pts[0].y);
            for (const p of pts.slice(1)) g.lineTo(p.x, p.y);
            g.strokePath();
        };
        const alpha = 0.95 * (1 - t * 0.5);
        g.clear();
        g.lineStyle(2.5, 0xffffff, alpha);
        for (let i = 0; i <= 6; i++) line(Array.from({ length: 7 }, (_, j) => at(j / 6, i / 6)));
        for (const d of [1 / 3, 2 / 3, 1]) {
            g.lineStyle(d === 1 ? 4 : 2.5, d === 1 ? color : 0xffffff, alpha);
            line(Array.from({ length: 13 }, (_, j) => at(d, j / 12)));
        }
    };
    scene.tweens.addCounter({
        from: 0,
        to: 1,
        duration: ms,
        onUpdate: (tw) => draw(tw.getValue() ?? 1),
        onComplete: () => g.destroy(),
    });
}

/** A trave tremendo: quanto dura (ms) e o deslocamento máximo (px). */
export const POST_SHAKE = { ms: 650, px: 5, hz: 7 } as const;

/** Deslocamento da trave (px, pra fora do gol) `ms` depois da bolada: balança e amortece até parar. */
export function postShakeAt(ms: number): number {
    if (ms < 0 || ms >= POST_SHAKE.ms) return 0;
    const sec = ms / 1000;
    return POST_SHAKE.px * Math.sin(2 * Math.PI * POST_SHAKE.hz * sec) * (1 - ms / POST_SHAKE.ms) ** 1.5;
}

/**
 * A bola na trave do gol `side` (0 = o da esquerda), na altura `yPx`: a armação (traves e rede de lado) balança pra
 * frente e pra trás e amortece, mais perto da trave que levou a bolada. Por cima da pintada, embaixo dos Pokémon.
 * "Reduzir movimento": nada.
 */
export function postShake(scene: Phaser.Scene, side: 0 | 1, yPx: number, reduce: boolean) {
    if (reduce) return;
    const g = scene.add.graphics().setDepth(0);
    const out = side === 0 ? -1 : 1;
    const x0 = toPx(side === 0 ? 0 : L, 0).x;
    const top = toPx(0, W / 2 - GW / 2).y;
    const h = GW * PPM;
    // 0 = trave de cima, 1 = a de baixo: a que levou a bolada balança inteira, a outra quase nada
    const hit = Math.min(1, Math.max(0, (yPx - top) / h));
    scene.tweens.addCounter({
        from: 0,
        to: POST_SHAKE.ms,
        duration: POST_SHAKE.ms,
        onUpdate: (tw) => {
            const d = postShakeAt(tw.getValue() ?? 0);
            const at = (f: number) => d * (0.25 + 0.75 * (1 - Math.abs(f - hit)));
            const a = at(0);
            const b = at(1);
            g.clear().lineStyle(4, 0xffffff, 1);
            // linha do gol (o travessão visto de cima) e as duas redes de lado, até o fundo
            g.lineBetween(x0 + out * a, top - a * 0.3, x0 + out * b, top + h + b * 0.3);
            g.lineBetween(x0 + out * a, top - a * 0.3, x0 + out * (PPM + a * 0.5), top);
            g.lineBetween(x0 + out * b, top + h + b * 0.3, x0 + out * (PPM + b * 0.5), top + h);
        },
        onComplete: () => g.destroy(),
    });
}
