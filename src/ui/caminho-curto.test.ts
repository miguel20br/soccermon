import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Caminho mais curto até jogar (frente 3 do plano de experiência, QA de 10/12/2026): o que é só ligação de tela, o
 * teste lê o código e cobra a regra (sem o conserto, falha).
 */
const src = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');

describe('caminho mais curto', () => {
    it('o menu de modos já baixa o Time Ultimate (a tela não fica vazia depois do toque)', () => {
        expect(src('../App.tsx')).toMatch(/setMenu\('on'\);[\s\S]{0,300}if \(ultimateLab\) void loadUltimate\(\)/);
    });

    it('copa em andamento abre direto nela (resumeCupDue), antes do menu de modos', () => {
        expect(src('../App.tsx')).toMatch(
            /resumeCupDue\(s, window\.location\.search\)\) \{\s+s\.go\(resumeScreenOf[\s\S]{0,200}modeMenuDue/,
        );
    });

    it('a Escalação manda os dois times pro preloadGame (os sprites vêm pro cache antes do VS)', () => {
        expect(src('../App.tsx')).toMatch(
            /screen === 'lineup'\)\s+preloadGame\(\[[^\]]*picks[\s\S]{0,80}rival\.lineup/,
        );
        expect(src('../PhaserGame.tsx')).toContain('m.warmMatch(mons)');
    });

    it('telas não importam a cena da partida em tempo de execução (ela traz o Phaser inteiro pro pedaço das telas)', () => {
        // o replay do gol pegava GAME_W/GAME_H da MatchScene: as telas da copa só abriam com o Phaser baixado, e a
        // escalação ficava em "Carregando…" quando o pedaço da partida falhava (fumaça offline, 11/12)
        const files = readdirSync(new URL('.', import.meta.url), { recursive: true, encoding: 'utf8' });
        // as telas que são Phaser elas mesmas vêm num pedaço à parte (lazy), fora do pedaço das telas
        const phaserScreens = [
            'screens/MoveLab.tsx',
            'screens/StatusLab.tsx',
            'screens/StoryLab.tsx',
            'trophy/RoomStage.tsx',
        ];
        const bad = files.filter(
            (f) => /\.tsx?$/.test(f) && /^import (?!type )[^;]*from '[./]*\/game\/scenes\//m.test(src(`./${f}`)),
        );
        expect(bad.filter((f) => !phaserScreens.includes(f))).toEqual([]);
    });
});
