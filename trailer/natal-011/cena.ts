// Trailer da 0.11.0 (cena.html), versão frenética em cima da trilha (scripts/musica/pecas/trailer-011.mjs, 172 BPM):
// vista de cima, sprites da quadra ampliados sem suavizar, corte seco na batida. O Tauros faz o gol, a porta "0.11"
// bate três vezes (com o close na cara dele), estoura e cospe a atualização na quadra: cada parte entra com o nome
// carimbado e fica, até a manada de Tauros atropelar todo mundo. Tudo sai de `draw(t)`, sem relógio.
import { gorroQuadra } from '../../src/game/gorro-quadra';
import { gorroRects } from '../../src/ui/ambientes/gorro-pixel';

const OW = 1080;
const OH = 1920;
const WW = 260; // o mundo, em pixels do sprite
const WH = 480;
const BAR = (60 / 172) * 4;
const BEAT = BAR / 4;
/** Tempo do compasso `b` + `beats` batidas. */
const at = (b: number, beats = 0) => b * BAR + beats * BEAT;
export const DURATION = 19.6;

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
const easeOut = (u: number) => 1 - (1 - u) ** 3;
const backOut = (u: number) => 1 + 2.7 * (u - 1) ** 3 + 1.7 * (u - 1) ** 2;
const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
/** Pseudoaleatório fixo por índice (a cena repete igual em toda gravação). */
const rnd = (i: number) => {
    const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
};

const lo = document.createElement('canvas');
lo.width = WW;
lo.height = WH;
const L = lo.getContext('2d')!;
const out = document.getElementById('c') as HTMLCanvasElement;
const O = out.getContext('2d')!;

// ------------------------------------------------------------------ cenário (coordenadas do mundo = do canvas `lo`)
const DOOR = { x: 206, y: 70 };
const GOAL_X = 110;
const bg = document.createElement('canvas');
bg.width = WW;
bg.height = WH;
function buildStage() {
    const g = bg.getContext('2d')!;
    const r = (x: number, y: number, w: number, h: number, c: string) => {
        g.fillStyle = c;
        g.fillRect(x, y, w, h);
    };
    for (let x = 0; x < WW; x += 8) r(x, 70, 8, WH, (x / 8) % 2 ? '#d29a60' : '#c88d55');
    for (let y = 70; y < WH; y += 23) for (let x = 0; x < WW; x += 8) r(x, y + ((x / 8) % 3) * 7, 8, 1, '#b8814c');
    g.strokeStyle = '#fff';
    g.lineWidth = 2;
    g.strokeRect(14, 71, WW - 28, WH + 20);
    g.beginPath();
    g.moveTo(14, 330);
    g.lineTo(WW - 14, 330);
    g.stroke();
    g.beginPath();
    g.arc(WW / 2, 330, 30, 0, Math.PI * 2);
    g.stroke();
    g.fillStyle = '#7b86a6';
    g.beginPath();
    g.ellipse(GOAL_X, 72, 62, 50, 0, 0, Math.PI);
    g.fill();
    g.stroke();
    // muro, tijolos e rodapé
    r(0, 0, WW, 70, '#1c2452');
    for (let y = 0; y < 60; y += 6) for (let x = (y / 6) % 2 ? 0 : 6; x < WW; x += 12) r(x, y, 11, 5, '#232c60');
    r(0, 60, WW, 10, '#141a3c');
    // gol
    r(GOAL_X - 26, 46, 52, 26, '#e8ecf4');
    for (let x = GOAL_X - 24; x < GOAL_X + 24; x += 4) r(x, 48, 1, 22, '#b8c0d0');
    for (let y = 48; y < 70; y += 4) r(GOAL_X - 24, y, 48, 1, '#b8c0d0');
    r(GOAL_X - 26, 46, 2, 26, '#fff');
    r(GOAL_X + 24, 46, 2, 26, '#fff');
    r(GOAL_X - 26, 46, 52, 2, '#fff');
    // a porta: moldura, luz atrás, placa
    r(DOOR.x - 26, 16, 52, 54, '#0c1028');
    r(DOOR.x - 24, 18, 48, 52, '#ffe9a8');
    r(DOOR.x - 22, 1, 44, 14, '#0c1028');
    r(DOOR.x - 21, 2, 42, 12, '#ffcb05');
    r(DOOR.x - 20, 3, 40, 10, '#1c2452');
}

function rect(x: number, y: number, w: number, h: number, c: string) {
    L.fillStyle = c;
    L.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/** Folhas da porta: tremem e estufam na batida, voam no estouro. */
function door(t: number, open: number, shake: number, bulge: number) {
    if (open >= 1) return;
    const sh = Math.round(Math.sin(t * 90) * shake);
    for (const side of [-1, 1]) {
        const x0 = DOOR.x + (side < 0 ? -24 : 0) + side * open * 260 + sh;
        const y0 = 18 + open * 140 - Math.round(bulge * 2);
        const w = 24 + Math.round(bulge * 2);
        rect(x0 - (side < 0 ? Math.round(bulge * 2) : 0), y0, w, 52, '#7a4426');
        rect(x0 + 2, y0 + 3, w - 4, 21, '#8e5530');
        rect(x0 + 2, y0 + 28, w - 4, 21, '#8e5530');
        rect(x0 + (side < 0 ? w - 5 : 3), y0 + 26, 2, 4, '#ffcb05');
    }
    // luz vazando pelas frestas
    if (shake > 0 || bulge > 0) for (let i = 0; i < 6; i++) rect(DOOR.x - 1 + sh, 20 + i * 8, 2, 5, '#fff3c0');
}

/** Sprite da quadra com o pé em (x, y), `h` de altura no ar e o gorro de Natal no quadro certo. */
function sprite(id: number, anim: string, row: number, i: number, x: number, y: number, h = 0, gorro = true) {
    const s = sheets.get(id)!;
    const r = s.n[`${anim}/${row}`] ? row : 0;
    const n = s.n[`${anim}/${r}`] ?? 1;
    const k = ((i % n) + n) % n;
    const f = s.frames[`${anim}/${r}/${k}`];
    const dx = Math.round(x - f.w / 2);
    const dy = Math.round(y - f.h / 2 - 8 - h);
    L.fillStyle = 'rgb(20 10 30 / 35%)';
    L.beginPath();
    L.ellipse(Math.round(x), Math.round(y) + 2, Math.max(5, f.w / 5) * (1 - clamp(h / 120) * 0.5), 3, 0, 0, Math.PI * 2);
    L.fill();
    L.drawImage(s.img, f.x, f.y, f.w, f.h, dx, dy, f.w, f.h);
    const gq = gorro ? gorroQuadra(gorroData, id, anim, r, k) : null;
    if (gq) {
        const { rects } = gorroRects(gq.tipo, gq.flip);
        for (const q of rects) {
            L.fillStyle = q.c;
            L.fillRect(dx + gq.x + q.x, dy + gq.y + q.y, q.w, 1);
        }
    }
    return { x: Math.round(x), top: dy };
}

function ball(x: number, y: number, h = 0) {
    rect(x - 2, y + 1, 5, 2, 'rgb(20 10 30 / 35%)');
    const X = Math.round(x) - 3;
    const Y = Math.round(y - 6 - h);
    rect(X + 1, Y, 5, 7, '#1a1020');
    rect(X, Y + 1, 7, 5, '#1a1020');
    rect(X + 1, Y + 1, 5, 5, '#fff');
    rect(X + 3, Y + 3, 1, 1, '#1a1020');
    rect(X + 2, Y + 2, 1, 1, '#1a1020');
    rect(X + 4, Y + 4, 1, 1, '#1a1020');
}

function present(x: number, y: number, h: number, c: string, open: number) {
    rect(x - 4, y, 9, 2, 'rgb(20 10 30 / 30%)');
    const X = Math.round(x) - 5;
    const Y = Math.round(y - 10 - h);
    rect(X - 1, Y - 1, 12, 11, '#1a1020');
    rect(X, Y, 10, 9, c);
    rect(X + 4, Y, 2, 9, '#ffcb05');
    rect(X, Y + 3, 10, 2, '#ffcb05');
    const ly = Y - 2 - Math.round(open * 12);
    rect(X - 2, ly - 1, 14, 4, '#1a1020');
    rect(X - 1, ly, 12, 2, c);
    rect(X + 4, ly - 3, 2, 4, '#ffcb05');
}

// ------------------------------------------------------------------ roteiro (na batida da trilha)
// A história: o Tauros sozinho no ginásio no Natal faz o gol e ninguém comemora (o Snorlax dorme, uma palma solitária).
// A porta bate, ele se assusta; ela estoura e a atualização atropela ele de tudo que é jeito. A manada que chega na
// subida de tom é a família dele: cercam ele, ele sorri, todo mundo comemora junto ("E MUITO MAIS!").
const T = {
    kick: at(0, 2.6),
    goal: at(1),
    lonely: at(1, 2),
    clap: at(1, 3),
    bangs: [at(2), at(3), at(4)],
    faces: [
        [at(2, 1.3), at(3), 'face-surprised'],
        [at(3, 1.3), at(4), 'face-teary'],
        [at(10), at(10, 1.5), 'face-joyous'],
    ] as [number, number, string][],
    burst: at(5),
    parts: [
        { name: 'CARTAS DE NATAL', at: at(5), y: 430, rot: -0.07 },
        { name: 'XP DO TREINADOR', at: at(6), y: 640, rot: 0.04 },
        { name: 'PRESENTES', at: at(7), y: 430, rot: 0.05 },
        { name: 'TOCA AQUI!', at: at(7, 3), y: 1380, rot: -0.06 },
        { name: 'SKYLAB', at: at(8, 2), y: 430, rot: 0.07 },
        { name: 'MANADA DE TAUROS', at: at(9), y: 1380, rot: -0.04 },
    ],
    family: at(10),
    more: at(10, 1.5),
    black: at(11),
    logo: at(11, 1),
    hook: [at(11, 1), at(11, 1.75), at(11, 2.5)],
};
const partEnd = (i: number) => (T.parts[i + 1]?.at ?? T.family) - 0.02;

// quem a porta cospe: id, quando, onde cai, e a estrela (XP)
type Cast = { id: number; t0: number; x: number; y: number; lv?: number };
const CARTAS = [25, 4, 7, 1, 133, 39, 52, 35, 37, 16, 19, 79];
const XP: [number, number][] = [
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
    ...CARTAS.map((id, i) => ({
        id,
        t0: T.parts[0].at + 0.05 + i * 0.07,
        x: 40 + (i % 6) * 34 + rnd(i) * 10,
        y: 120 + Math.floor(i / 6) * 50 + rnd(i + 5) * 16,
    })),
    ...XP.map(([id, lv], i) => ({
        id,
        t0: T.parts[1].at + 0.05 + i * 0.09,
        x: 40 + (i % 4) * 56 + rnd(i + 20) * 12,
        y: 230 + Math.floor(i / 4) * 52 + rnd(i + 25) * 12,
        lv,
    })),
];
const GIFTS = Array.from({ length: 16 }, (_, i) => ({
    x: 30 + (i % 8) * 28 + rnd(i) * 8,
    y: 175 + Math.floor(i / 8) * 175 + rnd(i + 3) * 30,
    t0: T.parts[2].at + (i % 8) * 0.045 + Math.floor(i / 8) * 0.18,
    c: ['#d6283c', '#2f8a4a', '#5ab0ff', '#b07ce8'][i % 4],
}));

// o Tauros fugindo do caos: onde ele está em cada trecho (e o presente que cai na cabeça dele)
const HOME = { x: 130, y: 336 };
const PATH: [number, number, number][] = [
    [T.burst + 0.15, GOAL_X - 4, 196],
    [at(6), 92, 262],
    [at(7), 62, 300],
    [at(7, 3), 62, 300],
    [at(8), HOME.x, HOME.y],
];
const HEAD_GIFT = at(7, 1);
const BONK = at(8, 3);
function taurosAt(t: number) {
    if (t < at(0, 2.4)) return { x: GOAL_X - 4, y: lerp(330, 196, easeOut(seg(t, 0, at(0, 2.4)))), anim: 'Walk', row: 4, moving: true };
    if (t < T.burst + 0.15) return { x: GOAL_X - 4, y: 196, anim: '', row: 0, moving: false };
    for (let k = 1; k < PATH.length; k++) {
        const [t0, x0, y0] = PATH[k - 1];
        const [t1, x1, y1] = PATH[k];
        if (t < t1) {
            const v = seg(t, t0, t1);
            const moving = x0 !== x1 || y0 !== y1;
            const ang = Math.atan2(x1 - x0, y1 - y0);
            const row = (Math.round((ang / (Math.PI * 2)) * 8) + 8) % 8;
            return { x: lerp(x0, x1, v), y: lerp(y0, y1, v), anim: 'Walk', row, moving };
        }
    }
    return { x: HOME.x, y: HOME.y, anim: '', row: 0, moving: false };
}

// a família: chega pela esquerda na subida de tom e fecha a roda em volta dele
const HERD = Array.from({ length: 16 }, (_, i) => {
    const a = (i / 16) * Math.PI * 2;
    const r = 30 + (i % 2) * 16;
    return { x: HOME.x + Math.cos(a) * r, y: HOME.y + Math.sin(a) * r * 0.6, d: rnd(i + 9) * 0.3 };
});
const HERD_SPEED = 300;
const herdT0 = (h: (typeof HERD)[number]) => T.parts[5].at + h.d;
/** Quando a família passa por (x, y) correndo: quem está no caminho pula. */
function trampled(x: number, y: number) {
    let best = HERD[0];
    for (const h of HERD) if (Math.abs(h.y - y) < Math.abs(best.y - y)) best = h;
    if (x > best.x) return Number.POSITIVE_INFINITY;
    return herdT0(best) + (x + 60) / HERD_SPEED;
}

/** Arremessado pela porta: voa em arco girando (Hurt), quica e fica pulando; a família passando joga pro alto. */
function launched(t: number, id: number, t0: number, x1: number, y1: number, lv?: number) {
    const u = t - t0;
    if (u < 0) return null;
    const fly = 0.42;
    let x = x1;
    let y = y1;
    let h = 0;
    let anim = 'Hop';
    let i = Math.floor((u - fly) * 14 + id);
    if (u < fly) {
        const v = u / fly;
        x = lerp(DOOR.x, x1, v);
        y = lerp(DOOR.y - 6, y1, v);
        h = Math.sin(v * Math.PI) * (50 + rnd(id) * 30);
        anim = 'Hurt';
        i = Math.floor(u * 20);
    } else if (u < fly + 0.18) {
        h = Math.sin(((u - fly) / 0.18) * Math.PI) * 8;
    }
    const tr = trampled(x1, y1);
    if (t > tr && t < tr + 0.6) {
        h = Math.sin(((t - tr) / 0.6) * Math.PI) * 55;
        anim = 'Hurt';
        i = Math.floor((t - tr) * 20);
    }
    // a festa no fim: todo mundo pulando na batida
    if (t >= T.family) h = Math.abs(Math.sin(((t - T.family) / BEAT) * Math.PI + id)) * 14;
    return { z: y, draw: () => sprite(id, anim, 0, i, x, y, h), lv };
}

// ------------------------------------------------------------------ câmera: um enquadramento por trecho, corte seco
// `rot`: câmera torta; `sway`: ela balança pro outro lado a cada batida; `panels`: a tela em 3 quadrinhos
type View = { x: number; y: number; S: number };
type Shot = View & { t: number; to?: View; rot?: number; sway?: boolean; panels?: View[] };
const SHOTS: Shot[] = [
    { t: 0, x: GOAL_X, y: 250, S: 6.5, to: { x: GOAL_X, y: 175, S: 7 } },
    { t: T.goal, x: GOAL_X, y: 150, S: 7.5, to: { x: GOAL_X, y: 150, S: 8 } },
    { t: T.lonely, x: 130, y: 250, S: 3.6, to: { x: 130, y: 250, S: 3.5 } },
    { t: T.bangs[0], x: DOOR.x, y: 105, S: 7.5, rot: -0.06 },
    { t: T.bangs[1], x: DOOR.x, y: 80, S: 9.5, rot: 0.08 },
    { t: T.bangs[2], x: DOOR.x, y: 62, S: 12, to: { x: DOOR.x, y: 55, S: 14 }, rot: -0.1 },
    { t: T.burst, x: 170, y: 200, S: 6, to: { x: 150, y: 220, S: 5.6 }, sway: true },
    {
        t: T.parts[1].at,
        x: 130,
        y: 260,
        S: 6,
        panels: [
            { x: 52, y: 245, S: 8 },
            { x: 70, y: 275, S: 9 },
            { x: 200, y: 290, S: 8 },
        ],
    },
    { t: T.parts[2].at, x: 130, y: 250, S: 4.6 },
    { t: HEAD_GIFT, x: 62, y: 285, S: 11, to: { x: 62, y: 285, S: 12 }, rot: 0.1 },
    { t: T.parts[3].at, x: 130, y: 330, S: 8, to: { x: 130, y: 325, S: 9 } },
    { t: T.parts[4].at, x: 105, y: 315, S: 7.5, to: { x: 110, y: 320, S: 8.5 }, sway: true },
    { t: T.parts[5].at, x: 95, y: 330, S: 7.5, to: { x: 90, y: 330, S: 8.5 }, sway: true },
    { t: at(9, 2), x: 130, y: 320, S: 4.6, to: { x: 130, y: 320, S: 4.3 } },
    { t: T.more, x: 130, y: 300, S: 3.8, to: { x: 130, y: 300, S: 3.6 } },
];
function shot(t: number) {
    let k = 0;
    for (let i = 0; i < SHOTS.length; i++) if (t >= SHOTS[i].t) k = i;
    const s = SHOTS[k];
    const end = SHOTS[k + 1]?.t ?? DURATION;
    const u = easeOut(seg(t, s.t, end));
    const to = s.to ?? s;
    const beat = Math.floor((t - s.t) / BEAT);
    const rot = (s.rot ?? 0) + (s.sway ? (beat % 2 ? 0.07 : -0.07) : 0);
    return {
        x: lerp(s.x, to.x, u),
        y: lerp(s.y, to.y, u),
        S: lerp(s.S, to.S, u),
        rot,
        panels: s.panels,
        t0: s.t,
    };
}
/** Soco de zoom na batida: cresce 8% no tempo forte e volta em 1/3 de batida. */
function punch(t: number, from: number, to: number) {
    if (t < from || t > to) return 1;
    const b = ((t - from) / BEAT) % 1;
    return 1 + 0.08 * Math.max(0, 1 - b / 0.3);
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
function invert() {
    O.save();
    O.globalCompositeOperation = 'difference';
    O.fillStyle = '#fff';
    O.fillRect(0, 0, OW, OH);
    O.restore();
}
function flash(a: number) {
    O.fillStyle = `rgb(255 255 255 / ${a * 0.85})`;
    O.fillRect(0, 0, OW, OH);
}
function stamp(text: string, u: number, y: number, rot: number, big = false) {
    const v = clamp(u / 0.12);
    const sc = lerp(2.6, 1, easeOut(v)) * (u > 0.12 && u < 0.2 ? 1.06 : 1);
    O.save();
    O.translate(OW / 2 + (u < 0.2 ? Math.sin(u * 120) * 10 : 0), y);
    O.rotate(rot);
    O.scale(sc, sc);
    O.globalAlpha = v;
    const size = big ? 130 : text.length > 12 ? 92 : 120;
    O.font = `700 ${size}px Galmuri11`;
    const w = O.measureText(text).width + 90;
    O.fillStyle = '#0e1430';
    O.fillRect(-w / 2, -size * 0.85, w, size * 1.7);
    O.fillStyle = '#ffcb05';
    O.fillRect(-w / 2, size * 0.85 - 14, w, 14);
    O.fillStyle = '#d6283c';
    O.fillRect(-w / 2, -size * 0.85, w, 14);
    label(text, 0, 0, size, big ? '#ffcb05' : '#fff');
    O.restore();
}

// ------------------------------------------------------------------ o quadro
export function draw(t: number) {
    O.setTransform(1, 0, 0, 1, 0, 0);
    if (t >= T.black) return endCard(t);

    L.imageSmoothingEnabled = false;
    L.drawImage(bg, 0, 0);
    const bang = T.bangs.findIndex((b) => t >= b && t < b + 0.3);
    const bangAmt = bang >= 0 ? 1 - (t - T.bangs[bang]) / 0.3 : 0;
    const roll = seg(t, at(4, 1), T.burst);
    door(t, t >= T.burst ? clamp((t - T.burst) / 0.35) : 0, bangAmt * (1 + bang) + roll * 2.5, roll * 2 + bangAmt);

    const items: { z: number; draw: () => { x: number; top: number } | undefined; lv?: number }[] = [];
    // o Tauros: chuta, comemora sozinho, se assusta, foge do caos levando tudo na cabeça, e a família chega
    const tp = taurosAt(t);
    let hurtH = 0;
    if (t > HEAD_GIFT && t < HEAD_GIFT + 0.4) hurtH = 0;
    if (t > BONK && t < BONK + 0.4) hurtH = Math.sin(((t - BONK) / 0.4) * Math.PI) * 16;
    items.push({
        z: tp.y,
        draw: () => {
            const i = Math.floor(t * 16);
            if (t < at(0, 2.4)) return sprite(128, 'Walk', 4, i, tp.x, tp.y);
            if (t < T.goal + 0.2) return sprite(128, 'Shoot', 4, Math.floor((t - at(0, 2.4)) * 18), tp.x, tp.y);
            if (t < T.bangs[0]) return sprite(128, 'Hop', 4, Math.floor((t - T.goal) * 14), tp.x, tp.y);
            if (t < T.burst + 0.15) return sprite(128, 'Hurt', 0, Math.floor(t * 5), tp.x, tp.y);
            // levou o presente na cabeça, foi esmagado no "toca aqui", tomou a bolada do Skylab
            const hit =
                (t > HEAD_GIFT && t < at(7, 3)) || (t > at(8) && t < at(8, 1.5)) || (t > BONK && t < BONK + 0.5);
            if (hit) return sprite(128, 'Hurt', 0, Math.floor(t * 8), tp.x, tp.y, hurtH);
            if (t >= T.family) return sprite(128, 'Hop', 0, Math.floor(t * 14), tp.x, tp.y);
            if (t >= T.parts[5].at) return sprite(128, 'Idle', 6, Math.floor(t * 8), tp.x, tp.y);
            return sprite(128, tp.moving ? 'Walk' : 'Hurt', tp.row, Math.floor(t * 20), tp.x, tp.y);
        },
    });
    // a caixa que cai na cabeça dele
    if (t > HEAD_GIFT - 0.22 && t < at(7, 3)) {
        const u = t - (HEAD_GIFT - 0.22);
        const h = u < 0.22 ? 30 + 200 * (1 - u / 0.22) ** 2 : 30 + Math.abs(Math.sin((u - 0.22) * 12)) * 4;
        items.push({
            z: 300.2,
            draw: () => {
                present(62, 300, h, '#d6283c', 0);
                return undefined;
            },
        });
    }
    const bu = seg(t, T.kick, T.goal);
    const by = t < T.kick ? 186 : lerp(186, 58, bu);
    if (t < T.goal + 0.5)
        items.push({
            z: by,
            draw: () => {
                ball(lerp(GOAL_X, GOAL_X + 8, bu), by, Math.sin(bu * Math.PI) * 10);
                return undefined;
            },
        });
    // o goleiro rival: Snorlax, dormindo (nem viu o gol)
    if (t < T.burst) items.push({ z: 78, draw: () => sprite(143, 'Idle', 0, Math.floor(t * 3), GOAL_X + 10, 78, 0, false) });

    // a atualização, arremessada pela porta
    for (const c of CAST) {
        const it = launched(t, c.id, c.t0, c.x, c.y, c.lv);
        if (it) items.push(it);
    }
    // presentes chovem do alto, quicam, tremem e abrem
    for (const g of GIFTS) {
        const u = t - g.t0;
        if (u < 0) continue;
        const fall = 0.22;
        let h =
            u < fall
                ? 260 * (1 - u / fall) ** 2
                : Math.abs(Math.sin((u - fall) * 14)) * 7 * Math.max(0, 1 - (u - fall) / 0.4);
        const tr = trampled(g.x, g.y);
        if (t > tr && t < tr + 0.5) h = Math.sin(((t - tr) / 0.5) * Math.PI) * 40;
        const sh = u > 0.55 && u < 0.8 ? Math.round(Math.sin(u * 90)) : 0;
        items.push({
            z: g.y,
            draw: () => {
                present(g.x + sh, g.y, h, g.c, clamp((u - 0.8) / 0.12));
                return undefined;
            },
        });
    }
    // toca aqui: Nidorino e Nidorina disparam um pro outro e batem a mão... com o Tauros no meio
    const toca = T.parts[3].at;
    for (const [id, from, side] of [
        [33, -20, -1],
        [30, 280, 1],
    ] as const) {
        const u = t - toca;
        if (u < -0.05) continue;
        const v = clamp(u / BEAT);
        const x = lerp(from, HOME.x + side * 15, easeOut(v));
        const y = HOME.y + 1;
        const h = t >= T.family ? Math.abs(Math.sin(((t - T.family) / BEAT) * Math.PI)) * 14 : v >= 1 ? Math.abs(Math.sin((u - BEAT) * 10)) * 6 : 0;
        items.push({
            z: y,
            draw: () => sprite(id, v < 1 ? 'Walk' : 'Hop', side < 0 ? 2 : 6, Math.floor(u * 20), x, y, h),
        });
    }
    // skylab: Hitmonlee sobe nas costas do Hitmonchan e chuta do alto... a bola acerta o Tauros
    const sky = T.parts[4].at;
    if (t >= sky - 0.4) {
        const u = t - sky;
        const party = t >= T.family ? Math.abs(Math.sin(((t - T.family) / BEAT) * Math.PI + 1)) * 14 : 0;
        items.push({ z: 300, draw: () => sprite(107, 'Idle', 0, Math.floor(t * 8), 80, 300, party) });
        const up = clamp((u + 0.2) / 0.3);
        const h = (up < 1 ? Math.sin(up * Math.PI * 0.8) * 40 + up * 10 : 20) + party;
        items.push({
            z: 300.5,
            draw: () =>
                sprite(106, u < 0.15 ? 'Hop' : u < 0.55 ? 'Shoot' : 'Hop', 0, Math.floor(Math.max(0, u) * 18), lerp(110, 80, up), 300.5, h),
        });
        const k0 = sky + 0.25;
        if (t > k0 && t < BONK + 0.4) {
            const v = seg(t, k0, BONK);
            const bx = t < BONK ? lerp(80, HOME.x, v) : HOME.x + (t - BONK) * 160;
            const byy = t < BONK ? lerp(300, HOME.y, v) : HOME.y - (t - BONK) * 60;
            const bh = t < BONK ? lerp(30, 22, v) : 22 + Math.sin(((t - BONK) / 0.4) * Math.PI) * 30;
            items.push({
                z: byy + 0.3,
                draw: () => {
                    ball(bx, byy, bh);
                    return undefined;
                },
            });
        }
    }
    // a família: corre da esquerda e fecha a roda em volta dele
    for (const [i, h] of HERD.entries()) {
        const u = t - herdT0(h);
        if (u < 0) continue;
        const x0 = -60;
        const dur = (h.x - x0) / HERD_SPEED;
        const arrived = u >= dur;
        const x = arrived ? h.x : x0 + u * HERD_SPEED;
        const jump = t >= T.family ? Math.abs(Math.sin(((t - T.family) / BEAT) * Math.PI + i)) * 16 : 0;
        items.push({
            z: h.y,
            draw: () =>
                arrived
                    ? sprite(128, 'Hop', x < HOME.x ? 2 : 6, Math.floor(u * 14 + i), x, h.y, jump)
                    : sprite(128, 'Walk', 2, Math.floor(u * 24 + i), x, h.y),
        });
    }

    items.sort((a, b) => a.z - b.z);
    const heads: { x: number; top: number; lv: number }[] = [];
    for (const it of items) {
        const r = it.draw();
        if (r && it.lv) heads.push({ ...r, lv: it.lv });
    }

    // ---- câmera: enquadramento do trecho, soco na batida, tremida, câmera torta ou quadrinhos
    const c = shot(t);
    let S = c.S * punch(t, T.burst, T.family);
    // no gol, cada nota do SOC-CER-MON chega mais perto
    if (t >= T.goal && t < T.lonely)
        for (const [k, row] of [0, 3, 6].entries()) if (t >= T.goal + (row / 16) * BAR) S = c.S * (1 + 0.07 * (k + 1));
    let shake = 0;
    if (t >= T.goal && t < T.goal + 0.35) shake = 4;
    if (bang >= 0) shake = Math.max(shake, (2 + bang * 2) * bangAmt);
    shake = Math.max(shake, roll * 4);
    if (t >= T.burst && t < T.burst + 0.5) shake = Math.max(shake, 6 * (1 - (t - T.burst) / 0.5));
    if (t > HEAD_GIFT && t < HEAD_GIFT + 0.25) shake = Math.max(shake, 5);
    if (t >= T.parts[5].at && t < T.family) shake = Math.max(shake, 3);
    O.fillStyle = '#080a1a';
    O.fillRect(0, 0, OW, OH);
    if (c.panels) {
        // XP: três quadrinhos, um por batida, cada um com um enquadramento
        const ph = OH / 3;
        c.panels.forEach((v, k) => {
            if (t < c.t0 + k * BEAT) return;
            O.save();
            O.translate(0, k * ph);
            O.beginPath();
            O.rect(10, 10, OW - 20, ph - 20);
            O.clip();
            const sc = v.S * (1 + 0.15 * Math.max(0, 1 - (t - c.t0 - k * BEAT) / 0.15));
            view(t, v.x, v.y, sc, OW, ph, 0, heads);
            O.restore();
            O.strokeStyle = '#ffcb05';
            O.lineWidth = 10;
            O.strokeRect(10, k * ph + 10, OW - 20, ph - 20);
        });
    } else {
        O.save();
        O.translate(OW / 2, OH / 2);
        O.rotate(c.rot);
        O.translate(-OW / 2, -OH / 2);
        const cover = 1 + Math.abs(c.rot) * 2.4;
        view(t, c.x + Math.sin(t * 83) * shake, c.y + Math.cos(t * 71) * shake, S * cover, OW, OH, bangAmt, heads);
        O.restore();
    }
    overlays(t, c, S, bang, bangAmt);
}

/** Desenha o mundo visto de (x, y) com zoom S numa área w×h a partir de (0, 0), e o que vai por cima dele. */
function view(
    t: number,
    x: number,
    y: number,
    S: number,
    w: number,
    h: number,
    bangAmt: number,
    heads: { x: number; top: number; lv: number }[],
) {
    const cw = w / S;
    const ch = h / S;
    const sx0 = clamp(x - cw / 2, -40, WW + 40 - cw);
    const sy0 = clamp(y - ch / 2, -60, WH + 20 - ch);
    O.imageSmoothingEnabled = false;
    O.drawImage(lo, sx0, sy0, cw, ch, 0, 0, w, h);
    const toOut = (px: number, py: number) => [(px - sx0) * S, (py - sy0) * S] as const;
    // de noite, antes do estouro: o ginásio escuro com um foco no Tauros (e na porta, quando ela bate)
    if (t < T.burst) {
        const tp = taurosAt(t);
        const [fx, fy] = t < T.bangs[0] ? toOut(tp.x, tp.y - 14) : toOut(DOOR.x, 44);
        const r = (t < T.bangs[0] ? 46 : 60) * S;
        const g = O.createRadialGradient(fx, fy, r * 0.35, fx, fy, r);
        g.addColorStop(0, 'rgb(4 6 20 / 0)');
        g.addColorStop(1, 'rgb(4 6 20 / 0.78)');
        O.fillStyle = g;
        O.fillRect(0, 0, w, h);
        // o Snorlax dormindo
        const [zx, zy] = toOut(GOAL_X + 18, 50);
        const zu = (t * 1.2) % 1;
        O.globalAlpha = 1 - zu;
        label('z', zx + zu * 6 * S, zy - zu * 14 * S, 6 * S, '#fff');
        O.globalAlpha = 1;
    }
    // placa "0.11"
    if (t < T.burst + 0.4) {
        const [px, py] = toOut(DOOR.x + Math.sin(t * 90) * bangAmt, 8);
        label('0.11', px, py, 8.5 * S, '#ffcb05', '#0c1028');
    }
    // estrelas na mão de quem tem XP
    O.imageSmoothingEnabled = true;
    for (const hd of heads) {
        const img = imgs.get(`lv${hd.lv}`)!;
        const [px, py] = toOut(hd.x, hd.top + 8);
        const sw = 26 * S;
        O.drawImage(img, px - sw / 2, py - sw, sw, sw);
    }
    // linhas de velocidade saindo da porta no estouro
    if (t >= T.burst && t < T.burst + 0.6) {
        const [dx, dy] = toOut(DOOR.x, 44);
        const a = 1 - (t - T.burst) / 0.6;
        O.save();
        O.translate(dx, dy);
        O.fillStyle = `rgb(255 245 200 / ${0.6 * a})`;
        for (let k = 0; k < 28; k++) {
            O.rotate((Math.PI * 2) / 28);
            O.fillRect(120 + (t - T.burst) * 2400, -5, 500, 10);
        }
        O.restore();
    }
    // toca aqui: o estalo (bem em cima do Tauros)
    {
        const u = t - (T.parts[3].at + BEAT);
        if (u > 0 && u < 0.4) {
            const [px, py] = toOut(HOME.x, HOME.y - 18);
            O.fillStyle = `rgb(255 255 255 / ${1 - u / 0.4})`;
            O.save();
            O.translate(px, py);
            for (let k = 0; k < 10; k++) {
                O.rotate((Math.PI * 2) / 10);
                O.fillRect(40 + u * 900, -10, 140, 20);
            }
            O.restore();
        }
    }
    // pancadas no Tauros: estrelinhas de tonto
    for (const hit of [HEAD_GIFT, at(8), BONK]) {
        const u = t - hit;
        if (u < 0 || u > 0.6) continue;
        const tp = taurosAt(t);
        const [px, py] = toOut(tp.x, tp.y - 34);
        for (let k = 0; k < 3; k++) {
            const a = u * 9 + (k * Math.PI * 2) / 3;
            label('*', px + Math.cos(a) * 12 * S, py + Math.sin(a) * 4 * S, 7 * S, '#ffcb05');
        }
    }
    // presentes abrindo: brilho
    for (const g of GIFTS) {
        const u = t - g.t0 - 0.8;
        if (u < 0 || u > 0.35) continue;
        const [px, py] = toOut(g.x, g.y - 14);
        O.fillStyle = `rgb(255 230 120 / ${0.85 * (1 - u / 0.35)})`;
        O.beginPath();
        O.arc(px, py, (4 + u * 40) * S, 0, Math.PI * 2);
        O.fill();
    }
}

/** O que vai por cima da tela inteira: neve, cartas, estrela grande, clarões, BAM, closes e nomes. */
function overlays(t: number, c: ReturnType<typeof shot>, S: number, bang: number, bangAmt: number) {
    void c;
    void S;
    void bangAmt;
    // neve depois do estouro
    if (t >= T.burst) snow(t - T.burst);
    // cartas de Natal voando pra câmera
    for (const [i, key] of ['card0', 'card1', 'card2'].entries()) {
        const u = t - (T.parts[0].at + 0.1 + i * BEAT);
        if (u < 0 || u > 1.1) continue;
        const img = imgs.get(key);
        if (!img) continue;
        const side = i - 1;
        const v = easeOut(clamp(u / 0.35));
        const fall = clamp((u - 0.6) / 0.5);
        const [dx, dy] = [880, 300];
        const x = lerp(dx, OW / 2 + side * 300, v) + fall * side * 300;
        const y = lerp(dy, 900, v) + fall ** 2 * 1400;
        const w = lerp(60, 430, v);
        O.save();
        O.translate(x, y);
        O.rotate(side * 0.18 + side * fall * 0.8);
        O.drawImage(img, -w / 2, -w * 0.7, w, (w * img.height) / img.width);
        O.restore();
    }
    // XP: a estrela grande sobe do 40 pro 50
    {
        const u = t - (T.parts[1].at + BEAT * 2.6);
        if (u > 0 && u < BEAT * 1.4) {
            const img = imgs.get(u < BEAT * 0.6 ? 'lv40' : 'lv50')!;
            const pop = u > BEAT * 0.6 && u < BEAT * 0.9 ? 1.25 : 1;
            const w = 560 * backOut(clamp(u / 0.12)) * pop;
            O.globalAlpha = clamp((BEAT * 1.4 - u) / 0.08);
            O.drawImage(img, OW / 2 - w / 2, 860 - w / 2, w, w);
            O.globalAlpha = 1;
        }
    }
    // impacto: quadro invertido e clarão no gol e no estouro
    for (const hit of [T.goal, T.burst]) {
        if (t >= hit && t < hit + 1 / 15) invert();
        else if (t >= hit && t < hit + 0.25) flash(1 - (t - hit) / 0.25);
    }
    // BAM
    if (bang >= 0) {
        const u = t - T.bangs[bang];
        O.save();
        O.translate(OW / 2 + [-200, 230, 0][bang], [1250, 1150, 1400][bang]);
        O.rotate([-0.12, 0.1, -0.05][bang]);
        const sc = (1 + 0.5 * (1 - clamp(u / 0.12))) * [1, 1.2, 1.5][bang];
        O.scale(sc, sc);
        label('BAM!', 0, 0, 150, '#fff');
        O.restore();
    }
    face(t);
    // a palma solitária
    if (t >= T.clap && t < T.clap + 0.6) {
        O.globalAlpha = 1 - (t - T.clap) / 0.6;
        label('clap.', OW / 2 + 160, 820, 56, '#cfd6ff');
        O.globalAlpha = 1;
    }
    // o nome de cada parte, carimbado
    for (const [i, p] of T.parts.entries()) {
        const u = t - p.at;
        if (u < 0 || t > partEnd(i)) continue;
        stamp(p.name, u, p.y, p.rot);
    }
    if (t >= T.more) stamp('E MUITO MAIS!', t - T.more, 1380, -0.05, true);
}

function snow(u: number) {
    for (let i = 0; i < 110; i++) {
        const x = (((rnd(i) * OW + Math.sin(u * 2 + i) * 30) % OW) + OW) % OW;
        const y = (rnd(i + 99) * OH + u * (220 + rnd(i + 7) * 260)) % OH;
        const s = i % 3 ? 6 : 12;
        O.fillStyle = i % 5 ? '#fff' : '#cfe6ff';
        O.fillRect(Math.round(x), Math.round(y), s, s);
    }
}

/** Close na cara do Tauros (retrato PMD com gorro): susto depois da 1ª batida, choro depois da 2ª, alegria quando a família chega. */
function face(t: number) {
    for (const [a, b, key] of T.faces) {
        if (t < a || t >= b) continue;
        const u = t - a;
        const img = imgs.get(key)!;
        O.fillStyle = key === 'face-joyous' ? '#c8501e' : '#0e1430';
        O.fillRect(0, 0, OW, OH);
        O.save();
        O.translate(OW / 2, OH / 2);
        O.fillStyle = key === 'face-joyous' ? 'rgb(255 220 120 / 30%)' : 'rgb(255 255 255 / 12%)';
        for (let k = 0; k < 40; k++) {
            O.rotate((Math.PI * 2) / 40);
            O.fillRect(320 + ((k * 53 + u * 1600) % 360), -4, 700, 8);
        }
        O.restore();
        const w = 1000 * lerp(1.05, 1.15, u / (b - a));
        const sh = u < 0.15 ? Math.sin(u * 140) * 16 : 0;
        const X = OW / 2 - w / 2 + sh;
        const Y = OH / 2 - w / 2 - 60;
        O.imageSmoothingEnabled = false;
        O.drawImage(img, X, Y, w, w);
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

/** Uma batida de tela preta, e o logo bate com o SOC-CER-MON. */
function endCard(t: number) {
    O.fillStyle = '#000';
    O.fillRect(0, 0, OW, OH);
    if (t < T.logo) return;
    const u = t - T.logo;
    const g = O.createRadialGradient(540, 860, 40, 540, 860, 1300);
    g.addColorStop(0, '#2a3a7a');
    g.addColorStop(1, '#070a18');
    O.fillStyle = g;
    O.fillRect(0, 0, OW, OH);
    O.save();
    O.translate(540, 860);
    O.rotate(u * 0.12);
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
    // cada nota do gancho dá um soco no logo
    let hit = 0;
    for (const h of T.hook) if (t >= h) hit = t - h;
    const pop = 1 + 0.12 * Math.max(0, 1 - hit / 0.12);
    const logo = imgs.get('logo')!;
    const lw = 860 * pop * lerp(1.6, 1, easeOut(clamp(u / 0.1)));
    O.imageSmoothingEnabled = true;
    O.drawImage(logo, 540 - lw / 2, 600 - (lw * logo.height) / logo.width / 2, lw, (lw * logo.height) / logo.width);
    if (t >= T.hook[1]) label('ATUALIZAÇÃO', 540, 1000, 96 * (t < T.hook[1] + 0.08 ? 1.2 : 1), '#fff');
    if (t >= T.hook[2]) label('DE NATAL', 540, 1120, 96 * (t < T.hook[2] + 0.08 ? 1.2 : 1), '#ffcb05');
    if (t >= at(12)) label('soccermon.com', 540, 1290, 64, '#fff');
    snow(u);
    // o Tauros e o Pikachu com a estrela 50, embaixo
    if (t >= at(12)) {
        const v = t - at(12);
        L.clearRect(0, 0, WW, WH);
        sprite(128, 'Hop', 0, Math.floor(v * 12), 40, 60);
        const p = sprite(25, 'Hop', 0, Math.floor(v * 12 + 3), 100, 60);
        O.imageSmoothingEnabled = false;
        O.drawImage(lo, 0, 10, 140, 70, 540 - 490, 1430, 980, 490);
        O.imageSmoothingEnabled = true;
        const star = imgs.get('lv50')!;
        O.drawImage(star, 540 - 490 + p.x * 7 - 65, 1430 + (p.top - 10) * 7 - 110, 130, 130);
    }
}

async function init() {
    await document.fonts.load('700 40px Galmuri11');
    gorroData = await fetch('/assets/field/gorro.json').then((r) => r.json());
    buildStage();
    const ids = new Set([128, 143, 106, 107, 33, 30, ...CAST.map((c) => c.id)]);
    await Promise.all([...ids].map(loadSheet));
    const named: [string, string][] = [
        ['logo', '/assets/ui/logo.svg'],
        ['face-surprised', '/assets/portraits/128-surprised.png'],
        ['face-teary', '/assets/portraits/128-teary.png'],
        ['face-joyous', '/assets/portraits/128-joyous.png'],
        ...[5, 10, 20, 30, 40, 50].map((l) => [`lv${l}`, `./midia/lv${l}.png`] as [string, string]),
        ...['card0', 'card1', 'card2'].map((c) => [c, `./midia/${c}.png`] as [string, string]),
    ];
    await Promise.all(named.map(([k, src]) => loadImg(src).then((i) => imgs.set(k, i)).catch(() => undefined)));
    draw(Number(new URLSearchParams(location.search).get('t')) || 0);
}

// biome-ignore lint/suspicious/noExplicitAny: ponte pro quadros.mjs
(window as any).cena = { draw, DURATION, ready: init() };
