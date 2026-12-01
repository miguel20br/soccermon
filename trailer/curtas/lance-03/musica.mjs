// Lance #3: a trilha de cada opção sai de uma peça dos curtas editada na partitura (editar() do trailer/curtas/musica.mjs:
// os compassos da original na ordem do clipe, as notas longas e o eco soam naturais nas emendas).
//   node trailer/curtas/lance-03/musica.mjs <pasta>   → <pasta>/<opção>.wav e musica.json (início de cada compasso, s)
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import atrasado from '../../../scripts/musica/pecas/livre-atrasado.mjs';
import foto from '../../../scripts/musica/pecas/livre-foto.mjs';
import magikarp from '../../../scripts/musica/pecas/livre-magikarp.mjs';
import { writeWav } from '../../../scripts/musica/synth.mjs';
import { editar } from '../musica.mjs';

// [peça, compassos da original, andamento novo (null = o da peça)]
export const TRILHAS = {
    // A foto do time (EP 1), 126 BPM: o tema do Vestiário (0, 1: o "ta-DÁ" cai na rede) | a canção de ninar do Jigglypuff
    // e a banda dormindo (16) | ele incha de raiva, HMPF! (17: o rabisco) | o clique e o FLASH, "tan-tan-TAAN" (22: ela olha
    // pra câmera) | SOC-CER-MON na tela final (23)
    jigglypuff: [foto, [0, 1, 16, 17, 22, 23], 126],
    // Escalaram um Magikarp no gol (EP 2), 88 e 60 BPM: o chute em câmera lenta, o coração e o pulso até o contato (20: o
    // N3 do Charizard até a defesa) | a defesa, BOING, prato e o SOC-CER-MON subindo (21: segura e devolve) | campeão,
    // palmas (22: o gol do outro lado) | a tela final (24)
    bicuda: [magikarp, [20, 21, 22, 24], null],
    // O atrasado (EP 1), 108 BPM: o funk entra e a tuba dele responde atrasada (3: o chute) | a fanfarra (10: o gol) | a
    // luz apaga, só o grilo, e a ficha cai na linha 8 (18: o "..." e o "!") | "tan-tan-TAAN" e aplauso (19: o pulo
    // atrasado) | SOC-CER-MON e a tuba ainda responde, sozinha (24)
    slowpoke: [atrasado, [3, 10, 18, 19, 24], 108],
};

if (import.meta.url === `file://${process.argv[1]}`) {
    const OUT = process.argv[2] ?? 'trailer/curtas/lance-03/midia';
    mkdirSync(OUT, { recursive: true });
    const info = {};
    for (const [nome, [peca, mapa, bpm]] of Object.entries(TRILHAS)) {
        const S = editar(peca, mapa, bpm);
        writeWav(join(OUT, `${nome}.wav`), S.render());
        info[nome] = Array.from({ length: mapa.length + 1 }, (_, b) => Math.round(S.timeOfBar(b) * 1000) / 1000);
        console.log(nome, info[nome].join(' '));
    }
    writeFileSync(join(OUT, 'musica.json'), JSON.stringify(info));
}
