/**
 * Gorro de Natal na arte da carta Evento de Natal (PokeCard2 e a vaga da escalação). A carta usa o GIF animado de
 * Black/White (public/assets/cards), outro desenho que o PMD da quadra, então a âncora do PMD (gorro-ancoras.json) não
 * serve: cada espécie tem a sua no quadro 0 do GIF em src/data/gorro-cartas.json. O script segue a cabeça quadro a
 * quadro (o pedaço do quadro 0 em volta da aba, procurado com deslocamento em cada quadro) e grava o GIF com o gorro já
 * desenhado em public/assets/cards/natal/ (e natal/shiny/), com `pad` linhas transparentes a mais em cima pro gorro
 * caber. A carta compensa essas linhas (`cardArt` em PokeCard.tsx) e o Pokémon fica do mesmo tamanho e no mesmo lugar.
 *
 * src/data/gorro-cartas.json, por espécie: `t` desenho, `x` coluna do meio da aba, `y` linha da base da aba (px do
 * quadro 0 do GIF), `f` 1 se a ponta cai pra esquerda; o script escreve `pad` e `m` (o lado maior do GIF original).
 * Espécie sem âncora ganha uma automática (a 1ª linha larga da silhueta); acerte à mão as que ficarem fora da cabeça,
 * olhando a folha de revisão.
 *
 * Uso: npx tsx scripts/build-gorro-cartas.ts   (ONLY=25,6 refaz só essas; REVISAO=<pasta> grava folhas de revisão)
 */
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { type Ancora, type GorroTipo, gorroPos, gorroRects } from '../src/ui/ambientes/gorro-pixel';

type Carta = { t: GorroTipo; x: number; y: number; f?: 0 | 1; pad?: number; m?: number };
const FILE = 'src/data/gorro-cartas.json';
const data = JSON.parse(readFileSync(FILE, 'utf8')) as Record<string, Carta>;
const only = process.env.ONLY?.split(',');
const revisao = process.env.REVISAO;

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

/** Âncora automática: a 1ª linha (de cima pra baixo) com um trecho cheio de pelo menos 8 px é o alto da cabeça. */
function auto(g: Gif): Carta {
    for (let y = 0; y < g.h; y++) {
        let best = [0, 0];
        for (let x = 0; x < g.w; ) {
            if (!at(g, 0, x, y)) {
                x++;
                continue;
            }
            let e = x;
            while (e < g.w && at(g, 0, e, y)) e++;
            if (e - x > best[1] - best[0]) best = [x, e];
            x = e;
        }
        const w = best[1] - best[0];
        if (w >= 8) {
            const t: GorroTipo = w >= 18 ? 'grande' : w <= 9 ? 'curto' : 'longo';
            return { t, x: Math.floor((best[0] + best[1]) / 2), y: y + 3 };
        }
    }
    return { t: 'longo', x: Math.floor(g.w / 2), y: 3 };
}

const asAncora = (c: Carta): Ancora => ({ t: c.t, f: c.f, p: [[c.x, c.y]] });

/**
 * Onde a cabeça do quadro 0 foi parar em cada quadro: o deslocamento [dx, dy] em que o pedaço em volta da aba casa
 * melhor (forma pesa mais que cor), perto do deslocamento do quadro anterior.
 */
function track(g: Gif, c: Carta, R = 14) {
    const pos = gorroPos(asAncora(c), 0);
    const out: number[][] = [[0, 0]];
    let prev = [0, 0];
    for (let f = 1; f < g.n; f++) {
        let best = prev;
        let bestErr = Number.POSITIVE_INFINITY;
        for (let dy = -R; dy <= R; dy++)
            for (let dx = -R; dx <= R; dx++) {
                let err = 0;
                for (let y = c.y - 6; y <= c.y + 12; y++)
                    for (let x = pos.x - 6; x < pos.x + pos.w + 6; x++) {
                        const u = at(g, 0, x, y);
                        const v = at(g, f, x + dx, y + dy);
                        if (!u !== !v) err += 2;
                        else if (u !== v) err += 1;
                    }
                const e = err + (Math.abs(dx - prev[0]) + Math.abs(dy - prev[1])) * 1;
                if (e < bestErr) {
                    bestErr = e;
                    best = [dx, dy];
                }
            }
        // sem flutuar: a aba encosta no corpo (algum pixel até 2 linhas acima ou 1 abaixo da base)
        const touches = ([dx, dy]: number[]) => {
            for (let y = c.y + dy - 2; y <= c.y + dy + 1; y++)
                for (let x = pos.x + dx + 2; x < pos.x + dx + pos.w - 2; x++) if (at(g, f, x, y)) return true;
            return false;
        };
        for (let k = 0; k < R && !touches(best); k++) best = [best[0], best[1] + 1];
        out.push(best);
        prev = best;
    }
    return out;
}

/** O GIF com o gorro em cada quadro, `pad` linhas a mais em cima. */
async function write(g: Gif, c: Carta, moves: number[][], pad: number, file: string) {
    const pos = gorroPos(asAncora(c), 0);
    const { w: gw, rects } = gorroRects(pos.tipo, pos.flip);
    const H = g.h + pad;
    const buf = Buffer.alloc(g.w * H * g.n * 4);
    for (let f = 0; f < g.n; f++) {
        g.px.copy(buf, (f * H + pad) * g.w * 4, f * g.h * g.w * 4, (f + 1) * g.h * g.w * 4);
        const hx = Math.max(0, Math.min(g.w - gw, pos.x + moves[f][0]));
        const hy = pos.y + moves[f][1] + pad;
        for (const r of rects) {
            const rgb = Number.parseInt(r.c.slice(1), 16);
            for (let x = r.x; x < r.x + r.w; x++) {
                const i = ((f * H + hy + r.y) * g.w + hx + x) * 4;
                buf[i] = rgb >> 16;
                buf[i + 1] = (rgb >> 8) & 255;
                buf[i + 2] = rgb & 255;
                buf[i + 3] = 255;
            }
        }
    }
    await sharp(buf, { raw: { width: g.w, height: H * g.n, channels: 4, pageHeight: H } })
        .gif({ delay: g.delay, loop: g.loop, dither: 0, effort: 10, reuse: false, keepDuplicateFrames: true })
        .toFile(file);
    return buf;
}

mkdirSync('public/assets/cards/natal/shiny', { recursive: true });
const sheet: { id: string; png: Buffer; w: number; h: number }[] = [];
for (let id = 1; id <= 151; id++) {
    const key = String(id);
    if (only && !only.includes(key)) continue;
    const g = await readGif(`public/assets/cards/${id}.gif`);
    const c = data[key] ?? auto(g);
    const moves = track(g, c);
    const pos = gorroPos(asAncora(c), 0);
    const pad = Math.max(0, -Math.min(...moves.map(([, dy]) => pos.y + dy)));
    data[key] = { t: c.t, x: c.x, y: c.y, ...(c.f ? { f: c.f } : {}), pad, m: Math.max(g.w, g.h) };
    const buf = await write(g, c, moves, pad, `public/assets/cards/natal/${id}.gif`);
    const s = await readGif(`public/assets/cards/shiny/${id}.gif`);
    // o shiny é o mesmo desenho recolorido: mesmo movimento (se o GIF bater)
    const same = s.w === g.w && s.h === g.h && s.n === g.n;
    await write(s, c, same ? moves : track(s, c), pad, `public/assets/cards/natal/shiny/${id}.gif`);
    if (revisao) {
        const H = g.h + pad;
        // quadro 0 e o quadro em que a cabeça mais se mexeu, lado a lado
        const far = moves.reduce(
            (b, m, i) => (Math.abs(m[0]) + Math.abs(m[1]) > Math.abs(moves[b][0]) + Math.abs(moves[b][1]) ? i : b),
            0,
        );
        const frame = (f: number) =>
            sharp(buf.subarray(f * H * g.w * 4, (f + 1) * H * g.w * 4), { raw: { width: g.w, height: H, channels: 4 } })
                .resize(g.w * 3, H * 3, { kernel: 'nearest' })
                .png()
                .toBuffer();
        const [a, b] = await Promise.all([frame(0), frame(far)]);
        const png = await sharp({ create: { width: g.w * 6 + 4, height: H * 3, channels: 4, background: '#3a3a55' } })
            .composite([
                { input: a, left: 0, top: 0 },
                { input: b, left: g.w * 3 + 4, top: 0 },
            ])
            .png()
            .toBuffer();
        sheet.push({ id: key, png, w: g.w * 6 + 4, h: H * 3 });
    }
    if (id % 10 === 0) console.log('espécie', id);
}

writeFileSync(
    FILE,
    `{\n${Object.entries(data)
        .sort(([a], [b]) => Number(a) - Number(b))
        .map(([id, v]) => `    "${id}": ${JSON.stringify(v)}`)
        .join(',\n')}\n}\n`,
);
if (revisao) {
    mkdirSync(revisao, { recursive: true });
    // folhas de 16 espécies, com o número em cima de cada uma
    for (let p = 0; p * 16 < sheet.length; p++) {
        const part = sheet.slice(p * 16, p * 16 + 16);
        const cols = 4;
        const cw = Math.max(...part.map((s) => s.w)) + 12;
        const ch = Math.max(...part.map((s) => s.h)) + 30;
        const comps = part.flatMap((s, i) => [
            { input: s.png, left: (i % cols) * cw, top: Math.floor(i / cols) * ch + 26 },
            {
                input: Buffer.from(
                    `<svg width="80" height="24"><text x="2" y="20" font-size="20" fill="#fff" font-family="sans-serif">${s.id}</text></svg>`,
                ),
                left: (i % cols) * cw,
                top: Math.floor(i / cols) * ch,
            },
        ]);
        await sharp({
            create: {
                width: cw * cols,
                height: ch * Math.ceil(part.length / cols),
                channels: 4,
                background: '#22222e',
            },
        })
            .composite(comps)
            .png()
            .toFile(`${revisao}/folha-${String(p + 1).padStart(2, '0')}.png`);
    }
}
console.log('gorro-cartas.json e cards/natal:', Object.keys(data).length, 'espécies');
