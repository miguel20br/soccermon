// Os olhinhos de ponto do Ditto disfarçado: a dittoEyes() da v0101 (src/ui/components/DittoMask.tsx), copiada sem os tipos,
// e o pintor que repinta uma imagem RGBA (o sprite da carta, o quadro da folha PMD ou o retrato) com as caixas dos olhos.
export function dittoEyes(rgba, w, h, boxes, ponto) {
    const at = (x, y) => (y * w + x) * 4;
    const inside = (x, y) => x >= 0 && y >= 0 && x < w && y < h;
    const solid = (x, y) => inside(x, y) && rgba[at(x, y) + 3] >= 128;
    const lum = (x, y) => {
        const i = at(x, y);
        return 0.3 * rgba[i] + 0.59 * rgba[i + 1] + 0.11 * rgba[i + 2];
    };
    const dist = (x, y, c) => {
        const i = at(x, y);
        return Math.abs(rgba[i] - c[0]) + Math.abs(rgba[i + 1] - c[1]) + Math.abs(rgba[i + 2] - c[2]);
    };
    const s = ponto ?? (w >= 64 ? 3 : 2); // `ponto`: o tamanho do ponto (no quadro PMD da quadra, 1 px)
    return boxes.map(([x0, y0, x1, y1]) => {
        // a pele: a cor mais comum logo em volta da caixa (nem contorno escuro nem brilho)
        const count = new Map();
        for (let y = y0 - 2; y <= y1 + 2; y++)
            for (let x = x0 - 2; x <= x1 + 2; x++) {
                if (!solid(x, y) || (x >= x0 && x <= x1 && y >= y0 && y <= y1) || lum(x, y) < 60) continue;
                const i = at(x, y);
                const c = [rgba[i], rgba[i + 1], rgba[i + 2]];
                const k = c.join();
                count.set(k, { n: (count.get(k)?.n ?? 0) + 1, c });
            }
        const skin = [...count.values()].sort((a, b) => b.n - a.n)[0]?.c;
        // o olho: pixel da caixa longe da pele e cercado de pixel (o contorno de fora fica)
        const eye = new Set();
        if (skin)
            for (let y = y0; y <= y1; y++)
                for (let x = x0; x <= x1; x++) {
                    if (!solid(x, y) || dist(x, y, skin) < 60) continue;
                    // na beira do sprite só sai o que não é contorno (o contorno escuro fica)
                    let shut = true;
                    for (let dy = -1; dy <= 1 && shut; dy++)
                        for (let dx = -1; dx <= 1; dx++) if (!solid(x + dx, y + dy)) shut = false;
                    if (shut || lum(x, y) >= 60) eye.add(y * w + x);
                }
        const pixels = [];
        let cx = 0;
        let cy = 0;
        for (const k of eye) {
            const x = k % w;
            const y = Math.floor(k / w);
            cx += x;
            cy += y;
            // o vizinho de pele mais perto (fora do olho, perto da cor da pele)
            let best = null;
            for (let r = 1; r <= 4 && !best; r++)
                for (let dy = -r; dy <= r && !best; dy++)
                    for (let dx = -r; dx <= r && !best; dx++) {
                        const nx = x + dx;
                        const ny = y + dy;
                        if (!solid(nx, ny) || eye.has(ny * w + nx) || dist(nx, ny, skin) >= 60) continue;
                        const i = at(nx, ny);
                        best = [rgba[i], rgba[i + 1], rgba[i + 2]];
                    }
            const c = best ?? skin;
            pixels.push({ x, y, fill: `rgb(${c[0]},${c[1]},${c[2]})` });
        }
        const n = eye.size || 1;
        const mx = eye.size ? cx / n : (x0 + x1) / 2;
        const my = eye.size ? cy / n : (y0 + y1) / 2;
        return { pixels, dot: { x: Math.round(mx - (s - 1) / 2), y: Math.round(my - (s - 1) / 2), s } };
    });
}


/** Repinta `rgba` (Buffer RGBA de w x h) com os olhos de ponto do Ditto nas `boxes` (como a dittoSprite() do jogo). */
export function pintaOlhos(rgba, w, h, boxes, ponto) {
    for (const { pixels, dot } of dittoEyes(rgba, w, h, boxes, ponto)) {
        for (const p of pixels) {
            const [r, g, b] = p.fill.match(/\d+/g).map(Number);
            rgba.set([r, g, b, 255], (p.y * w + p.x) * 4);
        }
        for (let y = dot.y; y < dot.y + dot.s; y++) for (let x = dot.x; x < dot.x + dot.s; x++) rgba.set([16, 16, 24, 255], (y * w + x) * 4);
    }
    return rgba;
}
