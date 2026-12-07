// Trailer da 0.11.0 (cena.html): a família do Tauros, em cima da trilha (scripts/musica/pecas/trailer-011.mjs,
// 172 BPM, um corte por batida). O Tauros passa o Natal sozinho no ginásio chutando a bola na parede; batem na porta;
// é a família, que veio passar o Natal com ele, e cada parente trouxe um presente: uma novidade da versão, com o nome
// carimbado. No fim jogam todos juntos e o gol tem torcida. Vista de cima, sprites da quadra ampliados sem suavizar,
// caixinha de fala no estilo PMD. Tudo sai de `draw(t)`, sem relógio, pra gravar quadro a quadro.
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
export const DURATION = 35;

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
/** Linha da folha PMD pra quem anda de (x0, y0) pra (x1, y1): 0 baixo, 2 direita, 4 cima, 6 esquerda. */
const rowOf = (x0: number, y0: number, x1: number, y1: number) =>
    (Math.round((Math.atan2(x1 - x0, y1 - y0) / (Math.PI * 2)) * 8) + 8) % 8;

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
    // a porta: moldura, luz atrás
    r(DOOR.x - 26, 16, 52, 54, '#0c1028');
    r(DOOR.x - 24, 18, 48, 52, '#ffe9a8');
    // a guirlanda em cima da porta (a família chegou)
    r(DOOR.x - 22, 1, 44, 14, '#0c1028');
    r(DOOR.x - 21, 2, 42, 12, '#ffcb05');
    r(DOOR.x - 20, 3, 40, 10, '#1c2452');
}

function rect(x: number, y: number, w: number, h: number, c: string) {
    L.fillStyle = c;
    L.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h));
}

/** Folhas da porta: tremem a cada toque, abrem pros lados na surpresa. */
function door(t: number, open: number, shake: number) {
    const sh = Math.round(Math.sin(t * 90) * shake);
    for (const side of [-1, 1]) {
        const w = Math.round(24 * (1 - open * 0.85));
        const x0 = side < 0 ? DOOR.x - 24 + sh : DOOR.x + 24 - w + sh;
        rect(x0, 18, w, 52, '#7a4426');
        if (w > 6) {
            rect(x0 + 2, 21, w - 4, 21, '#8e5530');
            rect(x0 + 2, 46, w - 4, 21, '#8e5530');
            rect(side < 0 ? x0 + w - 5 : x0 + 3, 44, 2, 4, '#ffcb05');
        }
    }
    if (shake > 0) for (let i = 0; i < 6; i++) rect(DOOR.x - 1 + sh, 20 + i * 8, 2, 5, '#fff3c0');
}

/** Sprite da quadra com o pé em (x, y), `h` de altura no ar e o gorro de Natal no quadro certo. */
function sprite(id: number, anim: string, row: number, i: number, x: number, y: number, h = 0) {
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
    const gq = gorroQuadra(gorroData, id, anim, r, k);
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

// ------------------------------------------------------------------ roteiro (compassos da trilha)
const T = {
    alone: 0,
    sad: [at(2), at(4)] as const,
    knocks: [at(4), at(4, 0.75), at(5), at(5, 0.75)],
    scared: [at(4, 1.5), at(5)] as const,
    who: [at(5, 1.5), at(6)] as const,
    surprise: at(6),
    joy: [at(7), at(7, 2)] as const,
    gifts: [8, 10, 12, 14, 16].map((b) => at(b)),
    turn: at(18),
    party: at(19),
    goal: at(21),
    more: at(21, 1),
    black: at(22),
    logo: at(22, 1),
    hook: [at(22, 1), at(22, 1.75), at(22, 2.5)],
};

// o Tauros (o nosso) e a família: todos Tauros de gorro, cada um no seu lugar em volta dele
const HERO = { x: 130, y: 262 };
const ALONE = { x: 62, y: 150 };
type Rel = { x: number; y: number };
const FAM: Rel[] = [
    { x: 96, y: 226 }, // 0 mãe
    { x: 166, y: 226 }, // 1 vovô
    { x: 70, y: 290 }, // 2 primo
    { x: 192, y: 290 }, // 3 prima
    { x: 92, y: 352 }, // 4 tio (embaixo)
    { x: 122, y: 360 }, // 5 tio (o que sobe)
    { x: 164, y: 334 }, // 6 irmãzinha
    { x: 44, y: 240 }, // 7 primo de longe
    { x: 218, y: 250 }, // 8 tia
];
/** Cada presente: quem dá (índice em FAM), nome na caixinha, a fala e a novidade. */
const GIFTS = [
    { who: 0, name: 'MÃE', line: 'Abre, filho!', feature: 'CARTAS DE NATAL', c: '#d6283c' },
    { who: 1, name: 'VOVÔ', line: 'Pra você subir de nível!', feature: 'XP DO TREINADOR', c: '#2f8a4a' },
    { who: 2, name: 'PRIMOS', line: 'Toca aqui, primo!', feature: 'TOCA AQUI!', c: '#5ab0ff' },
    { who: 4, name: 'TIOS', line: 'Olha essa, sobrinho!', feature: 'SKYLAB', c: '#b07ce8' },
    { who: 6, name: 'IRMÃZINHA', line: 'Tem presente pra todo mundo!', feature: 'PRESENTES', c: '#d6283c' },
];
const giftSpot = (g: (typeof GIFTS)[number]) => {
    const r = FAM[g.who];
    return { x: lerp(HERO.x, r.x, 0.5), y: lerp(HERO.y, r.y, 0.5) + 6 };
};
// a chuva de presentes da irmãzinha
const RAIN = Array.from({ length: 16 }, (_, i) => ({
    x: 30 + (i % 8) * 28 + rnd(i) * 10,
    y: 120 + Math.floor(i / 8) * 230 + rnd(i + 3) * 60,
    d: i * 0.05,
    c: ['#d6283c', '#2f8a4a', '#5ab0ff', '#b07ce8'][i % 4],
}));
// a festa: o time sobe a quadra em bando, com o nosso Tauros levando a bola
const LANES = [-56, -30, 30, 56, -44, 44, -70, 70, 0];
const partyY = (t: number) => lerp(440, 120, easeOut(seg(t, T.party, at(20, 3))));

/** Onde o nosso Tauros está e o que ele faz. */
function hero(t: number) {
    if (t < T.surprise) {
        // chuta a bola na parede: a bola bate no muro na batida par ("tum") e ele chuta na ímpar
        const b = Math.floor(t / BEAT);
        const kicking = b % 2 === 1 && (t / BEAT) % 1 < 0.5 && t < at(4);
        if (t >= T.who[0]) return { x: ALONE.x, y: ALONE.y, anim: 'Idle', row: 2, i: Math.floor(t * 8) };
        if (t >= at(4)) return { x: ALONE.x, y: ALONE.y, anim: 'Hurt', row: 0, i: Math.floor(t * 6) };
        return { x: ALONE.x, y: ALONE.y, anim: kicking ? 'Shoot' : 'Idle', row: 4, i: Math.floor(((t / BEAT) % 1) * 10) };
    }
    if (t < T.joy[0]) {
        const v = seg(t, T.surprise + BEAT, T.joy[0]);
        return {
            x: lerp(ALONE.x, HERO.x, v),
            y: lerp(ALONE.y, HERO.y, v),
            anim: v > 0 && v < 1 ? 'Walk' : 'Hurt',
            row: rowOf(ALONE.x, ALONE.y, HERO.x, HERO.y),
            i: Math.floor(t * 18),
        };
    }
    if (t >= T.party) {
        const y = partyY(t);
        if (t >= T.goal) return { x: HERO.x, y, anim: 'Hop', row: 0, i: Math.floor(t * 14) };
        if (t >= at(20, 2.6)) return { x: HERO.x, y, anim: 'Shoot', row: 4, i: Math.floor((t - at(20, 2.6)) * 18) };
        return { x: HERO.x, y, anim: 'Walk', row: 4, i: Math.floor(t * 22) };
    }
    return { x: HERO.x, y: HERO.y, anim: 'Hop', row: 0, i: Math.floor(t * 12) };
}

/** Onde cada parente está: entra pela porta na surpresa, fica no lugar, e na festa sobe a quadra em bando. */
function relative(t: number, k: number) {
    const r = FAM[k];
    const t0 = T.surprise + 0.05 + k * 0.08;
    if (t < t0) return null;
    if (t >= T.party) {
        const y = partyY(t) + 20 + (k % 3) * 14;
        const x = HERO.x + LANES[k];
        if (t >= T.goal) return { x, y, anim: 'Hop', row: 0, i: Math.floor(t * 14 + k), h: 0 };
        return { x, y, anim: 'Walk', row: 4, i: Math.floor(t * 22 + k), h: 0 };
    }
    const v = clamp((t - t0) / 0.9);
    if (v < 1)
        return {
            x: lerp(DOOR.x, r.x, v),
            y: lerp(DOOR.y, r.y, v),
            anim: 'Walk',
            row: rowOf(DOOR.x, DOOR.y, r.x, r.y),
            i: Math.floor(t * 20 + k),
            h: 0,
        };
    return { x: r.x, y: r.y, anim: 'Idle', row: rowOf(r.x, r.y, HERO.x, HERO.y), i: Math.floor(t * 8 + k), h: 0 };
}

// ------------------------------------------------------------------ câmera: um enquadramento por trecho, corte seco
type View = { x: number; y: number; S: number };
type Shot = View & { t: number; to?: View; rot?: number };
const g0 = (p: number) => T.gifts[p];
const mid = (p: number) => {
    const s = giftSpot(GIFTS[p]);
    return { x: s.x, y: s.y - 10 };
};
const SHOTS: Shot[] = [
    { t: 0, x: ALONE.x + 10, y: 150, S: 6, to: { x: ALONE.x + 10, y: 140, S: 7 } },
    { t: at(2), x: ALONE.x, y: 120, S: 8, to: { x: ALONE.x, y: 115, S: 8.6 } },
    { t: T.knocks[0], x: DOOR.x, y: 70, S: 9, rot: -0.05 },
    { t: T.knocks[2], x: DOOR.x, y: 60, S: 11.5, rot: 0.06 },
    { t: T.who[0], x: 120, y: 120, S: 6, to: { x: 130, y: 115, S: 6.4 } },
    { t: T.surprise, x: 150, y: 190, S: 5, to: { x: 140, y: 230, S: 4.7 } },
    { t: T.joy[1], x: HERO.x, y: 280, S: 4.8, to: { x: HERO.x, y: 280, S: 5.2 } },
    // cada presente: os dois no compasso A, a novidade no compasso B
    ...GIFTS.flatMap((_, p) => {
        const m = mid(p);
        const feature: View[] = [
            { x: HERO.x, y: 250, S: 7.5 },
            { x: HERO.x, y: 240, S: 9 },
            { x: HERO.x, y: 300, S: 7.5 },
            { x: 96, y: 320, S: 7.5 },
            { x: 130, y: 250, S: 4.4 },
        ];
        const f = feature[p];
        return [
            { t: g0(p), x: m.x, y: m.y, S: 8.5, to: { x: m.x, y: m.y, S: 9.2 }, rot: p % 2 ? 0.04 : -0.04 },
            { t: g0(p) + BAR, ...f, to: { ...f, S: f.S * 1.06 } },
        ];
    }),
    { t: T.turn, x: 130, y: 280, S: 4.6, to: { x: 130, y: 300, S: 4.4 } },
];
function shot(t: number) {
    let k = 0;
    for (let i = 0; i < SHOTS.length; i++) if (t >= SHOTS[i].t) k = i;
    const s = SHOTS[k];
    const end = SHOTS[k + 1]?.t ?? T.party;
    const u = easeOut(seg(t, s.t, end));
    const to = s.to ?? s;
    let v = { x: lerp(s.x, to.x, u), y: lerp(s.y, to.y, u), S: lerp(s.S, to.S, u), rot: s.rot ?? 0 };
    // a festa: a câmera acompanha o bando subindo e abre no gol
    if (t >= T.party) {
        const y = partyY(t);
        v = { x: 130, y: y - 10, S: 5.4, rot: Math.floor((t - T.party) / BEAT) % 2 ? 0.05 : -0.05 };
        if (t >= T.goal) v = { x: 130, y: 170, S: lerp(5, 4.4, seg(t, T.goal, T.black)), rot: 0 };
    }
    return v;
}
/** Soco de zoom na batida: cresce 8% no tempo forte e volta em 1/3 de batida. */
function punch(t: number) {
    if (t < T.surprise || t >= T.black) return 1;
    const b = ((t - T.surprise) / BEAT) % 1;
    return 1 + 0.06 * Math.max(0, 1 - b / 0.3);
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
/** Nome carimbado: entra grande e bate no lugar, com a faixa vermelha e amarela. */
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
/** Gorro em cima de um retrato PMD (40x40) desenhado em (X, Y) com largura w. */
function gorroRetrato(X: number, Y: number, w: number) {
    const { rects, w: gw } = gorroRects('grande', false);
    const px = (w / 40) * 0.9;
    const gx = X + w / 2 - (gw * px) / 2;
    const gy = Y - 6 * px;
    for (const q of rects) {
        O.fillStyle = q.c;
        O.fillRect(gx + q.x * px, gy + q.y * px, q.w * px + 1, px + 1);
    }
}
/** Caixinha de fala no estilo PMD: retrato com gorro, nome em cima e o texto sendo digitado. */
function dialog(t: number, t0: number, t1: number, name: string, face: string, text: string) {
    if (t < t0 || t >= t1) return;
    const u = t - t0;
    const a = clamp(u / 0.08) * clamp((t1 - t) / 0.08);
    O.save();
    O.globalAlpha = a;
    const X = 40;
    const Y = 1300;
    const W = OW - 80;
    const H = 250;
    O.fillStyle = 'rgb(14 20 48 / 94%)';
    O.fillRect(X, Y, W, H);
    O.strokeStyle = '#fff';
    O.lineWidth = 8;
    O.strokeRect(X + 4, Y + 4, W - 8, H - 8);
    // retrato
    const img = imgs.get(face)!;
    const P = 200;
    O.imageSmoothingEnabled = false;
    O.fillStyle = '#0e1430';
    O.fillRect(X + 22, Y + 25, P, P);
    O.drawImage(img, X + 22, Y + 25, P, P);
    gorroRetrato(X + 22, Y + 25, P);
    O.strokeStyle = '#ffcb05';
    O.lineWidth = 6;
    O.strokeRect(X + 22, Y + 25, P, P);
    // nome
    O.font = '700 46px Galmuri11';
    const nw = O.measureText(name).width + 40;
    O.fillStyle = '#ffcb05';
    O.fillRect(X + 22, Y - 40, nw, 64);
    O.fillStyle = '#0e1430';
    O.textAlign = 'left';
    O.textBaseline = 'middle';
    O.fillText(name, X + 42, Y - 6);
    // texto digitado (30 letras por segundo), quebrando a linha
    const shown = text.slice(0, Math.floor(u * 30));
    O.font = '700 56px Galmuri11';
    O.fillStyle = '#fff';
    const words = shown.split(' ');
    let line = '';
    let ly = Y + 80;
    for (const w of words) {
        const tryLine = line ? `${line} ${w}` : w;
        if (O.measureText(tryLine).width > W - P - 90 && line) {
            O.fillText(line, X + P + 50, ly);
            line = w;
            ly += 72;
        } else line = tryLine;
    }
    O.fillText(line, X + P + 50, ly);
    O.restore();
}
/** Close na cara do Tauros (retrato PMD com gorro). */
function face(t: number, t0: number, t1: number, key: string, warm: boolean) {
    if (t < t0 || t >= t1) return;
    const u = t - t0;
    const img = imgs.get(key)!;
    O.fillStyle = warm ? '#c8501e' : '#0e1430';
    O.fillRect(0, 0, OW, OH);
    O.save();
    O.translate(OW / 2, OH / 2);
    O.fillStyle = warm ? 'rgb(255 220 120 / 30%)' : 'rgb(255 255 255 / 12%)';
    for (let k = 0; k < 40; k++) {
        O.rotate((Math.PI * 2) / 40);
        O.fillRect(320 + ((k * 53 + u * 1600) % 360), -4, 700, 8);
    }
    O.restore();
    const w = 1000 * lerp(1.05, 1.15, u / (t1 - t0));
    const sh = u < 0.15 ? Math.sin(u * 140) * 16 : 0;
    const X = OW / 2 - w / 2 + sh;
    const Y = OH / 2 - w / 2 - 60;
    O.imageSmoothingEnabled = false;
    O.drawImage(img, X, Y, w, w);
    gorroRetrato(X, Y, w);
    O.strokeStyle = '#0e1430';
    O.lineWidth = 24;
    O.strokeRect(X, Y, w, w);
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

// ------------------------------------------------------------------ o quadro
type Item = { z: number; draw: () => { x: number; top: number } | undefined; lv?: number };
export function draw(t: number) {
    O.setTransform(1, 0, 0, 1, 0, 0);
    if (t >= T.black) return endCard(t);

    L.imageSmoothingEnabled = false;
    L.drawImage(bg, 0, 0);
    const knock = T.knocks.findIndex((k) => t >= k && t < k + 0.2);
    door(t, clamp((t - T.surprise) / 0.25), knock >= 0 ? 1.5 : 0);

    const items: Item[] = [];
    const add = (z: number, draw: Item['draw'], lv?: number) => items.push({ z, draw, lv });

    // o nosso Tauros (com a estrela do vovô depois que ganhou)
    const h = hero(t);
    const starLv = t >= g0(1) + BAR + BEAT ? 10 : t >= g0(1) + BAR ? 5 : 0;
    add(h.y, () => sprite(128, h.anim, h.row, h.i, h.x, h.y), starLv || undefined);
    // a bola: na parede, sozinho; na festa, no pé dele até o gol
    if (t < at(4)) {
        const p = (t / BEAT) % 2;
        const by = p < 1 ? lerp(76, ALONE.y - 6, p) : lerp(ALONE.y - 6, 76, p - 1);
        add(by, () => {
            ball(ALONE.x + 2, by, 4);
            return undefined;
        });
    } else if (t >= T.party && t < T.goal + 0.3) {
        const shotT = at(20, 2.9);
        const y = t < shotT ? partyY(t) - 12 : lerp(partyY(shotT) - 12, 58, seg(t, shotT, T.goal));
        add(y, () => {
            ball(HERO.x + (t < shotT ? Math.sin(t * 20) * 3 : 0), y, t < shotT ? 0 : 6);
            return undefined;
        });
    }
    // a família
    FAM.forEach((_, k) => {
        const r = relative(t, k);
        if (!r) return;
        // os primos e os tios fazem a novidade deles no compasso B do presente
        if (t < T.party) {
            const tocaB = g0(2) + BAR;
            if ((k === 2 || k === 3) && t >= tocaB) {
                const v = clamp((t - tocaB) / BEAT);
                const side = k === 2 ? -1 : 1;
                const x = lerp(FAM[k].x, HERO.x + side * 12, easeOut(v));
                const y = lerp(FAM[k].y, HERO.y + 34, easeOut(v));
                add(y, () => sprite(128, v < 1 ? 'Walk' : 'Hop', side < 0 ? 2 : 6, Math.floor(t * 20), x, y));
                return;
            }
            const skyB = g0(3) + BAR;
            if (k === 5 && t >= skyB - 0.1) {
                const u = t - skyB;
                const up = clamp((u + 0.1) / 0.3);
                const hh = up < 1 ? Math.sin(up * Math.PI * 0.8) * 34 + up * 14 : 18;
                const x = lerp(FAM[5].x, FAM[4].x, up);
                add(FAM[4].y + 0.5, () =>
                    sprite(128, u < 0.2 ? 'Hop' : u < 0.7 ? 'Shoot' : 'Hop', 4, Math.floor(Math.max(0, u) * 16), x, FAM[4].y, hh),
                );
                return;
            }
        }
        add(r.y, () => sprite(128, r.anim, r.row, r.i, r.x, r.y, r.h));
    });
    // os presentes: caem entre o parente e ele, tremem e abrem no "plim"
    GIFTS.forEach((g, p) => {
        const u = t - g0(p);
        if (u < -0.2 || t >= T.turn) return;
        const s = giftSpot(g);
        const fall = 0.2;
        const hh = u < 0 ? 200 * (-u / 0.2) : u < fall ? Math.abs(Math.sin(u * 16)) * 6 : 0;
        const sh = u > BEAT && u < BEAT * 2 ? Math.round(Math.sin(u * 90)) : 0;
        add(s.y, () => {
            present(s.x + sh, s.y, hh, g.c, clamp((u - BEAT * 2) / 0.1));
            return undefined;
        });
    });
    // skylab: a bola do chute do alto vai pro gol
    const skyK = g0(3) + BAR + 0.35;
    if (t > skyK && t < skyK + 0.6) {
        const v = seg(t, skyK, skyK + 0.4);
        const y = lerp(FAM[4].y - 4, 60, v);
        add(y, () => {
            ball(lerp(FAM[4].x, GOAL_X, v), y, lerp(30, 8, v));
            return undefined;
        });
    }
    // a chuva de presentes da irmãzinha
    const rain0 = g0(4) + BAR;
    if (t >= rain0 && t < T.party) {
        const s = giftSpot(GIFTS[4]);
        for (const [i, r] of RAIN.entries()) {
            const u = t - rain0 - r.d;
            if (u < 0) continue;
            const v = clamp(u / 0.45);
            const x = lerp(s.x, r.x, v);
            const y = lerp(s.y, r.y, v);
            const hh = Math.sin(v * Math.PI) * 60;
            add(y, () => {
                present(x, y, hh, r.c, clamp((u - 0.6 - i * 0.02) / 0.1));
                return undefined;
            });
        }
    }

    items.sort((a, b) => a.z - b.z);
    const heads: { x: number; top: number; lv: number }[] = [];
    for (const it of items) {
        const r = it.draw();
        if (r && it.lv) heads.push({ ...r, lv: it.lv });
    }

    // ---- câmera
    const c = shot(t);
    const S = c.S * punch(t);
    let shake = knock >= 0 ? 3 : 0;
    if (t >= T.surprise && t < T.surprise + 0.4) shake = 5;
    if (t >= T.goal && t < T.goal + 0.4) shake = 5;
    O.fillStyle = '#080a1a';
    O.fillRect(0, 0, OW, OH);
    O.save();
    O.translate(OW / 2, OH / 2);
    O.rotate(c.rot);
    O.translate(-OW / 2, -OH / 2);
    const cover = 1 + Math.abs(c.rot) * 2.4;
    const SS = S * cover;
    const cw = OW / SS;
    const ch = OH / SS;
    const sx0 = clamp(c.x - cw / 2 + Math.sin(t * 83) * shake, -40, WW + 40 - cw);
    const sy0 = clamp(c.y - ch / 2 + Math.cos(t * 71) * shake, -60, WH + 20 - ch);
    O.imageSmoothingEnabled = false;
    O.drawImage(lo, sx0, sy0, cw, ch, 0, 0, OW, OH);
    const toOut = (x: number, y: number) => [(x - sx0) * SS, (y - sy0) * SS] as const;
    // sozinho e no escuro até a surpresa: um foco no Tauros (na porta, quando batem)
    if (t < T.surprise) {
        const onDoor = t >= T.knocks[0] && t < T.who[0];
        const [fx, fy] = onDoor ? toOut(DOOR.x, 44) : toOut(ALONE.x, ALONE.y - 20);
        const r = (onDoor ? 50 : 52) * SS;
        const g = O.createRadialGradient(fx, fy, r * 0.35, fx, fy, r);
        g.addColorStop(0, 'rgb(4 6 20 / 0)');
        g.addColorStop(1, 'rgb(4 6 20 / 0.8)');
        O.fillStyle = g;
        O.fillRect(0, 0, OW, OH);
    }
    // estrela do XP em cima dele
    O.imageSmoothingEnabled = true;
    for (const hd of heads) {
        const img = imgs.get(`lv${hd.lv}`)!;
        const [px, py] = toOut(hd.x, hd.top + 6);
        const pop = hd.lv === 10 && t < g0(1) + BAR + BEAT + 0.15 ? 1.3 : 1;
        const w = 22 * SS * pop;
        O.drawImage(img, px - w / 2, py - w, w, w);
    }
    // brilho de presente abrindo
    const glows: [number, number, number][] = GIFTS.map((g, p) => {
        const s = giftSpot(g);
        return [g0(p) + BEAT * 2, s.x, s.y - 12];
    });
    for (const [i, r] of RAIN.entries()) glows.push([rain0 + r.d + 0.6 + i * 0.02, r.x, r.y - 12]);
    for (const [g, x, y] of glows) {
        const u = t - g;
        if (u < 0 || u > 0.35 || t >= T.turn) continue;
        const [px, py] = toOut(x, y);
        O.fillStyle = `rgb(255 230 120 / ${0.85 * (1 - u / 0.35)})`;
        O.beginPath();
        O.arc(px, py, (6 + u * 50) * SS, 0, Math.PI * 2);
        O.fill();
    }
    // toca aqui: o estalo
    {
        const u = t - (g0(2) + BAR + BEAT);
        if (u > 0 && u < 0.4) {
            const [px, py] = toOut(HERO.x, HERO.y + 20);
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
    // TOC na porta
    if (knock >= 0) {
        const [px, py] = toOut(DOOR.x + (knock % 2 ? 14 : -14), 30);
        label('TOC', px, py, 110, '#fff');
    }
    O.restore();

    if (t >= T.surprise) snow(t - T.surprise);
    // a carta de Natal do Tauros sai do presente da mãe e vem pra câmera
    {
        const u = t - (g0(0) + BAR);
        const img = imgs.get('tauros0');
        if (u > 0 && u < BAR && img) {
            const v = backOut(clamp(u / 0.3));
            const w = 600 * v;
            O.save();
            O.translate(OW / 2, 900);
            O.rotate(-0.06 + Math.sin(u * 4) * 0.03);
            O.imageSmoothingEnabled = true;
            O.drawImage(img, -w / 2, (-w * img.height) / img.width / 2, w, (w * img.height) / img.width);
            O.restore();
        }
    }

    // impacto: surpresa e gol
    for (const hit of [T.surprise, T.goal]) {
        if (t >= hit && t < hit + 1 / 15) invert();
        else if (t >= hit && t < hit + 0.25) flash(1 - (t - hit) / 0.25);
    }
    // closes na cara dele
    face(t, T.scared[0], T.scared[1], 'face-surprised', false);
    face(t, T.joy[0], T.joy[1], 'face-joyous', true);
    // falas
    dialog(t, T.sad[0], T.sad[1], 'TAUROS', 'face-sad', 'Natal sozinho de novo...');
    dialog(t, T.who[0], T.who[1], 'TAUROS', 'face-surprised', 'Quem é?');
    GIFTS.forEach((g, p) => {
        dialog(t, g0(p) + 0.05, g0(p) + BAR, g.name, 'face-happy', g.line);
    });
    // os carimbos: SURPRESA!, cada novidade, E MUITO MAIS!
    if (t >= T.surprise && t < T.joy[0]) stamp('SURPRESA!', t - T.surprise, 520, -0.06, true);
    GIFTS.forEach((g, p) => {
        const u = t - (g0(p) + BAR);
        if (u >= 0 && u < BAR - 0.02) stamp(g.feature, u, 430, p % 2 ? 0.05 : -0.05);
    });
    if (t >= T.more) stamp('E MUITO MAIS!', t - T.more, 520, -0.05, true);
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
    if (t >= at(23)) label('soccermon.com', 540, 1290, 64, '#fff');
    snow(u);
    // a família inteira pulando embaixo, o nosso com a estrela
    if (t >= at(23)) {
        const v = t - at(23);
        L.clearRect(0, 0, WW, WH);
        const xs = [20, 50, 80, 110, 140];
        let hero = { x: 0, top: 0 };
        xs.forEach((x, k) => {
            const r = sprite(128, 'Hop', 0, Math.floor(v * 12 + k * 3), x, 60);
            if (k === 2) hero = r;
        });
        O.imageSmoothingEnabled = false;
        O.drawImage(lo, 0, 10, 160, 70, 540 - 480, 1500, 960, 420);
        O.imageSmoothingEnabled = true;
        const star = imgs.get('lv10')!;
        O.drawImage(star, 540 - 480 + hero.x * 6 - 50, 1500 + (hero.top - 10) * 6 - 84, 100, 100);
    }
}

async function init() {
    await document.fonts.load('700 40px Galmuri11');
    gorroData = await fetch('/assets/field/gorro.json').then((r) => r.json());
    buildStage();
    await loadSheet(128);
    const named: [string, string][] = [
        ['logo', '/assets/ui/logo.svg'],
        ['face-sad', '/assets/portraits/128-sad.png'],
        ['face-surprised', '/assets/portraits/128-surprised.png'],
        ['face-joyous', '/assets/portraits/128-joyous.png'],
        ['face-happy', '/assets/portraits/128-happy.png'],
        ['tauros0', './midia/tauros0.png'],
        ...[5, 10, 20, 30, 40, 50].map((l) => [`lv${l}`, `./midia/lv${l}.png`] as [string, string]),
    ];
    await Promise.all(named.map(([k, src]) => loadImg(src).then((i) => imgs.set(k, i)).catch(() => undefined)));
    draw(Number(new URLSearchParams(location.search).get('t')) || 0);
}

// biome-ignore lint/suspicious/noExplicitAny: ponte pro quadros.mjs
(window as any).cena = { draw, DURATION, ready: init() };
