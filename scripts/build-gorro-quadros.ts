/**
 * Gorro de Natal (src/ui/ambientes/Gorro.tsx e src/game/gorro-quadra.ts): a cabeça sobe, desce e muda de lugar a
 * cada quadro, e o gorro parado no quadro 0 afundava nos olhos ou flutuava. Este script segue a cabeça quadro a
 * quadro: pega o pedaço do quadro Idle 0 logo embaixo da aba (a âncora de src/data/gorro-ancoras.json) e procura o
 * deslocamento (dx, dy) em que ele casa melhor em cada quadro de cada animação, nas 8 direções.
 *
 * Duas saídas:
 * - src/data/gorro-quadros.json (menus): folha do menu, Idle, Pose e Walk.
 *   { id: { Idle: [dir][dx0, dy0, dx1, dy1, ...], ... } }, deslocamento a partir da âncora da direção.
 * - public/assets/field/gorro.json (partida, carregado só com carta de Natal em campo): folha da quadra e a extra,
 *   TODAS as animações (Idle, Walk, Attack, Shoot, Hop, Hurt, Charge, Swing, Pose, Trip, Sleep, Sit, Eat, Faint).
 *   { id: { t: desenho, a: { Anim: [linha][x0, y0, espelho0, x1, ...] } } }, o canto do gorro em px do quadro (no
 *   giro do chute ou da comemoração a cabeça vira pra outra direção no meio da animação: cada quadro tem o seu lado).
 *
 * Uso: npx tsx scripts/build-gorro-quadros.ts   (rode de novo ao mexer numa âncora; os testes do gorro cobram; suba o
 * `v` do GORRO_URL em src/game/gorro-quadra.ts, que o /assets fica 1 semana no cache)
 * ONLY=1,25 refaz só essas espécies (~4 s cada).
 */
import { readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import ANCORAS from '../src/data/gorro-ancoras.json' with { type: 'json' };
import FEET from '../src/data/sprite-feet.json' with { type: 'json' };
import { type Ancora, gorroPos } from '../src/ui/ambientes/gorro-pixel';

/**
 * Um quadro: o RGB de cada pixel (0 = transparente), w x h, e `body`: só os pedaços grandes do desenho (as gotinhas de
 * susto do Hurt, faíscas e outros pixels soltos ficam de fora; os 3 corpos do Magneton ficam).
 */
type Frame = { w: number; h: number; c: Int32Array; body: Uint8Array };

function bodyOf(w: number, h: number, c: Int32Array) {
    const comp = new Int32Array(w * h).fill(-1);
    const sizes: number[] = [];
    for (let i = 0; i < w * h; i++) {
        if (!c[i] || comp[i] >= 0) continue;
        const id = sizes.length;
        const stack = [i];
        comp[i] = id;
        let n = 0;
        while (stack.length) {
            const k = stack.pop() as number;
            n++;
            const x = k % w;
            for (const j of [k - w, k + w, x > 0 ? k - 1 : -1, x < w - 1 ? k + 1 : -1])
                if (j >= 0 && j < w * h && c[j] && comp[j] < 0) {
                    comp[j] = id;
                    stack.push(j);
                }
        }
        sizes.push(n);
    }
    const min = Math.max(12, Math.max(0, ...sizes) * 0.15);
    return Uint8Array.from(comp, (id) => (id >= 0 && sizes[id] >= min ? 1 : 0));
}

async function load(png: string) {
    const { data, info } = await sharp(png).raw().ensureAlpha().toBuffer({ resolveWithObject: true });
    return (x0: number, y0: number, w: number, h: number): Frame => {
        const c = new Int32Array(w * h);
        for (let y = 0; y < h; y++)
            for (let x = 0; x < w; x++) {
                const i = ((y0 + y) * info.width + x0 + x) * 4;
                c[y * w + x] = data[i + 3] ? ((data[i] << 16) | (data[i + 1] << 8) | data[i + 2]) + 1 : 0;
            }
        return { w, h, c, body: bodyOf(w, h, c) };
    };
}
const at = (f: Frame, x: number, y: number) => (x < 0 || y < 0 || x >= f.w || y >= f.h ? 0 : f.c[y * f.w + x]);
/** É corpo (pedaço grande do desenho)? */
const solid = (f: Frame, x: number, y: number) => x >= 0 && y >= 0 && x < f.w && y < f.h && f.body[y * f.w + x] === 1;
const same = (a: Frame[], b: Frame[]) =>
    a.length === b.length && a.every((f, i) => f.c.every((v, k) => v === b[i].c[k]));
const mirrored = (a: Frame[], b: Frame[]) =>
    a.length === b.length &&
    a.every((f, i) => {
        for (let y = 0; y < f.h; y++)
            for (let x = 0; x < f.w; x++) if (at(f, x, y) !== at(b[i], f.w - 1 - x, y)) return false;
        return true;
    });

/**
 * Onde a cabeça do Idle 0 (direção `d`) foi parar no quadro `f`: deslocamento em px do quadro do Idle, já com o
 * alinhamento das duas folhas (meio do quadro e linha do pé: `bx`, `by`). Devolve [dx, dy, erro].
 */
function follow(
    idle0: Frame,
    an: Ancora,
    d: number,
    f: Frame,
    bx: number,
    by: number,
    R: number,
    Ry = R,
    /** Canto do gorro no quadro anterior (px do quadro): a cabeça anda pouco de um quadro pro outro. */
    prev?: number[],
) {
    const g = gorroPos(an, d);
    const [, hy] = an.p[d];
    let best = [0, 0];
    let bestErr = Number.POSITIVE_INFINITY;
    let bestRaw = 0;
    for (let dy = -Ry; dy <= Ry; dy++)
        for (let dx = -R; dx <= R; dx++) {
            let err = 0;
            for (let y = hy - 4; y <= hy + 8; y++)
                for (let x = g.x - 2; x < g.x + g.w + 2; x++) {
                    const u = at(idle0, x, y);
                    const v = at(f, x + bx + dx, y + by + dy);
                    // forma pesa mais que cor (o sombreado muda entre quadros)
                    if (!u !== !v) err += 2;
                    else if (u !== v) err += 1;
                }
            // empate: o menor deslocamento; seguindo a animação, perto de onde a cabeça estava no quadro anterior (o
            // giro do Machoke casava a cabeça no ombro do outro lado)
            const jump = prev ? Math.abs(g.x + bx + dx - prev[0]) + Math.abs(g.y + by + dy - prev[1]) : 0;
            const e = err + (Math.abs(dx) + Math.abs(dy)) * 0.01 + jump * SALTO;
            if (e < bestErr) {
                bestErr = e;
                bestRaw = err;
                best = [dx, dy];
            }
        }
    // sem flutuar: a aba tem que encostar no corpo (algum pixel até 2 linhas acima ou 1 abaixo da base); se o
    // casamento errou pra cima (pose muito diferente), desce até encostar
    const touches = (dx: number, dy: number) => {
        const yb = hy + by + dy;
        for (let y = yb - 2; y <= yb + 1; y++)
            for (let x = g.x + bx + dx + 2; x < g.x + bx + dx + g.w - 2; x++) if (solid(f, x, y)) return true;
        return false;
    };
    while (!touches(best[0], best[1]) && best[1] < Ry + 12) best[1]++;
    // sem afundar no corpo: no meio da aba, a cabeça começa tantas linhas acima da base quanto no Idle 0 (`fundo`).
    // Pose muito diferente (o soco de frente do Machamp) casava o gorro no peito, com a cabeça inteira em cima: sobe
    // até a mesma fundura no topo da silhueta
    const t = perch(idle0, an, d, f, bx, best[0]);
    if (t !== null && hy + by + best[1] - t > 3) best[1] = t - hy - by;
    // [dx, dy, erro, erro com o salto, encosta no corpo (1) ou desceu até o fim sem achar nada (0)]
    return [best[0], best[1], bestRaw, bestErr, touches(best[0], best[1]) ? 1 : 0];
}

/**
 * Topo do corpo nas colunas x0-1 a x0+1 do quadro (as gotinhas de susto do Hurt e outros pixels soltos no alto não
 * contam).
 */
function topo(fr: Frame, x0: number) {
    let t = Number.POSITIVE_INFINITY;
    for (let x = x0 - 1; x <= x0 + 1; x++)
        for (let y = 0; y < fr.h; y++)
            if (solid(fr, x, y)) {
                t = Math.min(t, y);
                break;
            }
    return t;
}

/**
 * A linha da base da aba (px do quadro) com o gorro no deslocamento `dx`, apoiado no topo da silhueta com a mesma
 * fundura do Idle 0 (quanto a aba desce abaixo do topo da cabeça no meio do gorro); null se não tem corpo ali.
 */
function perch(idle0: Frame, an: Ancora, d: number, f: Frame, bx: number, dx: number) {
    const g = gorroPos(an, d);
    const meio = g.x + Math.floor(g.w / 2);
    const fundo = an.p[d][1] - topo(idle0, meio);
    const t = topo(f, meio + bx + dx);
    return Number.isFinite(fundo) && Number.isFinite(t) ? t + fundo : null;
}

/** Erro por pixel do pedaço da cabeça acima do qual a cabeça "virou" (giro do chute, costas na comemoração). */
const VIROU = 0.45;
/** Quanto custa (em erro) cada px que o gorro pula de um quadro pro outro. */
const SALTO = 3;
/** Erro por pixel acima do qual nenhuma direção achou a cabeça. */
const PERDIDO = 0.55;

/**
 * Segue a cabeça em todas as linhas de uma animação. `rows[r]` são os quadros da linha r (8 direções, ou só a 0); a
 * linha é da direção r do Idle, menos quando repete a 0 ou a 4 (a Pose do PMD repete a frente nas direções de lado).
 * Com `turn`, um quadro em que a cabeça não casa (o giro do chute do Machoke) procura nas outras 7 direções do Idle e
 * fica com a que casa melhor. Devolve, por linha e quadro, a direção usada e o deslocamento [d, dx, dy] (com bx/by).
 */
function track(idle: Frame[], an: Ancora, rows: Frame[][], bx: number, by: number, R: number, Ry = R, turn = false) {
    const ref = rows.map((fr, r) => (r === 0 ? 0 : same(fr, rows[0]) ? 0 : rows[4] && same(fr, rows[4]) ? 4 : r));
    const errs: number[] = [];
    const out = rows.map((fr, r) => {
        errs[r] = 0;
        const g0 = gorroPos(an, ref[r]);
        let prev = turn ? [g0.x + bx, g0.y + by] : undefined;
        let lastD = ref[r];
        return fr.map((f) => {
            const area = (g0.w + 4) * 13;
            // gorro que não encosta em corpo nenhum perde de qualquer um que encoste
            const score = (o: number[]) => o[3] + (o[4] ? 0 : 1e6);
            const run = (p?: number[]): [number, number[]] => {
                let k0 = ref[r];
                let o = follow(idle[k0], an, k0, f, bx, by, R, Ry, p);
                if (turn && (o[2] / area > VIROU || !o[4]))
                    for (let k = 0; k < 8; k++) {
                        if (k === ref[r]) continue;
                        const ok = follow(idle[k], an, k, f, bx, by, R, Ry, p);
                        if (score(ok) < score(o)) [k0, o] = [k, ok];
                    }
                return [k0, o];
            };
            let [d, o] = run(prev);
            // o bote do Bellsprout leva o corpo longe de onde a cabeça estava: sem achar corpo perto, procura sem o salto
            if (prev && !o[4]) [d, o] = run();
            let [dx, dy, e] = o;
            // nenhuma direção casa (cabeça de lado no meio do giro, deitado): fica onde estava, apoiado no topo do corpo
            // (só se ali, perto da altura de antes, tem corpo; senão vale o casamento)
            if (prev && e / area > PERDIDO) {
                const gp = gorroPos(an, lastD);
                const px = prev[0] - gp.x - bx;
                const yb = perch(idle[lastD], an, lastD, f, bx, px);
                if (yb !== null && Math.abs(yb - (prev[1] + gp.h - 1)) <= 6) {
                    d = lastD;
                    dx = px;
                    dy = yb - an.p[d][1] - by;
                }
            }
            lastD = d;
            errs[r] += e;
            const g = gorroPos(an, d);
            if (prev) prev = [g.x + dx + bx, g.y + dy + by];
            return [d, dx + bx, dy + by];
        });
    });
    // folha espelhada (a direita é a esquerda virada, quadro a quadro): vale o lado que casou melhor, espelhado no
    // outro. Uma pose muito diferente do quadro 0 (o Pikachu de lado) às vezes engana um lado só.
    const pairs: [number, number][] = [];
    for (const [r, l] of [
        [1, 7],
        [2, 6],
        [3, 5],
    ]) {
        if (!rows[l] || ref[r] !== r || ref[l] !== l || !mirrored(rows[r], rows[l])) continue;
        pairs.push(errs[r] <= errs[l] ? [r, l] : [l, r]);
    }
    return { ref, out, pairs };
}

/** Menus: deslocamento [dx0, dy0, ...] a partir da âncora da direção da linha (sem giro). */
function relative(t: ReturnType<typeof track>, bx: number) {
    const out = t.out.map((fr) => fr.flatMap(([, dx, dy]) => [dx, dy]));
    // o deslocamento da cabeça muda de sinal; o `bx` do alinhamento é o mesmo dos dois lados
    for (const [good, bad] of t.pairs) out[bad] = out[good].map((v, i) => (i % 2 ? v : 2 * bx - v));
    return out;
}

/** Partida: por linha, [x0, y0, espelho0, x1, ...], o canto do gorro em px do quadro (cada quadro com o seu lado). */
function absolute(t: ReturnType<typeof track>, an: Ancora, w: number) {
    const out = t.out.map((fr) =>
        fr.flatMap(([d, dx, dy]) => {
            const g = gorroPos(an, d);
            return [g.x + dx, g.y + dy, g.flip ? 1 : 0];
        }),
    );
    const gw = gorroPos(an, 0).w;
    for (const [good, bad] of t.pairs)
        out[bad] = out[good].map((v, i) => (i % 3 === 0 ? w - gw - v : i % 3 === 2 ? 1 - v : v));
    return out;
}

const anc = ANCORAS as Record<string, Ancora>;
const feetOf = FEET as Record<string, Partial<Record<string, number>>>;
// ONLY=1,25,143: refaz só essas espécies (o resto fica como está nos dois arquivos)
const only = process.env.ONLY?.split(',');
const menuOut: Record<string, Record<string, number[][]>> = only
    ? JSON.parse(readFileSync('src/data/gorro-quadros.json', 'utf8'))
    : {};
const matchOut: Record<string, { t: string; a: Record<string, number[][]> }> = only
    ? JSON.parse(readFileSync('public/assets/field/gorro.json', 'utf8'))
    : {};

for (const [id, an] of Object.entries(anc)) {
    if (only && !only.includes(id)) continue;
    const feet = feetOf[id] ?? {};
    const footY = (anim: string, h: number, foot?: number) => (foot ?? feet[anim] ?? 0.7) * h;

    // menus: a folha do menu (Idle, Pose e Walk), deslocamento a partir da âncora
    type MenuAnim = { w: number; h: number; y: number; n: number };
    const sheet = JSON.parse(readFileSync(`public/assets/field/menu/${id}.json`, 'utf8')) as {
        anims: Record<string, MenuAnim>;
    };
    const menu = await load(`public/assets/field/menu/${id}.png`);
    const mrows = (a: MenuAnim) =>
        Array.from({ length: 8 }, (_, d) =>
            Array.from({ length: a.n }, (_, f) => menu(f * a.w, a.y + d * a.h, a.w, a.h)),
        );
    const idleM = sheet.anims.Idle;
    const idle = mrows(idleM).map((r) => r[0]);
    menuOut[id] = {};
    for (const name of ['Idle', 'Pose', 'Walk']) {
        const a = sheet.anims[name];
        if (!a) continue;
        const bx = Math.round((a.w - idleM.w) / 2);
        const by = Math.round(footY(name, a.h) - footY('Idle', idleM.h));
        // menus: a Pose de lado é a de frente (Gorro.tsx), então segue cada linha pela própria direção
        const rows = mrows(a);
        menuOut[id][name] = relative(track(idle, an, rows, bx, by, name === 'Idle' ? 9 : 12), bx);
    }

    // partida: a folha da quadra e a extra, todas as animações, canto do gorro em px do quadro
    matchOut[id] = { t: an.t, a: {} };
    for (const dir of ['', 'extra/']) {
        const atlas = JSON.parse(readFileSync(`public/assets/field/${dir}${id}.json`, 'utf8')) as {
            frames: Record<string, { frame: { x: number; y: number; w: number; h: number } }>;
            anims?: Record<string, { foot?: number }>;
        };
        const img = await load(`public/assets/field/${dir}${id}.png`);
        const anims: Record<string, Frame[][]> = {};
        for (const [name, { frame: r }] of Object.entries(atlas.frames)) {
            const [anim, row, i] = name.split('/');
            anims[anim] ??= [];
            anims[anim][Number(row)] ??= [];
            anims[anim][Number(row)][Number(i)] = img(r.x, r.y, r.w, r.h);
        }
        for (const [name, rows] of Object.entries(anims)) {
            const { w, h } = rows[0][0];
            const bx = Math.round((w - idleM.w) / 2);
            const by = Math.round(footY(name, h, atlas.anims?.[name]?.foot) - footY('Idle', idleM.h));
            const R = name === 'Idle' || name === 'Walk' ? 9 : 16;
            // no pulo (Hop) a cabeça sobe muito mais que o resto
            const t = track(idle, an, rows, bx, by, R, name === 'Hop' ? 40 : R, name !== 'Idle' && name !== 'Walk');
            matchOut[id].a[name] = absolute(t, an, w);
        }
    }
    if (Number(id) % 10 === 0) console.log('espécie', id);
}

const lines = (o: Record<string, unknown>) =>
    `{\n${Object.entries(o)
        .sort(([a], [b]) => Number(a) - Number(b))
        .map(([id, v]) => `    "${id}": ${JSON.stringify(v)}`)
        .join(',\n')}\n}\n`;
writeFileSync('src/data/gorro-quadros.json', lines(menuOut));
writeFileSync(
    'public/assets/field/gorro.json',
    JSON.stringify(Object.fromEntries(Object.entries(matchOut).sort(([a], [b]) => Number(a) - Number(b)))),
);
console.log('gorro-quadros.json e field/gorro.json:', Object.keys(menuOut).length, 'espécies');
