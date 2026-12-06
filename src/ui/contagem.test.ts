import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { Tally } from '../store/tally';
import { tallyCounts } from '../store/tally';

/**
 * A contagem do fim da partida (0.11.0, onda 1 do "number go up"): a ordem do que conta, o "sem nada, não aparece" e o
 * Resultado e o prêmio do UT sem repetir o que ela já mostrou (ADR 0010). O que se vê ficou nos GIFs de `qa-011/contagem`.
 */
const src = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
const tally = (p: Partial<Tally> = {}): Tally => ({ key: 'k', records: [], medals: [], near: null, ...p });

describe('contagem do fim da partida', () => {
    it('o que a partida pagou vem antes das cartas; recorde e medalha, depois', () => {
        const t = tally({
            fichas: 30,
            pass: { from: 100, to: 140, step: 150, marks: [] },
            evos: [{ uid: 'a', speciesId: 1, shiny: false, role: 'ALA', from: 3, to: 5, of: 8 }],
            records: [{ id: 'bestGoals', from: 4, to: 6 }],
            medals: [{ id: 'partidas', tier: 2 }],
        });
        const c = tallyCounts(t, { n: 14 });
        expect(c.lead.map((x) => x.kind)).toEqual(['money', 'fichas', 'pass', 'evo']);
        expect(c.tail.map((x) => x.kind)).toEqual(['record', 'medal']);
    });

    it('sem nada pra contar, não aparece (nem o ₽ zero, nem a contagem de outra partida)', () => {
        expect(tallyCounts(null, { n: 0 })).toEqual({ lead: [], tail: [] });
        expect(tallyCounts(tally())).toEqual({ lead: [], tail: [] });
        const result = src('./screens/Result.tsx');
        expect(result).toMatch(/tally\?\.key === revealKey \? tally : null/);
        expect(result).toMatch(/reveals\.length \|\| count\.lead\.length \|\| count\.tail\.length/);
    });

    it('cada informação uma vez: o Resultado não repete o ₽ e o prêmio do UT não repete Fichas e passe', () => {
        expect(src('./screens/Result.tsx')).toMatch(/gainCounted=\{revealSeen === revealKey/);
        expect(src('./components/ResultHero.tsx')).toMatch(/!gainCounted \? rotaGain\(run, match\)/);
        const home = src('./ultimate/Home.tsx');
        expect(home).toMatch(/const fichasOn = !counted \|\| !last\.fichas/);
        expect(home).toMatch(/\{fichasOn && \(/);
        expect(home).toMatch(/\{passOn && \(/);
        // a contagem do UT vem antes do prêmio
        expect(home.indexOf('<MatchReveal')).toBeLessThan(home.indexOf('<PostGame'));
    });

    it('o último número (e todos, com Reduzir movimento) fica no palco: só voa quem tem um depois', () => {
        const step = src('./components/MatchCount.tsx');
        expect(step).toMatch(/const flies = !last && !reduce;/);
        expect(step).toMatch(/flies && \(beat === 'fly' \|\| beat === 'done'\) \? ' is-fly'/);
    });

    it('a arte não recomeça a entrada depois do estouro (pop, voo e fim usam a mesma animação)', () => {
        const css = src('./components/match-reveal.css');
        expect(css).toContain(':is(.b-pop, .b-fly, .b-done) .mc-art {');
        // vem depois da entrada de carimbo (mesma força: a de baixo vale)
        expect(css.indexOf(':is(.b-pop, .b-fly, .b-done) .mc-art')).toBeGreaterThan(
            css.indexOf(':is(.is-record, .is-medal) .mc-art'),
        );
    });

    it('na saída pro Resultado a explosão some (parada, ela virava um disco branco)', () => {
        expect(src('./components/match-reveal.css')).toMatch(
            /\.mr-stage\.is-leaving \.mfx-burst \{\s+visibility: hidden;/,
        );
    });

    it('curta porque se repete: até 1 s por número (um UT cheio, 8 números, em ~8 s)', () => {
        const step = src('./components/MatchCount.tsx');
        const fly = /const FLY = \[([\s\S]*?)\] as const/.exec(step)![1];
        const end = Number(/\['done', (\d+)\]/.exec(fly)![1]);
        expect(end).toBeLessThanOrEqual(1000);
        // 7 que voam + o último que fica
        const stay = Number(/const STAY = \[[\s\S]*?\['done', (\d+)\]/.exec(step)![1]);
        expect(7 * end + stay).toBeLessThanOrEqual(8000);
    });

    it('o voo e o estouro só mexem em transform e opacity', () => {
        const css = src('./components/match-reveal.css');
        for (const k of ['mc-fly', 'mc-land', 'mc-drop', 'mc-stamp', 'mc-thump']) {
            const at = css.indexOf(`@keyframes ${k} {`);
            expect(at, k).toBeGreaterThan(-1);
            const body = css.slice(at, css.indexOf('\n}', at));
            const props = [...body.matchAll(/^\s+([a-z-]+):/gm)].map((m) => m[1]);
            expect(
                props.every((p) => p === 'transform' || p === 'opacity'),
                `${k}: ${props}`,
            ).toBe(true);
        }
    });
});
