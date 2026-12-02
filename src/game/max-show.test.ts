import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { MAX_EXTRA } from './max-sfx';
import { MAX_CHARGE_MS, MAX_N12, SD_FLIGHT, sdFlightFactor } from './max-show';

// a tabela é pura; o Phaser só entra quando há cena (no Node ele nem carrega)
vi.mock('phaser', () => ({ default: {} }));

describe('golpe máximo N1/N2 e bicuda na escada (max-show.ts)', () => {
    it('não alonga a partida: N1 como antes (0,2 s), N2 e bicuda no máximo +0,2 s', () => {
        expect(MAX_CHARGE_MS[1]).toBe(200);
        expect(MAX_CHARGE_MS[2]).toBe(300);
        expect(MAX_N12.closeMs).toBeLessThanOrEqual(200);
    });

    it('o letreiro fica parado tempo de ler (pelo menos 1,2 s) e o close sai antes dele entrar', () => {
        expect(MAX_N12.tagMs).toBeGreaterThanOrEqual(1200);
        expect(MAX_N12.whipMs).toBeLessThan(MAX_N12.tagMs);
    });

    it('a história do tipo no voo é menor que a do N3 (1) e a bicuda leva o rastro mais grosso no N2', () => {
        for (const k of Object.values(MAX_N12.story)) {
            expect(k).toBeGreaterThan(0);
            expect(k).toBeLessThan(1);
        }
        expect(MAX_N12.trail[2]).toBeGreaterThan(MAX_N12.trail[1]);
    });
});

describe('bicuda do duelo sem travar na boca do gol (02/12/2026)', () => {
    // Miguel: "antes dela entrar no gol ela dá uma travada. Sempre isso." A câmera lenta pesava pra 0,17 nos 8 m finais
    // e a bola ficava mais de 1 s quase parada na frente da rede
    it('a câmera lenta é só na saída do pé: perto do gol a bola nunca anda mais devagar que no meio', () => {
        expect(sdFlightFactor(0, 30)).toBe(SD_FLIGHT.depart);
        for (let since = SD_FLIGHT.departTicks + 2; since < 60; since++)
            for (let m = 0; m <= 40; m += 0.5)
                expect(sdFlightFactor(since, m)).toBeGreaterThanOrEqual(SD_FLIGHT.cruise);
    });

    it('entra no gol em velocidade cheia, acelerando nos metros finais', () => {
        expect(sdFlightFactor(20, 0)).toBe(1);
        let prev = 0;
        for (let m = 12; m >= 0; m -= 0.5) {
            const f = sdFlightFactor(20, m);
            expect(f).toBeGreaterThanOrEqual(prev);
            prev = f;
        }
    });

    it('a rede tem som próprio, tocado no gol da bicuda (duelo e N1/N2)', () => {
        expect(MAX_EXTRA).toContain('rede');
        const scene = readFileSync('src/game/scenes/MatchScene.ts', 'utf8');
        const goal = scene.slice(scene.indexOf('private showdownGoal('), scene.indexOf('private maxShow('));
        expect(goal).toContain("playMax('rede')");
        expect(scene).toMatch(/e\.type === 'goal' && m\.level < 3 && this\.maxRun\?\.bicuda\) playMax\('rede'\)/);
    });
});
