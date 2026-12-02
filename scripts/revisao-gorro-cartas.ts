/**
 * Folhas de revisão do gorro de Natal na arte da carta (os GIFs de scripts/build-gorro-cartas.ts): cada espécie numa
 * faixa com TODOS os quadros do GIF lado a lado, ampliados 3x sem suavizar, com número e nome. 12 espécies por folha,
 * normais e shiny em folhas separadas. Com CABECA=1 grava também folhas só da cabeça (o recorte em volta do gorro em
 * todos os quadros, 2x, sem repetir quadro quase igual ao anterior), pra conferir quadro a quadro de perto. As folhas
 * resumo-* têm o quadro 0 de cada espécie, 2x, pra ver o tamanho e o lugar do gorro de uma vez.
 *
 * Com ANTES=<pasta de GIFs com gorro de outra rodada> grava só as folhas lista-*: o quadro 0 de antes e de agora lado a
 * lado, 4x (com ONLY, a lista de uma reclamação).
 *
 * Uso: npx tsx scripts/revisao-gorro-cartas.ts <pasta>   (ONLY=25,6 só essas; CABECA=1 folhas da cabeça; NATAL=<pasta>;
 * ANTES=<pasta>)
 */
import { mkdirSync } from 'node:fs';
import sharp from 'sharp';
import POKEMON from '../src/data/pokemon.json';

const out = process.argv[2];
if (!out) throw new Error('uso: npx tsx scripts/revisao-gorro-cartas.ts <pasta>');
const only = process.env.ONLY?.split(',').map(Number);
const ids = Array.from({ length: 151 }, (_, i) => i + 1).filter((id) => !only || only.includes(id));
// NATAL=<pasta> lê os GIFs com gorro de outra pasta (ex.: os de um commit antigo, pra folha de antes)
const NATAL = process.env.NATAL ?? 'public/assets/cards/natal';
const nome = (id: number) => POKEMON.find((p) => p.id === id)?.name ?? '';

type Gif = { w: number; h: number; n: number; px: Buffer };
async function readGif(file: string): Promise<Gif> {
    const img = sharp(file, { pages: -1 });
    const m = await img.metadata();
    const px = await img.ensureAlpha().raw().toBuffer();
    return { w: m.width ?? 0, h: m.pageHeight ?? m.height ?? 0, n: m.pages ?? 1, px };
}
const frame = (g: Gif, f: number, x0 = 0, y0 = 0, w = g.w, h = g.h) => {
    const b = Buffer.alloc(w * h * 4);
    for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
            const sx = x0 + x;
            const sy = y0 + y;
            if (sx < 0 || sy < 0 || sx >= g.w || sy >= g.h) continue;
            g.px.copy(b, (y * w + x) * 4, ((f * g.h + sy) * g.w + sx) * 4, ((f * g.h + sy) * g.w + sx) * 4 + 4);
        }
    return b;
};
const big = (raw: Buffer, w: number, h: number, k: number) =>
    sharp(raw, { raw: { width: w, height: h, channels: 4 } })
        .resize(w * k, h * k, { kernel: 'nearest' })
        .png()
        .toBuffer();
const label = (s: string, w: number) =>
    Buffer.from(
        `<svg width="${w}" height="26"><text x="4" y="20" font-size="18" fill="#fff" font-family="sans-serif">${s}</text></svg>`,
    );

/** Caixa do gorro em todos os quadros: onde o GIF de Natal difere do original (descontado o `pad`). */
function gorroBox(nat: Gif, org: Gif) {
    const pad = nat.h - org.h;
    let [x0, y0, x1, y1] = [nat.w, nat.h, -1, -1];
    for (let f = 0; f < nat.n; f++)
        for (let y = 0; y < nat.h; y++)
            for (let x = 0; x < nat.w; x++) {
                const i = ((f * nat.h + y) * nat.w + x) * 4;
                const oy = y - pad;
                const j = ((f * org.h + oy) * org.w + x) * 4;
                const a = nat.px[i + 3] > 0;
                const b = oy >= 0 && org.px[j + 3] > 0;
                const diff = a !== b || (a && b && nat.px.compare(org.px, j, j + 3, i, i + 3) !== 0);
                if (!diff) continue;
                x0 = Math.min(x0, x);
                y0 = Math.min(y0, y);
                x1 = Math.max(x1, x);
                y1 = Math.max(y1, y);
            }
    return { x0, y0, x1, y1 };
}

const diffs = (a: Buffer, b: Buffer) => {
    let n = 0;
    for (let i = 0; i < a.length; i += 4) if (a.readUInt32BE(i) !== b.readUInt32BE(i)) n++;
    return n;
};

type Bloco = { png: Buffer; w: number; h: number };
async function folhas(blocos: Bloco[], por: number, file: (p: number) => string, largura: number) {
    for (let p = 0; p * por < blocos.length; p++) {
        const part = blocos.slice(p * por, p * por + por);
        let top = 0;
        const comps = part.map((b) => {
            const c = { input: b.png, left: 0, top };
            top += b.h + 8;
            return c;
        });
        await sharp({ create: { width: largura, height: top, channels: 4, background: '#22222e' } })
            .composite(comps)
            .png()
            .toFile(file(p));
    }
}

/** Uma faixa: título e os quadros (já em PNG, todos do mesmo tamanho) quebrando linha na largura da folha. */
async function faixa(titulo: string, quadros: Buffer[], fw: number, fh: number, largura: number): Promise<Bloco> {
    const cols = Math.max(1, Math.floor((largura - 4) / (fw + 4)));
    const rows = Math.ceil(quadros.length / cols);
    const h = 28 + rows * (fh + 4);
    const png = await sharp({ create: { width: largura, height: h, channels: 4, background: '#33334a' } })
        .composite([
            { input: label(titulo, largura), left: 0, top: 0 },
            ...quadros.map((q, i) => ({
                input: q,
                left: 4 + (i % cols) * (fw + 4),
                top: 28 + Math.floor(i / cols) * (fh + 4),
            })),
        ])
        .png()
        .toBuffer();
    return { png, w: largura, h };
}

mkdirSync(out, { recursive: true });
if (process.env.ANTES) {
    const blocos: Bloco[] = [];
    for (const id of ids) {
        const [a, d] = [await readGif(`${process.env.ANTES}/${id}.gif`), await readGif(`${NATAL}/${id}.gif`)];
        const [w, h] = [Math.max(a.w, d.w), Math.max(a.h, d.h)];
        // alinhados por baixo (o `pad` de cada rodada muda só a altura de cima)
        const q = async (g: Gif) => big(frame(g, 0, 0, g.h - h, w, h), w, h, 4);
        const quadros = [await q(a), await q(d)];
        blocos.push(await faixa(`#${id} ${nome(id)}: antes (rodada 1) | depois`, quadros, w * 4, h * 4, w * 8 + 12));
    }
    // duas espécies por linha quando cabem em 1560 px
    const linhas: Bloco[] = [];
    for (let i = 0; i < blocos.length; ) {
        const part = [blocos[i++]];
        if (i < blocos.length && part[0].w + blocos[i].w + 6 <= 1560) part.push(blocos[i++]);
        const h = Math.max(...part.map((b) => b.h));
        const png = await sharp({ create: { width: 1560, height: h, channels: 4, background: '#22222e' } })
            .composite(part.map((b, k) => ({ input: b.png, left: k ? part[0].w + 6 : 0, top: 0 })))
            .png()
            .toBuffer();
        linhas.push({ png, w: 1560, h });
    }
    let p = 0;
    for (let i = 0; i < linhas.length; ) {
        const part: Bloco[] = [];
        let h = 0;
        while (i < linhas.length && (part.length === 0 || h + linhas[i].h <= 1400)) {
            h += linhas[i].h + 8;
            part.push(linhas[i++]);
        }
        await folhas(part, part.length, () => `${out}/lista-${String(++p).padStart(2, '0')}.png`, 1560);
    }
    console.log('folhas lista em', out);
    process.exit(0);
}
for (const shiny of [false, true]) {
    const dir = shiny ? 'shiny/' : '';
    const blocos: Bloco[] = [];
    const cabecas: Bloco[] = [];
    const resumo: Bloco[] = [];
    for (const id of ids) {
        const nat = await readGif(`${NATAL}/${dir}${id}.gif`);
        const titulo = `#${String(id).padStart(3, '0')} ${nome(id)}${shiny ? ' shiny' : ''} (${nat.n} quadros)`;
        const quadros = await Promise.all(Array.from({ length: nat.n }, (_, f) => big(frame(nat, f), nat.w, nat.h, 3)));
        blocos.push(await faixa(titulo, quadros, nat.w * 3, nat.h * 3, 3000));
        resumo.push(
            await faixa(
                `#${id} ${nome(id)}`,
                [await big(frame(nat, 0), nat.w, nat.h, 2)],
                nat.w * 2,
                nat.h * 2,
                Math.max(nat.w * 2 + 8, 150),
            ),
        );
        if (process.env.CABECA) {
            const org = await readGif(`public/assets/cards/${dir}${id}.gif`);
            const b = gorroBox(nat, org);
            const [x0, y0] = [b.x0 - 10, b.y0 - 3];
            const [w, h] = [b.x1 - b.x0 + 21, b.y1 - b.y0 + 26];
            const cs: Buffer[] = [];
            let last: Buffer | undefined;
            for (let f = 0; f < nat.n; f++) {
                const raw = frame(nat, f, x0, y0, w, h);
                // pula o quadro quase igual ao último mostrado (menos de 2% dos pixels mudou): o gorro pular 1 px muda mais
                if (last && diffs(last, raw) < w * h * 0.02) continue;
                last = raw;
                cs.push(await big(raw, w, h, 2));
            }
            cabecas.push(await faixa(`#${id} ${nome(id)} (${cs.length}/${nat.n})`, cs, w * 2, h * 2, 1560));
        }
        if (id % 25 === 0) console.log(shiny ? 'shiny' : 'normal', id);
    }
    const sub = shiny ? 'shiny' : 'normal';
    await folhas(blocos, 12, (p) => `${out}/${sub}-${String(p + 1).padStart(2, '0')}.png`, 3000);
    // resumo: o quadro 0 de cada espécie, 2x, em linhas de até 1560 px (pra ver tamanho e lugar do gorro de uma vez)
    const linhas: Bloco[] = [];
    for (let i = 0; i < resumo.length; ) {
        const part: Bloco[] = [];
        let w = 0;
        while (i < resumo.length && (part.length === 0 || w + resumo[i].w <= 1560)) {
            w += resumo[i].w + 6;
            part.push(resumo[i++]);
        }
        const h = Math.max(...part.map((b) => b.h));
        const lefts = part.map((_, k) => part.slice(0, k).reduce((a, b) => a + b.w + 6, 0));
        const png = await sharp({ create: { width: 1560, height: h, channels: 4, background: '#22222e' } })
            .composite(part.map((b, k) => ({ input: b.png, left: lefts[k], top: 0 })))
            .png()
            .toBuffer();
        linhas.push({ png, w: 1560, h });
    }
    let r = 0;
    for (let i = 0; i < linhas.length; ) {
        const part: Bloco[] = [];
        let h = 0;
        while (i < linhas.length && (part.length === 0 || h + linhas[i].h <= 1100)) {
            h += linhas[i].h + 8;
            part.push(linhas[i++]);
        }
        await folhas(part, part.length, () => `${out}/resumo-${sub}-${String(++r).padStart(2, '0')}.png`, 1560);
    }
    if (process.env.CABECA) {
        mkdirSync(`${out}/cabeca`, { recursive: true });
        // folhas da cabeça de até ~1000 px de altura (o tamanho que dá pra olhar sem reduzir)
        let p = 0;
        for (let i = 0; i < cabecas.length; ) {
            const part: Bloco[] = [];
            let h = 0;
            while (i < cabecas.length && (part.length === 0 || h + cabecas[i].h <= 1000)) {
                h += cabecas[i].h + 8;
                part.push(cabecas[i++]);
            }
            await folhas(part, part.length, () => `${out}/cabeca/${sub}-${String(++p).padStart(2, '0')}.png`, 1560);
        }
    }
}
console.log('folhas em', out);
