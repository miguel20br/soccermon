// Trailer da 0.11.0 em 2.5D (cena.html): quadra em perspectiva no estilo Mode 7 (o piso desenhado linha a linha),
// sprites da quadra em pé como placas que crescem com a profundidade e câmera de cinema (corre, chega perto, sobe).
// Tudo sai de `draw(t)`, sem relógio, pra gravar quadro a quadro. Pixel em 270x480 ampliado 4x sem suavizar; retrato,
// estrelas, cartas e textos por cima em 1080x1920.
import { gorroQuadra } from '../../src/game/gorro-quadra';
import { gorroRects } from '../../src/ui/ambientes/gorro-pixel';

const LW = 270;
const LH = 480;
const K = 4;
const OW = LW * K;
const OH = LH * K;
export const DURATION = 23;

// ------------------------------------------------------------------ mídia
type Frame = { x: number; y: number; w: number; h: number };
type Sheet = { img: HTMLImageElement; frames: Record<string, Frame>; n: Record<string, number> };
const sheets = new Map<number, Sheet>();
const imgs = new Map<string, HTMLImageElement>();
// biome-ignore lint/suspicious/noExplicitAny: o JSON do gorro (gorro-quadra.ts)
let gorroData: any;

const loadImg = (src: string) =>
    new Promise<HTMLImageElement>((ok, err) => {
        const i = new Image();
        i.onload = () => ok(i);
        i.onerror = err;
        i.src = src;
    });

async function loadSheet(id: number) {
    const [json, img] = await Promise.all([
        fetch(`/assets/field/${id}.json`).then((r) => r.json()),
        loadImg(`/assets/field/${id}.png`),
    ]);
    const frames: Sheet['frames'] = {};
    const n: Sheet['n'] = {};
    for (const [k, v] of Object.entries(json.frames as Record<string, { frame: Frame }>)) {
        frames[k] = v.frame;
        const [a, r] = k.split('/');
        n[`${a}/${r}`] = (n[`${a}/${r}`] ?? 0) + 1;
    }
    sheets.set(id, { img, frames, n });
}

// ------------------------------------------------------------------ utilidades
const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
const ease = (u: number) => (u < 0.5 ? 4 * u * u * u : 1 - (-2 * u + 2) ** 3 / 2);
const easeOut = (u: number) => 1 - (1 - u) ** 3;
const backOut = (u: number) => 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2;
/** Pseudoaleatório fixo por índice (a cena repete igual em toda gravação). */
const rnd = (i: number) => {
    const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
};
/** Trecho [a, b] da linha do tempo como 0..1. */
const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));

const lo = document.createElement('canvas');
lo.width = LW;
lo.height = LH;
const L = lo.getContext('2d', { willReadFrequently: true })!;
const out = document.getElementById('c') as HTMLCanvasElement;
const O = out.getContext('2d')!;

// ------------------------------------------------------------------ o mundo (x pros lados, y pra cima, z pra frente)
const COURT = { x0: -80, x1: 80, z0: 0, z1: 240 };
const WALL_Z = 240;
const WALL_H = 70;
const DOOR = { x: 50, w: 26, h: 42 };
const GOAL = { x: 0, w: 40, h: 22 };
// textura do piso: 2 texels por unidade
const TX = 2;
const floorTex = document.createElement('canvas');
floorTex.width = (COURT.x1 - COURT.x0) * TX;
floorTex.height = (COURT.z1 - COURT.z0) * TX;
let floorPx: Uint8ClampedArray;
const wallTex = document.createElement('canvas');
wallTex.width = (COURT.x1 - COURT.x0) * TX;
wallTex.height = WALL_H * TX;

function buildTextures() {
    const g = floorTex.getContext('2d')!;
    const W = floorTex.width;
    const H = floorTex.height;
    // tábuas na direção da câmera (somem no horizonte)
    for (let x = 0; x < W; x += 10) {
        g.fillStyle = (x / 10) % 2 ? '#d29a60' : '#c48853';
        g.fillRect(x, 0, 10, H);
    }
    for (let z = 0; z < H; z += 46)
        for (let x = 0; x < W; x += 10) {
            g.fillStyle = '#b07a48';
            g.fillRect(x, z + ((x / 10) % 3) * 15, 10, 1);
        }
    const X = (x: number) => (x - COURT.x0) * TX;
    const Z = (z: number) => (COURT.z1 - z) * TX; // z1 (o fundo) em cima da textura
    g.strokeStyle = '#fff';
    g.lineWidth = 2;
    // linhas: laterais, meio, círculo
    g.strokeRect(X(-70), Z(232), 140 * TX, 224 * TX);
    g.beginPath();
    g.moveTo(X(-70), Z(120));
    g.lineTo(X(70), Z(120));
    g.stroke();
    g.beginPath();
    g.arc(X(0), Z(120), 18 * TX, 0, Math.PI * 2);
    g.stroke();
    // áreas (fundo e frente) em azul
    for (const [z, dir] of [
        [232, 1],
        [8, -1],
    ] as const) {
        g.fillStyle = '#7b86a6';
        g.beginPath();
        g.ellipse(X(0), Z(z), 36 * TX, 30 * TX, 0, dir > 0 ? 0 : Math.PI, dir > 0 ? Math.PI : Math.PI * 2);
        g.fill();
        g.stroke();
    }
    floorPx = g.getImageData(0, 0, W, H).data;

    // muro do ginásio: tijolos, a moldura da porta com a luz atrás e a placa
    const w = wallTex.getContext('2d')!;
    w.fillStyle = '#1c2452';
    w.fillRect(0, 0, wallTex.width, wallTex.height);
    for (let y = 0; y < wallTex.height; y += 8)
        for (let x = (y / 8) % 2 ? 0 : 8; x < wallTex.width; x += 16) {
            w.fillStyle = '#232c60';
            w.fillRect(x, y, 15, 7);
        }
    w.fillStyle = '#141a3c';
    w.fillRect(0, wallTex.height - 10, wallTex.width, 10);
    w.fillStyle = '#0c1028';
    w.fillRect(X(DOOR.x - DOOR.w / 2 - 3), (WALL_H - DOOR.h - 3) * TX, (DOOR.w + 6) * TX, (DOOR.h + 3) * TX);
    w.fillStyle = '#ffe9a8';
    w.fillRect(X(DOOR.x - DOOR.w / 2), (WALL_H - DOOR.h) * TX, DOOR.w * TX, DOOR.h * TX);
    w.fillStyle = '#0c1028';
    w.fillRect(X(DOOR.x - 16), (WALL_H - DOOR.h - 16) * TX, 32 * TX, 11 * TX);
    w.fillStyle = '#ffcb05';
    w.fillRect(X(DOOR.x - 15), (WALL_H - DOOR.h - 15) * TX, 30 * TX, 9 * TX);
    w.fillStyle = '#1c2452';
    w.fillRect(X(DOOR.x - 14), (WALL_H - DOOR.h - 14) * TX, 28 * TX, 7 * TX);
}

// ------------------------------------------------------------------ câmera e projeção
const cam = { x: 0, y: 26, z: 60, f: 300, hor: 150 };
const NEAR = 6;
function proj(x: number, y: number, z: number) {
    const d = z - cam.z;
    const s = cam.f / d;
    return { x: LW / 2 + (x - cam.x) * s, y: cam.hor + (cam.y - y) * s, s, d };
}

const out32 = new ImageData(LW, LH);
function drawFloor() {
    const o = out32.data;
    const W = floorTex.width;
    const H = floorTex.height;
    for (let y = 0; y < LH; y++) {
        const dy = y - cam.hor;
        let i = y * LW * 4;
        if (dy <= 0.5) {
            for (let x = 0; x < LW; x++, i += 4) {
                o[i] = 8;
                o[i + 1] = 10;
                o[i + 2] = 26;
                o[i + 3] = 255;
            }
            continue;
        }
        const d = (cam.y * cam.f) / dy;
        const z = cam.z + d;
        const fog = clamp((d - 120) / 260) * 0.55;
        const tz = Math.floor((COURT.z1 - z) * TX);
        for (let x = 0; x < LW; x++, i += 4) {
            const wx = cam.x + ((x - LW / 2) * d) / cam.f;
            const tx = Math.floor((wx - COURT.x0) * TX);
            let r = 60;
            let g = 40;
            let b = 30;
            if (tx >= 0 && tx < W && tz >= 0 && tz < H) {
                const k = (tz * W + tx) * 4;
                r = floorPx[k];
                g = floorPx[k + 1];
                b = floorPx[k + 2];
            } else if (z < COURT.z1) {
                // fora da quadra: arquibancada escura
                r = 28;
                g = 34;
                b = 74;
            }
            o[i] = lerp(r, 20, fog);
            o[i + 1] = lerp(g, 26, fog);
            o[i + 2] = lerp(b, 60, fog);
            o[i + 3] = 255;
        }
    }
    L.putImageData(out32, 0, 0);
}

function drawWall(t: number) {
    const tl = proj(COURT.x0, WALL_H, WALL_Z);
    const br = proj(COURT.x1, 0, WALL_Z);
    if (tl.d <= NEAR) return;
    L.imageSmoothingEnabled = false;
    L.drawImage(wallTex, tl.x, tl.y, br.x - tl.x, br.y - tl.y);
    L.fillStyle = '#080a1a';
    L.fillRect(0, 0, LW, Math.max(0, Math.ceil(tl.y)));
    // pisca-pisca no alto do muro
    for (let i = 0; i < 40; i++) {
        const p = proj(COURT.x0 + i * 4 + 2, WALL_H - 3 - (i % 2), WALL_Z - 0.5);
        L.fillStyle = ['#f0505a', '#ffcb05', '#5ab0ff'][(i + Math.floor(t * 4)) % 3];
        const r = Math.max(1, p.s * 1.2);
        L.fillRect(p.x - r / 2, p.y - r / 2, r, r);
    }
}

/** Retângulo em pé (de frente pra câmera), com o meio da base em (x, y, z). */
function box(x: number, y: number, z: number, w: number, h: number, c: string) {
    const p = proj(x, y, z);
    if (p.d <= NEAR) return;
    L.fillStyle = c;
    L.fillRect(p.x - (w * p.s) / 2, p.y - h * p.s, w * p.s, h * p.s);
}

function drawGoal() {
    const z = WALL_Z - 2;
    box(GOAL.x, 0, z - 0.5, GOAL.w, GOAL.h, '#c8d0dc');
    const p = proj(GOAL.x - GOAL.w / 2, GOAL.h, z);
    const q = proj(GOAL.x + GOAL.w / 2, 0, z);
    if (p.d <= NEAR) return;
    L.fillStyle = '#9aa4b8';
    for (let x = p.x; x < q.x; x += 3 * p.s) L.fillRect(x, p.y, Math.max(1, 0.5 * p.s), q.y - p.y);
    for (let y = p.y; y < q.y; y += 3 * p.s) L.fillRect(p.x, y, q.x - p.x, Math.max(1, 0.5 * p.s));
    box(GOAL.x - GOAL.w / 2, 0, z, 1.4, GOAL.h, '#fff');
    box(GOAL.x + GOAL.w / 2, 0, z, 1.4, GOAL.h, '#fff');
    box(GOAL.x, GOAL.h - 1.4, z, GOAL.w + 1.4, 1.4, '#fff');
}

/** As folhas da porta: tremem na batida e voam no estouro. */
function drawDoor(t: number, open: number, bang: number) {
    const z = WALL_Z - 0.3;
    const sh = bang * Math.sin(t * 90) * 1.2;
    if (open >= 1) return;
    for (const side of [-1, 1]) {
        const x = DOOR.x + (side * DOOR.w) / 4 + side * open * 60 + sh;
        const zz = z - open * 80;
        const y = open * 20;
        box(x, y, zz, DOOR.w / 2, DOOR.h, '#7a4426');
        box(x, y + 4, zz - 0.1, DOOR.w / 2 - 3, 15, '#8e5530');
        box(x, y + 22, zz - 0.1, DOOR.w / 2 - 3, 15, '#8e5530');
        box(x - side * 4, y + 18, zz - 0.2, 1.4, 3, '#ffcb05');
    }
    if (bang > 0) for (let i = 0; i < 6; i++) box(DOOR.x + sh, 3 + i * 7, z - 0.4, 0.8, 4, '#fff3c0');
}

// ------------------------------------------------------------------ sprites (placas em pé)
type Head = { x: number; y: number; s: number; lv: number };
const heads: Head[] = [];

function sprite(
    id: number,
    anim: string,
    row: number,
    i: number,
    x: number,
    z: number,
    o: { y?: number; gorro?: boolean; lv?: number; shadow?: boolean } = {},
) {
    const p = proj(x, o.y ?? 0, z);
    if (p.d <= NEAR) return;
    const sh = sheets.get(id)!;
    const r = sh.n[`${anim}/${row}`] ? row : 0;
    const n = sh.n[`${anim}/${r}`] ?? 1;
    const k = ((i % n) + n) % n;
    const f = sh.frames[`${anim}/${r}/${k}`];
    // o pé fica ~8 px abaixo do meio do quadro (como na quadra do jogo)
    const fx = p.x - (f.w / 2) * p.s;
    const fy = p.y - (f.h / 2 + 8) * p.s;
    if (o.shadow !== false) {
        const g = proj(x, 0, z);
        L.fillStyle = 'rgb(20 10 30 / 35%)';
        L.beginPath();
        L.ellipse(g.x, g.y, Math.max(2, (f.w / 5) * g.s), Math.max(1, 2.5 * g.s), 0, 0, Math.PI * 2);
        L.fill();
    }
    L.imageSmoothingEnabled = false;
    L.drawImage(sh.img, f.x, f.y, f.w, f.h, fx, fy, f.w * p.s, f.h * p.s);
    if (o.gorro !== false) {
        const gq = gorroQuadra(gorroData, id, anim, r, k);
        if (gq) {
            const { rects } = gorroRects(gq.tipo, gq.flip);
            for (const q of rects) {
                L.fillStyle = q.c;
                L.fillRect(fx + (gq.x + q.x) * p.s, fy + (gq.y + q.y) * p.s, q.w * p.s + 0.5, p.s + 0.5);
            }
        }
    }
    if (o.lv) heads.push({ x: p.x, y: fy + 6 * p.s, s: p.s, lv: o.lv });
}

function ball(x: number, y: number, z: number) {
    const g = proj(x, 0, z);
    if (g.d <= NEAR) return;
    L.fillStyle = 'rgb(20 10 30 / 35%)';
    L.beginPath();
    L.ellipse(g.x, g.y, 2.5 * g.s, 1.2 * g.s, 0, 0, Math.PI * 2);
    L.fill();
    const p = proj(x, y + 3, z);
    L.fillStyle = '#1a1020';
    L.beginPath();
    L.arc(p.x, p.y, 3.2 * p.s, 0, Math.PI * 2);
    L.fill();
    L.fillStyle = '#fff';
    L.beginPath();
    L.arc(p.x, p.y, 2.5 * p.s, 0, Math.PI * 2);
    L.fill();
    L.fillStyle = '#1a1020';
    L.fillRect(p.x - p.s, p.y - p.s, 2 * p.s, 2 * p.s);
}

function present(x: number, y: number, z: number, c: string, open: number) {
    const p = proj(x, y, z);
    if (p.d <= NEAR) return;
    const g = proj(x, 0, z);
    L.fillStyle = 'rgb(20 10 30 / 30%)';
    L.fillRect(g.x - 5 * g.s, g.y - g.s, 10 * g.s, 2 * g.s);
    const s = p.s;
    const X = p.x - 5 * s;
    const Y = p.y - 10 * s;
    L.fillStyle = '#1a1020';
    L.fillRect(X - s, Y - s, 12 * s, 11 * s);
    L.fillStyle = c;
    L.fillRect(X, Y, 10 * s, 9 * s);
    L.fillStyle = '#ffcb05';
    L.fillRect(X + 4 * s, Y, 2 * s, 9 * s);
    L.fillRect(X, Y + 3 * s, 10 * s, 2 * s);
    // tampa (sobe ao abrir)
    const ly = Y - 3 * s - open * 14 * s;
    L.fillStyle = '#1a1020';
    L.fillRect(X - 2 * s, ly - s, 14 * s, 4 * s);
    L.fillStyle = c;
    L.fillRect(X - s, ly, 12 * s, 2 * s);
    L.fillStyle = '#ffcb05';
    L.fillRect(X + 4 * s, ly - 3 * s, 2 * s, 5 * s);
}

// ------------------------------------------------------------------ roteiro (segundos)
const T = {
    goal: 1.62,
    pan: 2.5,
    bang: [3.5, 4.9, 6.1],
    face1: [3.85, 4.75],
    face2: [5.2, 6.0],
    burst: 6.45,
    parts: [
        { name: 'CARTAS DE NATAL', at: 7.0 },
        { name: 'XP DO TREINADOR', at: 9.0 },
        { name: 'PRESENTES', at: 11.0 },
        { name: 'TOCA AQUI', at: 12.8 },
        { name: 'SKYLAB', at: 14.6 },
        { name: 'MANADA DE TAUROS', at: 16.4 },
    ],
    crane: 18.4,
    end: 20.0,
};
const PART_LEN = 1.8;

/** Quem sai pela porta e fica na quadra: id, quando sai, pra onde vai, e a estrela (XP). */
type Cast = { id: number; t0: number; x: number; z: number; lv?: number };
const CARTAS = [25, 4, 7, 1, 133, 39, 52, 35, 37, 16, 19, 79];
const XP = [
    [94, 10],
    [54, 20],
    [26, 30],
    [150, 50],
    [6, 40],
    [9, 20],
    [113, 10],
    [149, 50],
];
const CAST: Cast[] = [
    // cartas de Natal: o time de gorro enche a metade esquerda do fundo
    ...CARTAS.map((id, i) => ({
        id,
        t0: 7.0 + i * 0.1,
        x: -62 + (i % 4) * 14 + rnd(i) * 6,
        z: 150 + Math.floor(i / 4) * 22 + rnd(i + 5) * 8,
    })),
    // XP: correm segurando a estrela do título e enchem a direita
    ...XP.map(([id, lv], i) => ({
        id,
        t0: 9.0 + i * 0.12,
        x: 12 + (i % 4) * 15 + rnd(i + 20) * 5,
        z: 145 + Math.floor(i / 4) * 30 + rnd(i + 25) * 8,
        lv,
    })),
];
const HERD = Array.from({ length: 14 }, (_, i) => ({
    t0: T.parts[5].at - 0.2 + i * 0.09,
    z: 50 + (i % 7) * 12 + rnd(i) * 6,
    stop: -60 + rnd(i + 40) * 120,
}));
const GIFTS = Array.from({ length: 14 }, (_, i) => ({
    x: -62 + (i % 7) * 20 + rnd(i) * 8,
    z: 122 + Math.floor(i / 7) * 26 + rnd(i + 3) * 10,
    t0: T.parts[2].at + i * 0.08,
    c: ['#d6283c', '#2f8a4a', '#5ab0ff', '#b07ce8'][i % 4],
}));

/** Quem anda de `from` pra `to` (x, z) entre t0 e t0+dur; depois fica pulando no lugar. */
function walker(
    id: number,
    t: number,
    t0: number,
    from: [number, number],
    to: [number, number],
    o: { dur?: number; lv?: number } = {},
) {
    const u = t - t0;
    if (u < 0) return;
    const dur = o.dur ?? 1.1;
    const v = clamp(u / dur);
    const x = lerp(from[0], to[0], v);
    const z = lerp(from[1], to[1], v);
    // linha da folha (PMD): 0 baixo (pra câmera), 2 direita, 4 cima, 6 esquerda
    const ang = Math.atan2(to[0] - from[0], -(to[1] - from[1]));
    const row = (Math.round((ang / (Math.PI * 2)) * 8) + 8) % 8;
    if (v < 1) sprite(id, 'Walk', row, Math.floor(u * 16), x, z, { lv: o.lv });
    else sprite(id, 'Hop', 0, Math.floor((u - dur) * 14 + id), x, z, { lv: o.lv });
}

// ------------------------------------------------------------------ texto por cima (1080x1920)
function label(text: string, x: number, y: number, size: number, fill: string, stroke = '#0e1430') {
    O.font = `700 ${size}px Galmuri11`;
    O.textAlign = 'center';
    O.textBaseline = 'middle';
    O.lineJoin = 'round';
    O.lineWidth = size * 0.3;
    O.strokeStyle = stroke;
    O.strokeText(text, x, y + size * 0.12);
    O.strokeText(text, x, y);
    O.fillStyle = fill;
    O.fillText(text, x, y);
}

// ------------------------------------------------------------------ câmera por trecho
function camera(t: number) {
    // 1) atrás do Tauros, baixa, acompanhando o chute
    let x = lerp(-6, 0, seg(t, 0, 1.6));
    let y = 22;
    let z = lerp(55, 80, easeOut(seg(t, 0, 1.6)));
    let hor = 150;
    // 2) corre pra porta
    const p = ease(seg(t, T.pan, T.pan + 0.8));
    x = lerp(x, DOOR.x, p);
    z = lerp(z, 120, p);
    y = lerp(y, 24, p);
    // 3) cada batida chega mais perto
    if (t >= T.bang[0]) z = lerp(120, 150, easeOut(seg(t, T.bang[0], T.bang[0] + 0.3)));
    if (t >= T.bang[1]) z = lerp(150, 178, easeOut(seg(t, T.bang[1], T.bang[1] + 0.3)));
    if (t >= T.bang[2]) z = lerp(178, 196, easeOut(seg(t, T.bang[2], T.bang[2] + 0.3)));
    // 4) estouro: recua e sobe pra ver a quadra
    const back = ease(seg(t, T.burst + 0.1, T.burst + 0.9));
    x = lerp(x, 18, back);
    z = lerp(z, 20, back);
    y = lerp(y, 48, back);
    hor = lerp(hor, 120, back);
    // 5) cada parte puxa a câmera pro canto dela
    const focus = [
        [-32, 75],
        [30, 75],
        [-6, 50],
        [0, 30],
        [-30, 8],
        [0, -15],
    ];
    for (const [i, part] of T.parts.entries()) {
        const u = ease(seg(t, part.at - 0.25, part.at + 0.35));
        if (u <= 0) continue;
        x = lerp(x, focus[i][0], u);
        z = lerp(z, focus[i][1], u);
    }
    // 6) grua: sobe e mostra a quadra cheia
    const c = ease(seg(t, T.crane, T.crane + 1.6));
    x = lerp(x, 0, c);
    z = lerp(z, -70, c);
    y = lerp(y, 160, c);
    hor = lerp(hor, 30, c);
    // tremidas
    let shake = 0;
    if (t >= T.goal && t < T.goal + 0.4) shake = 2.5 * (1 - (t - T.goal) / 0.4);
    for (const [i, bt] of T.bang.entries())
        if (t >= bt && t < bt + 0.35) shake = Math.max(shake, (1 + i) * (1 - (t - bt) / 0.35));
    if (t >= T.burst && t < T.burst + 0.7) shake = Math.max(shake, 4 * (1 - (t - T.burst) / 0.7));
    const herd = seg(t, T.parts[5].at, T.parts[5].at + 1.8);
    if (herd > 0 && herd < 1) shake = Math.max(shake, 1.5 * Math.sin(herd * Math.PI));
    cam.x = x + Math.sin(t * 77) * shake;
    cam.y = y + Math.cos(t * 63) * shake * 0.6;
    cam.z = z;
    cam.hor = hor;
}

// ------------------------------------------------------------------ o quadro
export function draw(t: number) {
    camera(t);
    heads.length = 0;
    drawFloor();
    drawWall(t);
    drawGoal();
    let bang = 0;
    for (const b of T.bang) if (t >= b && t < b + 0.35) bang = 1 - (t - b) / 0.35;
    drawDoor(t, t >= T.burst ? clamp((t - T.burst) / 0.5) : 0, bang);

    // tudo que fica em pé, do fundo pra frente
    const items: { z: number; draw: () => void }[] = [];
    const add = (z: number, draw: () => void) => items.push({ z, draw });

    // o lance: Tauros vem, chuta, comemora, olha pra porta e se assusta
    const tz = lerp(130, 176, easeOut(seg(t, 0, 1.0)));
    const tx = -2;
    add(tz, () => {
        if (t < 1.0) sprite(128, 'Walk', 4, Math.floor(t * 14), tx, tz);
        else if (t < 1.6) sprite(128, 'Shoot', 4, Math.floor((t - 1.0) * 15), tx, tz);
        else if (t < T.pan) sprite(128, 'Hop', 4, Math.floor((t - 1.6) * 12), tx, tz);
        else if (t < T.burst + 0.2) sprite(128, 'Idle', 3, Math.floor(t * 6), tx, tz);
        else if (t < T.parts[5].at) sprite(128, 'Hurt', 0, Math.floor(t * 4), tx, tz);
        else sprite(128, 'Hop', 0, Math.floor(t * 12), tx, tz);
    });
    // bola
    const bu = seg(t, 1.3, 1.58);
    if (t < 1.3) add(184, () => ball(0, 0, 184));
    else if (t < 2.4) {
        const bz = lerp(184, WALL_Z - 3, bu);
        add(bz, () => ball(lerp(0, 6, bu), Math.sin(bu * Math.PI) * 8 + bu * 6, bz));
    }
    // goleiro (Snorlax): vê a bola passar
    add(WALL_Z - 6, () =>
        sprite(143, t > T.goal ? 'Hurt' : 'Idle', 0, Math.floor(t * 6), t > T.goal ? -8 : 6, WALL_Z - 6, {
            gorro: false,
        }),
    );

    const door: [number, number] = [DOOR.x, WALL_Z - 2];
    // as partes da atualização: quem sai pela porta fica na quadra
    for (const c of CAST)
        add(lerp(door[1], c.z, clamp((t - c.t0) / 1.1)), () =>
            walker(c.id, t, c.t0, door, [c.x, c.z], { lv: c.lv }),
        );
    // presentes: caem do alto, quicam, tremem e abrem
    for (const g of GIFTS) {
        const u = t - g.t0;
        if (u < 0) continue;
        const y =
            u < 0.5 ? 120 * (1 - u / 0.5) ** 2 : Math.abs(Math.sin((u - 0.5) * 9)) * 8 * Math.max(0, 1 - (u - 0.5) / 0.5);
        const shake = u > 1.0 && u < 1.4 ? Math.sin(u * 80) * 1.2 : 0;
        const op = clamp((u - 1.4) / 0.25);
        add(g.z, () => present(g.x + shake, y, g.z, g.c, op));
    }
    // toca aqui: Nidorino e Nidorina correm um pro outro e batem a mão
    const toca = T.parts[3].at;
    add(88, () => walker(33, t, toca - 0.2, [-60, 88], [-9, 87], { dur: 0.7 }));
    add(88, () => walker(30, t, toca - 0.2, [60, 88], [9, 89], { dur: 0.7 }));
    // skylab: Hitmonlee sobe nas costas do Hitmonchan e chuta do alto
    const sky = T.parts[4].at;
    add(82, () => walker(107, t, sky - 0.9, [-90, 82], [-30, 82], { dur: 0.9 }));
    if (t >= sky) {
        const u = t - sky;
        const up = clamp(u / 0.35);
        const y = up < 1 ? Math.sin(up * Math.PI * 0.75) * 16 + up * 10 : 18;
        add(81.9, () =>
            sprite(106, u < 0.5 ? 'Hop' : u < 1.2 ? 'Shoot' : 'Hop', 0, Math.floor(u * 14), lerp(-10, -30, up), 81.9, {
                y,
                shadow: false,
            }),
        );
        if (u > 0.75 && u < 1.6) {
            const v = seg(t, sky + 0.75, sky + 1.2);
            const bz = lerp(82, 55, v);
            add(bz, () => ball(lerp(-30, -10, v), lerp(26, 6, v), bz));
        }
    }
    // a manada atravessa a quadra na frente da câmera
    for (const [i, h] of HERD.entries()) {
        const u = t - h.t0;
        if (u < 0) continue;
        const run = -95 + u * 150;
        const x = Math.min(run, h.stop);
        add(h.z, () =>
            run < h.stop
                ? sprite(128, 'Walk', 2, Math.floor(u * 20 + i), x, h.z)
                : sprite(128, 'Hop', 0, Math.floor(u * 12 + i), x, h.z),
        );
    }
    items.sort((a, b) => b.z - a.z);
    for (const it of items) it.draw();

    // neve depois do estouro (em tela, leve)
    if (t >= T.burst) {
        for (let i = 0; i < 70; i++) {
            const sx = (rnd(i) * LW + Math.sin(t * 2 + i) * 6 + LW) % LW;
            const sy = (rnd(i + 99) * LH + (t - T.burst) * (25 + rnd(i + 7) * 30)) % LH;
            L.fillStyle = i % 5 ? '#fff' : '#cfe6ff';
            L.fillRect(Math.round(sx), Math.round(sy), i % 3 ? 1 : 2, i % 3 ? 1 : 2);
        }
    }

    // ---- ampliar sem suavizar
    O.imageSmoothingEnabled = false;
    O.drawImage(lo, 0, 0, OW, OH);

    // placa "0.11"
    if (t < T.burst + 0.5) {
        const p = proj(DOOR.x + bang * Math.sin(t * 90) * 0.6, WALL_H - DOOR.h - 10.5, WALL_Z - 0.2);
        if (p.d > NEAR) label('0.11', p.x * K, p.y * K, 6.5 * p.s * K, '#ffcb05', '#0c1028');
    }
    // estrelas na mão de quem corre
    O.imageSmoothingEnabled = true;
    for (const h of heads) {
        const img = imgs.get(`lv${h.lv}`)!;
        const w = 22 * h.s * K;
        O.drawImage(img, h.x * K - w / 2, h.y * K - w, w, w);
    }
    // cartas de Natal voando pra câmera (na parte delas)
    for (const [i, key] of ['card0', 'card1', 'card2'].entries()) {
        const u = t - (T.parts[0].at + 0.2 + i * 0.45);
        if (u < 0 || u > 1.3) continue;
        const img = imgs.get(key);
        if (!img) continue;
        const side = i - 1;
        const v = easeOut(clamp(u / 1.3));
        const x = OW / 2 + side * 360 * v;
        const y = 760 + 900 * v ** 1.8 - 200 * Math.sin(v * Math.PI);
        const w = lerp(80, 560, v);
        O.save();
        O.translate(x, y);
        O.rotate(side * 0.12 + side * v * 0.3);
        O.drawImage(img, -w / 2, -w * 0.7, w, (w * img.height) / img.width);
        O.restore();
    }
    // XP: a estrela grande sobe de nível no meio
    {
        const u = t - (T.parts[1].at + 0.4);
        if (u > 0 && u < 1.2) {
            const img = imgs.get(u < 0.5 ? 'lv40' : 'lv50')!;
            const w = 420 * backOut(clamp(u / 0.35)) * (u > 0.5 && u < 0.65 ? 1.15 : 1);
            O.globalAlpha = clamp((1.2 - u) / 0.2);
            O.drawImage(img, OW / 2 - w / 2, 760 - w / 2, w, w);
            O.globalAlpha = 1;
        }
    }
    // toca aqui: o estalo
    {
        const u = t - (T.parts[3].at + 0.5);
        if (u > 0 && u < 0.5) {
            const p = proj(0, 14, 88);
            O.fillStyle = `rgb(255 255 255 / ${1 - u / 0.5})`;
            O.save();
            O.translate(p.x * K, p.y * K);
            for (let k = 0; k < 8; k++) {
                O.rotate(Math.PI / 4);
                O.fillRect(20 + u * 200, -6, 60, 12);
            }
            O.restore();
        }
    }
    // presentes abrindo: brilho
    for (const g of GIFTS) {
        const u = t - g.t0 - 1.4;
        if (u < 0 || u > 0.5) continue;
        const p = proj(g.x, 12, g.z);
        O.fillStyle = `rgb(255 230 120 / ${0.8 * (1 - u / 0.5)})`;
        O.beginPath();
        O.arc(p.x * K, p.y * K, (10 + u * 60) * p.s, 0, Math.PI * 2);
        O.fill();
    }

    // clarões
    const flash = Math.max(
        t >= T.goal && t < T.goal + 0.12 ? 1 - (t - T.goal) / 0.12 : 0,
        t >= T.burst && t < T.burst + 0.3 ? 1 - (t - T.burst) / 0.3 : 0,
    );
    if (flash > 0) {
        O.fillStyle = `rgb(255 255 255 / ${flash * 0.9})`;
        O.fillRect(0, 0, OW, OH);
    }
    // vinheta de cinema
    const vg = O.createRadialGradient(OW / 2, OH / 2, OH * 0.35, OW / 2, OH / 2, OH * 0.75);
    vg.addColorStop(0, 'rgb(0 0 0 / 0)');
    vg.addColorStop(1, 'rgb(0 0 0 / 55%)');
    O.fillStyle = vg;
    O.fillRect(0, 0, OW, OH);

    // BAM nas batidas
    for (const [i, b] of T.bang.entries()) {
        const u = t - b;
        if (u < 0 || u > 0.35) continue;
        O.save();
        O.translate(OW / 2 + (i - 1) * 220, 1300 - i * 60);
        O.rotate((i - 1) * 0.12);
        const sc = 1 + 0.3 * (1 - u / 0.35);
        O.scale(sc, sc);
        label('BAM!', 0, 0, 120 + i * 40, '#fff');
        O.restore();
    }
    // a cara do Tauros entre as batidas
    face(t);
    // o nome de cada parte, grande na frente
    for (const part of T.parts) {
        const u = t - part.at;
        if (u < 0 || u > PART_LEN) continue;
        const inn = backOut(clamp(u / 0.3));
        O.save();
        O.globalAlpha = clamp((PART_LEN - u) / 0.25);
        O.translate(OW / 2 + (1 - inn) * -700, 1560);
        O.rotate(-0.05);
        O.fillStyle = '#0e1430';
        O.fillRect(-560, -95, 1120, 190);
        O.fillStyle = '#ffcb05';
        O.fillRect(-560, 80, 1120, 15);
        label(part.name, 0, 0, part.name.length > 12 ? 88 : 110, '#fff');
        O.restore();
    }
    if (t >= T.end) endCard(t - T.end);
}

/** Close na cara do Tauros (retrato PMD): susto na 1ª batida, choro na 2ª. */
function face(t: number) {
    for (const [a, b, key] of [
        [T.face1[0], T.face1[1], 'face-surprised'],
        [T.face2[0], T.face2[1], 'face-teary'],
    ] as const) {
        if (t < a || t >= b) continue;
        const u = t - a;
        const img = imgs.get(key)!;
        // fundo: linhas de velocidade
        O.fillStyle = '#0e1430';
        O.fillRect(0, 0, OW, OH);
        O.save();
        O.translate(OW / 2, OH / 2);
        O.fillStyle = 'rgb(255 255 255 / 10%)';
        for (let k = 0; k < 36; k++) {
            O.rotate((Math.PI * 2) / 36);
            O.fillRect(300 + ((k * 37 + u * 900) % 300), -3, 600, 6);
        }
        O.restore();
        const w = 1000 * lerp(1, 1.08, u / (b - a));
        const sh = u < 0.2 ? Math.sin(u * 120) * 14 * (1 - u / 0.2) : 0;
        const X = OW / 2 - w / 2 + sh;
        const Y = OH / 2 - w / 2 - 80;
        O.imageSmoothingEnabled = false;
        O.drawImage(img, X, Y, w, w);
        // gorro no meio dos chifres
        const { rects, w: gw } = gorroRects('grande', false);
        const px = (w / 40) * 0.9;
        const gx = X + w / 2 - (gw * px) / 2;
        const gy = Y - 6 * px;
        for (const q of rects) {
            O.fillStyle = q.c;
            O.fillRect(gx + q.x * px, gy + q.y * px, q.w * px + 1, px + 1);
        }
        O.strokeStyle = '#0e1430';
        O.lineWidth = 24;
        O.strokeRect(X, Y, w, w);
    }
}

function endCard(u: number) {
    const a = clamp(u / 0.3);
    O.globalAlpha = a;
    const g = O.createRadialGradient(540, 860, 40, 540, 860, 1300);
    g.addColorStop(0, '#2a3a7a');
    g.addColorStop(1, '#070a18');
    O.fillStyle = g;
    O.fillRect(0, 0, OW, OH);
    O.save();
    O.translate(540, 860);
    O.rotate(u * 0.08);
    O.fillStyle = 'rgb(255 255 255 / 7%)';
    for (let k = 0; k < 28; k++) {
        O.rotate((Math.PI * 2) / 28);
        O.beginPath();
        O.moveTo(0, 0);
        O.lineTo(2400, -170);
        O.lineTo(2400, 170);
        O.fill();
    }
    O.restore();
    const logo = imgs.get('logo')!;
    const lw = 860 * lerp(0.8, 1, easeOut(clamp(u / 0.4)));
    O.imageSmoothingEnabled = true;
    O.drawImage(logo, 540 - lw / 2, 600 - (lw * logo.height) / logo.width / 2, lw, (lw * logo.height) / logo.width);
    if (u > 0.45) {
        O.globalAlpha = a * clamp((u - 0.45) / 0.2);
        label('ATUALIZAÇÃO', 540, 1000, 96, '#fff');
        label('DE NATAL', 540, 1120, 96, '#ffcb05');
    }
    if (u > 0.9) {
        O.globalAlpha = a * clamp((u - 0.9) / 0.2);
        label('soccermon.com', 540, 1290, 64, '#fff');
    }
    O.globalAlpha = 1;
}

async function init() {
    await document.fonts.load('700 40px Galmuri11');
    gorroData = await fetch('/assets/field/gorro.json').then((r) => r.json());
    buildTextures();
    const ids = new Set([128, 143, 106, 107, 33, 30, ...CAST.map((c) => c.id)]);
    await Promise.all([...ids].map(loadSheet));
    const named: [string, string][] = [
        ['logo', '/assets/ui/logo.svg'],
        ['face-surprised', '/assets/portraits/128-surprised.png'],
        ['face-teary', '/assets/portraits/128-teary.png'],
        ...[5, 10, 20, 30, 40, 50].map((l) => [`lv${l}`, `./midia/lv${l}.png`] as [string, string]),
        ...['card0', 'card1', 'card2'].map((c) => [c, `./midia/${c}.png`] as [string, string]),
    ];
    await Promise.all(named.map(([k, src]) => loadImg(src).then((i) => imgs.set(k, i)).catch(() => undefined)));
    draw(Number(new URLSearchParams(location.search).get('t')) || 0);
}

// biome-ignore lint/suspicious/noExplicitAny: ponte pro quadros.mjs
(window as any).cena = { draw, DURATION, ready: init() };
