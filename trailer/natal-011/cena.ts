// A cena do trailer da 0.11.0 (cena.html): tudo sai de `draw(t)`, sem relógio, pra gravar quadro a quadro.
import { gorroQuadra } from '../../src/game/gorro-quadra';
import { gorroRects } from '../../src/ui/ambientes/gorro-pixel';

const W = 180;
const H = 320;
const OUT_W = 1080;
const OUT_H = 1920;
export const DURATION = 15;

// ------------------------------------------------------------------ mídia
type Sheet = { img: HTMLImageElement; frames: Record<string, { x: number; y: number; w: number; h: number }>; n: Record<string, number> };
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
    const [json, img] = await Promise.all([fetch(`/assets/field/${id}.json`).then((r) => r.json()), loadImg(`/assets/field/${id}.png`)]);
    const frames: Sheet['frames'] = {};
    const n: Sheet['n'] = {};
    for (const [k, v] of Object.entries(json.frames as Record<string, { frame: Sheet['frames'][string] }>)) {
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
/** Pseudoaleatório fixo por índice (a cena repete igual em toda gravação). */
const rnd = (i: number) => {
    const s = Math.sin(i * 127.1 + 311.7) * 43758.5453;
    return s - Math.floor(s);
};

const lo = document.createElement('canvas');
lo.width = W + 400; // folga pra câmera e zoom
lo.height = H + 200;
const L = lo.getContext('2d')!;
const out = document.getElementById('c') as HTMLCanvasElement;
const O = out.getContext('2d')!;

// ------------------------------------------------------------------ desenho em pixel (coordenadas do mundo)
let camX = 0;
let camY = 0;
/** Mundo → canvas de baixo (com 200 px de folga à esquerda e 100 em cima). */
const px = (x: number) => Math.round(x - camX + W / 2 + 200);
const py = (y: number) => Math.round(y - camY + H / 2 + 100);

function rect(x: number, y: number, w: number, h: number, c: string) {
    L.fillStyle = c;
    L.fillRect(px(x), py(y), Math.round(w), Math.round(h));
}

/** Sprite da quadra com o pé em (x, y) e o gorro de Natal no quadro certo. */
function sprite(id: number, anim: string, row: number, i: number, x: number, y: number, gorro = true, shadow = true) {
    const s = sheets.get(id)!;
    const n = s.n[`${anim}/${row}`] ?? s.n[`${anim}/0`];
    const r = s.n[`${anim}/${row}`] ? row : 0;
    const k = ((i % n) + n) % n;
    const f = s.frames[`${anim}/${r}/${k}`];
    const dx = px(x) - Math.floor(f.w / 2);
    const dy = py(y) - Math.floor(f.h / 2) - 8;
    if (shadow) {
        L.fillStyle = 'rgb(20 10 30 / 35%)';
        L.beginPath();
        L.ellipse(px(x), py(y) + 2, Math.max(6, f.w / 5), 3, 0, 0, Math.PI * 2);
        L.fill();
    }
    L.drawImage(s.img, f.x, f.y, f.w, f.h, dx, dy, f.w, f.h);
    const g = gorro ? gorroQuadra(gorroData, id, anim, r, k) : null;
    if (g) {
        const { rects } = gorroRects(g.tipo, g.flip);
        for (const q of rects) {
            L.fillStyle = q.c;
            L.fillRect(dx + g.x + q.x, dy + g.y + q.y, q.w, 1);
        }
    }
    return { top: py(y) - Math.floor(f.h / 2) - 8, x: px(x) };
}

function ball(x: number, y: number, h = 0) {
    L.fillStyle = 'rgb(20 10 30 / 35%)';
    L.fillRect(px(x) - 2, py(y) + 1, 5, 2);
    const X = px(x) - 3;
    const Y = py(y) - 6 - Math.round(h);
    L.fillStyle = '#1a1020';
    L.fillRect(X + 1, Y, 5, 7);
    L.fillRect(X, Y + 1, 7, 5);
    L.fillStyle = '#fff';
    L.fillRect(X + 1, Y + 1, 5, 5);
    L.fillStyle = '#1a1020';
    L.fillRect(X + 3, Y + 3, 1, 1);
    L.fillRect(X + 2, Y + 2, 1, 1);
    L.fillRect(X + 4, Y + 4, 1, 1);
}

function present(x: number, y: number, h: number, c: string) {
    const X = px(x) - 5;
    const Y = py(y) - 10 - Math.round(h);
    L.fillStyle = 'rgb(20 10 30 / 30%)';
    L.fillRect(px(x) - 4, py(y), 9, 2);
    L.fillStyle = '#1a1020';
    L.fillRect(X - 1, Y - 1, 12, 11);
    L.fillStyle = c;
    L.fillRect(X, Y, 10, 9);
    L.fillStyle = '#ffcb05';
    L.fillRect(X + 4, Y, 2, 9);
    L.fillRect(X, Y + 3, 10, 2);
    L.fillRect(X + 2, Y - 3, 2, 3);
    L.fillRect(X + 6, Y - 3, 2, 3);
}

// ------------------------------------------------------------------ cenário
const DOOR_X = 300;
function stage(t: number, doorOpen: number, bang: number) {
    // piso de madeira (tábuas de 8 px)
    for (let x = -120; x < 520; x += 8) rect(x, 70, 8, 400, Math.floor((x + 120) / 8) % 2 ? '#d29a60' : '#c88d55');
    // área do goleiro
    L.fillStyle = '#7b86a6';
    L.beginPath();
    L.ellipse(px(90), py(72), 64, 52, 0, 0, Math.PI);
    L.fill();
    L.strokeStyle = '#fff';
    L.lineWidth = 2;
    L.beginPath();
    L.ellipse(px(90), py(72), 64, 52, 0, 0, Math.PI);
    L.stroke();
    rect(-120, 70, 640, 2, '#fff');
    // muro do ginásio
    rect(-120, -120, 640, 190, '#1c2452');
    for (let x = -120; x < 520; x += 16) rect(x, -120, 1, 190, '#232c60');
    rect(-120, 60, 640, 10, '#141a3c');
    // gol
    rect(64, 46, 52, 26, '#e8ecf4');
    for (let x = 66; x < 114; x += 4) rect(x, 48, 1, 22, '#b8c0d0');
    for (let y = 48; y < 70; y += 4) rect(66, y, 48, 1, '#b8c0d0');
    rect(64, 46, 2, 26, '#fff');
    rect(114, 46, 2, 26, '#fff');
    rect(64, 46, 52, 2, '#fff');
    // porta 0.11 (folhas que tremem na batida e voam no estouro)
    const sh = bang > 0 ? Math.round(Math.sin(t * 90) * 2 * bang) : 0;
    rect(DOOR_X - 26, 10, 52, 60, '#0c1028');
    rect(DOOR_X - 24, 12, 48, 58, '#ffe9a8');
    if (doorOpen < 1) {
        const fly = doorOpen * 220;
        for (const side of [-1, 1]) {
            const x0 = DOOR_X + (side < 0 ? -24 : 0) + side * fly + sh;
            const y0 = 12 + doorOpen * 60;
            rect(x0, y0, 24, 58, '#7a4426');
            rect(x0 + 2, y0 + 2, 20, 24, '#8e5530');
            rect(x0 + 2, y0 + 30, 20, 24, '#8e5530');
            rect(x0 + (side < 0 ? 19 : 3), y0 + 30, 2, 4, '#ffcb05');
        }
        if (bang > 0) for (let i = 0; i < 6; i++) rect(DOOR_X - 1 + sh, 14 + i * 9, 2, 5, '#fff3c0');
    }
    // placa 0.11
    rect(DOOR_X - 22 + sh * 0.5, -8, 44, 15, '#0c1028');
    rect(DOOR_X - 21 + sh * 0.5, -7, 42, 13, '#ffcb05');
    rect(DOOR_X - 20 + sh * 0.5, -6, 40, 11, '#1c2452');
    // pisca-pisca no alto do muro
    for (let x = -120, i = 0; x < 520; x += 10, i++) {
        rect(x, 2 + (i % 2), 10, 1, '#2f8a4a');
        const on = Math.floor(t * 4 + i) % 3;
        rect(x + 4, 4 + (i % 2), 2, 2, ['#f0505a', '#ffcb05', '#5ab0ff'][(i + on) % 3]);
    }
}

// ------------------------------------------------------------------ elenco do desfile
// a estrela vai com quem corre segurando (nível do título); os Tauros são a manada
const RUNNERS0 = [
    { id: 25, lv: 10, t0: 6.45, dx: -36 },
    { id: 143, lv: 50, t0: 6.9, dx: 30 },
    { id: 4, lv: 5, t0: 7.3, dx: -48 },
    { id: 7, lv: 20, t0: 7.55, dx: 46 },
    { id: 1, lv: 30, t0: 7.85, dx: -20 },
    { id: 133, lv: 40, t0: 8.2, dx: 24 },
    { id: 94, lv: 50, t0: 8.55, dx: -44 },
    { id: 39, lv: 10, t0: 8.8, dx: 40 },
    { id: 54, lv: 20, t0: 9.1, dx: -24 },
    { id: 68, lv: 30, t0: 9.4, dx: 30 },
    { id: 131, lv: 40, t0: 9.7, dx: -8 },
    { id: 150, lv: 50, t0: 10.0, dx: 44 },
];
const RUNNERS = RUNNERS0.map((r) => ({ ...r, t0: r.t0 + 0.6 }));
const HERD = Array.from({ length: 8 }, (_, i) => ({ t0: 5.95 + i * 0.16, side: i % 2 ? 1 : -1, lane: i }));
const GIFTS = Array.from({ length: 10 }, (_, i) => ({
    t0: 6.0 + i * 0.42,
    vx: (rnd(i) - 0.5) * 150,
    c: ['#d6283c', '#2f8a4a', '#5ab0ff', '#b07ce8'][i % 4],
}));
const CARDS = ['card0', 'card1', 'card2'];

/** Os sprites do desfile, ordenados por y (quem está mais embaixo na frente). */
type Item = { y: number; draw: () => { top: number; x: number } | void; lv?: number; bob?: number };

function parade(t: number, items: Item[]) {
    const door = { x: DOOR_X, y: 72 };
    for (const h of HERD) {
        const u = t - h.t0;
        if (u < 0 || u > 2.4) continue;
        // sai da porta descendo e vira pro lado (a manada passa na frente da câmera)
        const down = clamp(u / 0.35);
        const x = door.x + h.side * Math.max(0, u - 0.2) * 110;
        const y = door.y + down * (22 + h.lane * 13);
        const row = u < 0.3 ? 0 : h.side > 0 ? 2 : 6;
        items.push({ y, draw: () => sprite(128, 'Walk', row, Math.floor(u * 20 + h.lane), x, y) });
    }
    for (const r of RUNNERS) {
        const u = t - r.t0;
        if (u < 0 || u > 3.4) continue;
        const v = clamp(u / 3.2);
        const x = door.x + r.dx * easeOut(clamp(u / 1.4));
        const y = door.y + v * 300;
        const row = Math.abs(r.dx) > 28 && u < 1.2 ? (r.dx > 0 ? 1 : 7) : 0;
        const f = Math.floor(u * 14);
        items.push({ y, lv: r.lv, bob: f % 2, draw: () => sprite(r.id, 'Walk', row, f, x, y) });
    }
    for (const [i, g] of GIFTS.entries()) {
        const u = t - g.t0;
        if (u < 0 || u > 3) continue;
        const x = door.x + g.vx * u;
        const y = door.y + 70 * u + 6;
        // pula duas vezes até parar
        const hop = Math.abs(Math.sin(Math.min(u, 1.6) * 4)) * (40 * Math.max(0, 1 - u / 1.8)) + (u < 0.25 ? 30 * (1 - u / 0.25) : 0);
        items.push({ y, draw: () => present(x, y, hop, g.c) });
        void i;
    }
}

// ------------------------------------------------------------------ texto por cima (1080x1920)
function label(text: string, x: number, y: number, size: number, fill: string, stroke = '#0e1430') {
    O.font = `700 ${size}px Galmuri11`;
    O.textAlign = 'center';
    O.textBaseline = 'middle';
    O.lineJoin = 'round';
    O.lineWidth = size * 0.28;
    O.strokeStyle = stroke;
    O.strokeText(text, x, y + size * 0.1);
    O.strokeText(text, x, y);
    O.fillStyle = fill;
    O.fillText(text, x, y);
}

// ------------------------------------------------------------------ o quadro
export function draw(t: number) {
    // câmera: gol (0 a 2,6 s), corrida até a porta, punch-in nas batidas, volta no estouro, desce com o desfile
    let cx = 90;
    let cy = 160;
    let S = 8;
    const pan = ease(clamp((t - 2.6) / 0.7));
    cx = lerp(90, DOOR_X, pan);
    cy = lerp(170, 110, pan);
    const bangs = [4.0, 4.65, 5.3];
    const bangI = bangs.filter((b) => t >= b).length;
    let bang = 0;
    for (const b of bangs) if (t >= b && t < b + 0.35) bang = 1 - (t - b) / 0.35;
    if (t >= 3.6 && t < 5.85) {
        S = [8, 8, 10, 12][bangI];
        cy = lerp(110, 40, ease(clamp((t - 3.6) / 0.4)));
    }
    if (t >= 5.85) cy = lerp(60, 130, easeOut(clamp((t - 5.85) / 1.0))) + clamp((t - 8) / 3.5) * 40;
    // tremida: gol, batidas, estouro
    let shake = 0;
    if (t >= 1.62 && t < 2.0) shake = 3 * (1 - (t - 1.62) / 0.38);
    shake = Math.max(shake, bang * (1 + bangI));
    if (t >= 5.85 && t < 6.5) shake = Math.max(shake, 5 * (1 - (t - 5.85) / 0.65));
    camX = cx + Math.round(Math.sin(t * 77) * shake);
    camY = cy + Math.round(Math.cos(t * 63) * shake);

    L.imageSmoothingEnabled = false;
    L.fillStyle = '#0c1028';
    L.fillRect(0, 0, lo.width, lo.height);
    const doorOpen = clamp((t - 5.85) / 0.5);
    stage(t, t >= 5.85 ? doorOpen : 0, bang);

    // ---- o lance do gol
    const items: Item[] = [];
    const kick = 1.15;
    const tY = t < kick ? lerp(330, 214, easeOut(clamp(t / kick))) : 214;
    const tauX = 86;
    if (t < 1.0) items.push({ y: tY, draw: () => sprite(128, 'Walk', 4, Math.floor(t * 14), tauX, tY) });
    else if (t < 1.7) items.push({ y: tY, draw: () => sprite(128, 'Shoot', 4, Math.floor((t - 1.0) * 15), tauX, tY) });
    else if (t < 5.9) {
        // comemora e depois olha pra porta (vira pra direita quando a câmera corre)
        const look = t > 2.7 ? 2 : 0;
        items.push({ y: tY, draw: () => sprite(128, t < 2.7 ? 'Hop' : 'Idle', look, Math.floor((t - 1.7) * 12), tauX, tY) });
    }
    // bola: parada, chute, rede
    const bu = clamp((t - 1.35) / 0.25);
    const bx = lerp(90, 92, bu);
    const by = t < 1.35 ? 196 : lerp(196, 60, bu);
    if (t < 1.35) items.push({ y: by, draw: () => ball(bx, by) });
    else items.push({ y: by, draw: () => ball(bx, by, Math.sin(bu * Math.PI) * 6) });
    // goleiro rival (Snorlax de bobeira) no lugar
    if (t < 5.9) items.push({ y: 80, draw: () => sprite(143, t > 1.6 ? 'Hurt' : 'Idle', 0, Math.floor(t * 6), t > 1.6 ? 76 : 98, 80, false) });

    if (t >= 5.9) parade(t, items);
    items.sort((a, b) => a.y - b.y);
    const heads: { x: number; top: number; lv: number; bob: number }[] = [];
    for (const it of items) {
        const r = it.draw();
        if (r && it.lv) heads.push({ ...r, lv: it.lv, bob: it.bob ?? 0 });
    }
    // neve depois do estouro
    if (t >= 5.85) {
        for (let i = 0; i < 90; i++) {
            const sx = (rnd(i) * (W + 40) + Math.sin(t * 2 + i) * 6) % (W + 40);
            const sy = ((rnd(i + 99) * H + (t - 5.85) * (30 + rnd(i + 7) * 30)) % H) + 0;
            L.fillStyle = i % 5 ? '#fff' : '#cfe6ff';
            L.fillRect(Math.round(sx) + 180, Math.round(sy) + 100, i % 3 ? 1 : 2, i % 3 ? 1 : 2);
        }
    }

    // ---- ampliar sem suavizar
    const cw = OUT_W / S;
    const ch = OUT_H / S;
    const sx0 = 200 + W / 2 - cw / 2;
    const sy0 = 100 + H / 2 - ch / 2;
    O.imageSmoothingEnabled = false;
    O.drawImage(lo, sx0, sy0, cw, ch, 0, 0, OUT_W, OUT_H);
    const toOut = (x: number, y: number) => [(x - sx0) * S, (y - sy0) * S] as const;

    // placa "0.11" (texto em alta, colado na placa)
    if (t >= 2.6 && t < 11.6) {
        const [x, y] = toOut(px(DOOR_X) + (bang ? Math.round(Math.sin(t * 90) * 2 * bang) * 0.5 : 0), py(-1.5));
        label('0.11', x, y, 9 * S, '#ffcb05', '#0c1028');
    }
    // estrelas nas mãos de quem corre
    for (const h of heads) {
        const img = imgs.get(`lv${h.lv}`)!;
        const [x, y] = toOut(h.x, h.top + 4 - h.bob);
        const w = 20 * S;
        O.imageSmoothingEnabled = true;
        O.drawImage(img, x - w / 2, y - w, w, (w * img.height) / img.width);
    }
    // cartas de Natal voando da porta
    for (const [i, key] of CARDS.entries()) {
        for (let wave = 0; wave < 1; wave++) {
            const u = t - (6.9 + i * 1.0);
            if (u < 0 || u > 1.6) continue;
            const img = imgs.get(key);
            if (!img) continue;
            const side = (i + wave) % 2 ? 1 : -1;
            const [dx0, dy0] = toOut(px(DOOR_X), py(40));
            const x = dx0 + side * 330 * easeOut(clamp(u / 1.6));
            const y = dy0 + 1500 * clamp(u / 1.6) ** 1.6 - 250 * Math.sin(clamp(u / 1.2) * Math.PI);
            const w = lerp(90, 460, easeOut(clamp(u / 1.0)));
            const spin = 1;
            O.save();
            O.translate(x, y);
            O.rotate(side * (0.1 + u * 0.25));
            O.scale(spin, 1);
            O.imageSmoothingEnabled = true;
            O.drawImage(img, -w / 2, -w * 0.7, w, (w * img.height) / img.width);
            O.restore();
        }
    }
    // clarões: gol e estouro
    const flash = Math.max(t >= 1.6 && t < 1.72 ? 1 - (t - 1.6) / 0.12 : 0, t >= 5.85 && t < 6.15 ? 1 - (t - 5.85) / 0.3 : 0);
    if (flash > 0) {
        O.fillStyle = `rgb(255 255 255 / ${flash * 0.9})`;
        O.fillRect(0, 0, OUT_W, OUT_H);
    }
    // BAM nas batidas
    for (const [i, b] of bangs.entries()) {
        const u = t - b;
        if (u < 0 || u > 0.4) continue;
        const sc = 1 + 0.25 * (1 - u / 0.4);
        O.save();
        O.translate(OUT_W / 2 + (i - 1) * 260, 1120 - i * 40);
        O.rotate((i - 1) * 0.12);
        O.scale(sc, sc);
        O.globalAlpha = clamp(1.6 - u / 0.25);
        label('BAM!', 0, 0, 110 + i * 30, '#fff');
        O.restore();
    }

    // ---- final: marca
    if (t >= 11.6) endCard(t - 11.6);
}

function endCard(u: number) {
    const a = clamp(u / 0.3);
    O.globalAlpha = a;
    const g = O.createRadialGradient(540, 860, 40, 540, 860, 1300);
    g.addColorStop(0, '#2a3a7a');
    g.addColorStop(1, '#070a18');
    O.fillStyle = g;
    O.fillRect(0, 0, OUT_W, OUT_H);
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
    // o Tauros de gorro e o Pikachu com a estrela, em 6x, embaixo
    camX = 0;
    camY = 0;
    L.clearRect(0, 0, lo.width, lo.height);
    sprite(128, 'Idle', 0, Math.floor(u * 8), -30, 60, true, false);
    const p = sprite(25, 'Idle', 0, Math.floor(u * 8), 30, 60, true, false);
    O.imageSmoothingEnabled = false;
    // recorte em volta dos dois: canvas de baixo (200+90-60 .. ) → 6x embaixo do texto
    const sx = 200 + W / 2 - 70;
    const sy = 100 + H / 2 - 20;
    O.drawImage(lo, sx, sy, 140, 90, 540 - 490, 1220, 980, 630);
    const star = imgs.get('lv50')!;
    O.imageSmoothingEnabled = true;
    const [x, y] = [(p.x - sx) * 7 + 50, (p.top - sy) * 7 + 1220];
    O.drawImage(star, x - 80, y - 130, 160, 160);
}

async function init() {
    await document.fonts.load('700 40px Galmuri11');
    gorroData = await fetch('/assets/field/gorro.json').then((r) => r.json());
    const ids = new Set([128, 143, ...RUNNERS.map((r) => r.id)]);
    await Promise.all([...ids].map(loadSheet));
    const named: [string, string][] = [
        ['logo', '/assets/ui/logo.svg'],
        ...[5, 10, 20, 30, 40, 50].map((l) => [`lv${l}`, `./midia/lv${l}.png`] as [string, string]),
        ...CARDS.map((c) => [c, `./midia/${c}.png`] as [string, string]),
    ];
    await Promise.all(named.map(([k, src]) => loadImg(src).then((i) => imgs.set(k, i)).catch(() => undefined)));
    const q = new URLSearchParams(location.search);
    draw(Number(q.get('t')) || 0);
}

// biome-ignore lint/suspicious/noExplicitAny: ponte pro render.mjs
(window as any).cena = { draw, DURATION, ready: init() };
