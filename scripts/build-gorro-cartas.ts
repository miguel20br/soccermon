/**
 * Gorro de Natal na arte da carta Evento de Natal (PokeCard2 e a vaga da escalação). A carta usa o GIF animado de
 * Black/White (public/assets/cards), outro desenho que o PMD da quadra, então a âncora do PMD (gorro-ancoras.json) não
 * serve: cada espécie tem a sua no quadro 0 do GIF em src/data/gorro-cartas.json. O script segue a cabeça quadro a
 * quadro (o pedaço do quadro 0 em volta da aba, procurado com deslocamento em cada quadro) e grava o GIF com o gorro já
 * desenhado em public/assets/cards/natal/ (e natal/shiny/), com `pad` linhas transparentes a mais em cima pro gorro
 * caber. A carta compensa essas linhas (`cardArt` em PokeCard.tsx) e o Pokémon fica do mesmo tamanho e no mesmo lugar.
 *
 * src/data/gorro-cartas.json, por espécie: `t` desenho, `x` coluna do meio da aba, `y` linha da base da aba (px do
 * quadro 0 do GIF), `f` 1 se a ponta cai pra esquerda, `e` gorros a mais (mesmo formato, pras cabeças do Doduo e do
 * Dodrio), `o` 0 se o gorro não engole a cabeça (ver `write`), `q` quadros acertados à mão ({quadro: [dx, dy]}, deslocamento da cabeça desde o quadro 0, onde o
 * casamento erra); o script escreve `pad` e `m` (o lado maior do GIF original). Sprite grande leva gorro maior (`enorme`,
 * `grande`). Confira quadro a quadro com scripts/revisao-gorro-cartas.ts.
 *
 * Uso: npx tsx scripts/build-gorro-cartas.ts   (ONLY=25,6 refaz só essas)
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { type Ancora, GORROS, type GorroTipo, gorroPos, gorroRects } from '../src/ui/ambientes/gorro-pixel';

type Gorro = { t: GorroTipo; x: number; y: number; f?: 0 | 1; o?: 0; q?: Record<string, number[]> };
type Carta = Gorro & { e?: Gorro[]; pad?: number; m?: number };
const FILE = 'src/data/gorro-cartas.json';
const data = JSON.parse(readFileSync(FILE, 'utf8')) as Record<string, Carta>;
const only = process.env.ONLY?.split(',');

type Gif = { w: number; h: number; n: number; px: Buffer; delay: number[]; loop: number };
async function readGif(file: string): Promise<Gif> {
    const img = sharp(file, { pages: -1 });
    const m = await img.metadata();
    const px = await img.ensureAlpha().raw().toBuffer();
    const h = m.pageHeight ?? m.height ?? 0;
    return { w: m.width ?? 0, h, n: m.pages ?? 1, px, delay: m.delay ?? [], loop: m.loop ?? 0 };
}
/** Cor do pixel (0 = transparente) no quadro `f`. */
const at = (g: Gif, f: number, x: number, y: number) => {
    if (x < 0 || y < 0 || x >= g.w || y >= g.h) return 0;
    const i = ((f * g.h + y) * g.w + x) * 4;
    return g.px[i + 3] > 0 ? ((g.px[i] << 16) | (g.px[i + 1] << 8) | g.px[i + 2]) + 1 : 0;
};

const asAncora = (c: Gorro): Ancora => ({ t: c.t, f: c.f, p: [[c.x, c.y]] });

/** Linha do alto da cabeça nas colunas [x0, x1): a mediana da 1ª linha opaca de cada coluna entre y0 e y1. */
function topo(g: Gif, f: number, x0: number, x1: number, y0: number, y1: number) {
    const ys: number[] = [];
    for (let x = x0; x < x1; x++)
        for (let y = y0; y <= y1; y++)
            if (at(g, f, x, y)) {
                ys.push(y);
                break;
            }
    if (ys.length * 2 < x1 - x0) return undefined;
    return ys.sort((a, b) => a - b)[ys.length >> 1];
}

/**
 * Onde a cabeça do quadro 0 foi parar em cada quadro: o deslocamento [dx, dy] em que o pedaço da cabeça em volta da
 * aba casa melhor (forma pesa mais que cor), perto do deslocamento do quadro anterior. Depois a aba assenta no alto da
 * cabeça daquele quadro (a mesma distância do quadro 0), o que segue o estica e encolhe da animação; se no quadro 0
 * a cabeça não tem alto livre ali (outra parte do corpo por cima, como a flor do Venusaur), fica só o casamento.
 */
function track(g: Gif, c: Gorro) {
    // raio da busca: sprite grande mexe a cabeça mais longe (o Pidgeotto mergulha uns 20 px)
    const R = Math.max(14, Math.round(Math.max(g.w, g.h) * 0.22));
    const pos = gorroPos(asAncora(c), 0);
    const [cx0, cx1] = [pos.x + 2, pos.x + pos.w - 2];
    const t0 = topo(g, 0, cx0, cx1, c.y - 10, c.y + 6);
    const d0 = t0 !== undefined && t0 > c.y - 10 ? c.y - t0 : undefined;
    const out: number[][] = [[0, 0]];
    let prev = [0, 0];
    for (let f = 1; f < g.n; f++) {
        let best = prev;
        let bestErr = Number.POSITIVE_INFINITY;
        for (let dy = -R; dy <= R; dy++)
            for (let dx = -R; dx <= R; dx++) {
                let err = 0;
                for (let y = c.y - 6; y <= c.y + 16; y++)
                    for (let x = pos.x - 6; x < pos.x + pos.w + 6; x++) {
                        const u = at(g, 0, x, y);
                        const v = at(g, f, x + dx, y + dy);
                        if (!u !== !v) err += 2;
                        else if (u !== v) err += 1;
                    }
                const e = err + (Math.abs(dx - prev[0]) + Math.abs(dy - prev[1])) * 3;
                if (e < bestErr) {
                    bestErr = e;
                    best = [dx, dy];
                }
            }
        if (d0 !== undefined) {
            const y0 = c.y + best[1] - d0 - 8;
            const t = topo(g, f, cx0 + best[0], cx1 + best[0], y0, c.y + best[1] + 8);
            if (t !== undefined && t > y0) best = [best[0], t + d0 - c.y];
        }
        // sem flutuar: a aba encosta no corpo (algum pixel até 2 linhas acima ou 1 abaixo da base)
        const touches = ([dx, dy]: number[]) => {
            for (let y = c.y + dy - 2; y <= c.y + dy + 1; y++)
                for (let x = pos.x + dx + 2; x < pos.x + dx + pos.w - 2; x++) if (at(g, f, x, y)) return true;
            return false;
        };
        for (let k = 0; k < R && !touches(best); k++) best = [best[0], best[1] + 1];
        // quadro acertado à mão (`q`: quadro -> [dx, dy]) onde a cabeça muda de forma e o casamento erra
        best = c.q?.[f] ?? best;
        out.push(best);
        prev = best;
    }
    return out;
}

/**
 * O GIF com os gorros em cada quadro (`moves[i]` segue o gorro `i`), `pad` linhas a mais em cima. O gorro é oco: ele
 * veste a cabeça, com a aba na testa, e o alto da cabeça some dentro dele. Acima da aba, na largura da aba, o que é
 * cabeça (um pedaço de corpo que cabe inteiro na caixa do gorro acima da aba) e fica fora do desenho do gorro é
 * apagado; o que passa do alto ou dos lados do gorro (asa, flor, orelha comprida atrás) fica inteiro.
 * `o: 0` desliga isso na espécie (folhas em volta da cabeça, como no Ivysaur).
 */
async function write(g: Gif, gorros: Gorro[], moves: number[][][], pad: number, file: string) {
    const H = g.h + pad;
    const buf = Buffer.alloc(g.w * H * g.n * 4);
    for (let f = 0; f < g.n; f++) g.px.copy(buf, (f * H + pad) * g.w * 4, f * g.h * g.w * 4, (f + 1) * g.h * g.w * 4);
    const opaco = (f: number, x: number, y: number) =>
        x >= 0 && y >= 0 && x < g.w && y < H && buf[((f * H + y) * g.w + x) * 4 + 3] > 0;
    // primeiro apaga a cabeça engolida por todos os gorros, depois desenha (um gorro não apaga o outro)
    const apagar: number[] = [];
    gorros.forEach((c, k) => {
        if (c.o === 0) return;
        const pos = gorroPos(asAncora(c), 0);
        const rows = GORROS[pos.tipo];
        const aba = rows.findIndex((r) => r.startsWith('KW'));
        for (let f = 0; f < g.n; f++) {
            const hx = pos.x + moves[k][f][0];
            const hy = pos.y + moves[k][f][1] + pad;
            // pedaços de corpo acima da aba, na largura do gorro (4-vizinhos); só some o pedaço que cabe inteiro ali
            // dentro: se ele continua por cima do gorro ou pelos lados (asa, flor, orelha comprida), fica inteiro
            const dentro = (r: number, cx: number) => r >= 0 && r < aba && cx >= 0 && cx < pos.w;
            const visto = new Set<number>();
            for (let r0 = 0; r0 < aba; r0++)
                for (let c0 = 0; c0 < pos.w; c0++) {
                    if (visto.has(r0 * pos.w + c0) || !opaco(f, hx + c0, hy + r0)) continue;
                    const peca: number[][] = [];
                    let solta = true;
                    const fila = [[r0, c0]];
                    visto.add(r0 * pos.w + c0);
                    while (fila.length) {
                        const [r, cx] = fila.pop() as number[];
                        peca.push([r, cx]);
                        for (const [nr, nc] of [
                            [r - 1, cx],
                            [r + 1, cx],
                            [r, cx - 1],
                            [r, cx + 1],
                        ]) {
                            if (nr === aba || !opaco(f, hx + nc, hy + nr)) continue; // embaixo é a aba
                            if (!dentro(nr, nc)) solta = false;
                            else if (!visto.has(nr * pos.w + nc)) {
                                visto.add(nr * pos.w + nc);
                                fila.push([nr, nc]);
                            }
                        }
                    }
                    if (solta)
                        for (const [r, cx] of peca)
                            if (rows[r][pos.flip ? pos.w - 1 - cx : cx] === '.')
                                apagar.push(((f * H + hy + r) * g.w + hx + cx) * 4 + 3);
                }
        }
    });
    for (const i of apagar) buf[i] = 0;
    gorros.forEach((c, k) => {
        const pos = gorroPos(asAncora(c), 0);
        const { w: gw, rects } = gorroRects(pos.tipo, pos.flip);
        for (let f = 0; f < g.n; f++) {
            const hx = pos.x + moves[k][f][0];
            if (hx < 0 || hx + gw > g.w) console.warn(`  ${file} quadro ${f}: gorro cortado na borda (x ${hx})`);
            const hy = pos.y + moves[k][f][1] + pad;
            for (const r of rects) {
                const rgb = Number.parseInt(r.c.slice(1), 16);
                for (let x = Math.max(0, hx + r.x); x < Math.min(g.w, hx + r.x + r.w); x++) {
                    const i = ((f * H + hy + r.y) * g.w + x) * 4;
                    buf[i] = rgb >> 16;
                    buf[i + 1] = (rgb >> 8) & 255;
                    buf[i + 2] = rgb & 255;
                    buf[i + 3] = 255;
                }
            }
        }
    });
    await sharp(buf, { raw: { width: g.w, height: H * g.n, channels: 4, pageHeight: H } })
        .gif({ delay: g.delay, loop: g.loop, dither: 0, effort: 10, reuse: false, keepDuplicateFrames: true })
        .toFile(file);
}

mkdirSync('public/assets/cards/natal/shiny', { recursive: true });
for (let id = 1; id <= 151; id++) {
    const key = String(id);
    if (only && !only.includes(key)) continue;
    const g = await readGif(`public/assets/cards/${id}.gif`);
    const { pad: _p, m: _m, e = [], ...c } = data[key];
    const gorros = [c, ...e];
    const moves = gorros.map((h) => track(g, h));
    const pad = Math.max(0, ...gorros.flatMap((h, k) => moves[k].map(([, dy]) => -(gorroPos(asAncora(h), 0).y + dy))));
    data[key] = { ...c, ...(e.length ? { e } : {}), pad, m: Math.max(g.w, g.h) };
    await write(g, gorros, moves, pad, `public/assets/cards/natal/${id}.gif`);
    const s = await readGif(`public/assets/cards/shiny/${id}.gif`);
    // o shiny é o mesmo desenho recolorido: mesmo movimento (se o GIF bater)
    const same = s.w === g.w && s.h === g.h && s.n === g.n;
    if (!same) console.warn(`  shiny ${id} é outro GIF (${s.w}x${s.h}x${s.n} x ${g.w}x${g.h}x${g.n})`);
    await write(
        s,
        gorros,
        same ? moves : gorros.map((h) => track(s, h)),
        pad,
        `public/assets/cards/natal/shiny/${id}.gif`,
    );
    if (id % 10 === 0) console.log('espécie', id);
}

writeFileSync(
    FILE,
    `{\n${Object.entries(data)
        .sort(([a], [b]) => Number(a) - Number(b))
        .map(([id, v]) => `    "${id}": ${JSON.stringify(v)}`)
        .join(',\n')}\n}\n`,
);
console.log('gorro-cartas.json e cards/natal:', Object.keys(data).length, 'espécies');
