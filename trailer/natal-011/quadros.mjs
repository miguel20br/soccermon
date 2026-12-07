// Quadros da cena em instantes escolhidos (storyboard) ou o vídeo inteiro quadro a quadro.
// Uso: PORTA=8192 node trailer/natal-011/quadros.mjs <pasta> [t1 t2 ...]   (sem tempos: todos os quadros a 30/s)
import { mkdirSync, writeFileSync } from 'node:fs';
import { chromium } from '/home/bartolomeu/.npm/_npx/9833c18b2d85bc59/node_modules/playwright/index.mjs';
const [dir, ...ts] = process.argv.slice(2);
mkdirSync(dir, { recursive: true });
const b = await chromium.launch({
    headless: true,
    executablePath:
        '/home/bartolomeu/.cache/ms-playwright/chromium_headless_shell-1248/chrome-headless-shell-linux64/chrome-headless-shell',
});
const p = await b.newPage({ viewport: { width: 600, height: 1000 } });
p.on('pageerror', (e) => console.log('ERR', e.message));
await p.goto(`http://localhost:${process.env.PORTA ?? '8192'}/trailer/natal-011/cena.html`);
await p.waitForFunction(() => window.cena?.ready);
await p.evaluate(() => window.cena.ready);
const FPS = 30;
const dur = await p.evaluate(() => window.cena.DURATION);
const times = ts.length ? ts.map(Number) : Array.from({ length: Math.round(dur * FPS) }, (_, i) => i / FPS);
for (const [i, t] of times.entries()) {
    const data = await p.evaluate((t) => {
        window.cena.draw(t);
        return document.getElementById('c').toDataURL('image/png');
    }, t);
    const name = ts.length ? `t${String(t).replace('.', '_')}.png` : `${String(i + 1).padStart(5, '0')}.png`;
    writeFileSync(`${dir}/${name}`, Buffer.from(data.split(',')[1], 'base64'));
}
console.log('quadros', times.length);
await b.close();
