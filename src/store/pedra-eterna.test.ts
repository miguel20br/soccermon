import { describe, expect, it, vi } from 'vitest';

// sem IndexedDB no Node: o save fica só na memória
vi.mock('idb-keyval', () => ({ get: async () => undefined, set: async () => {}, del: async () => {} }));

import { readFileSync } from 'node:fs';
import { FUTSAL_5 } from '../engine/config';
import { EVO_THRESHOLD } from '../engine/evolution';
import { createInstance } from '../engine/instance';
import { Rng } from '../engine/rng';
import { runMatch } from '../engine/runners/batch-runner';
import { migrateSave, playerTeam, type RunState, SAVE_VERSION, useGame } from './game-store';

const g = () => useGame.getState();

/** Pedra Eterna no store (recordResult): a barra para no limite, a carga sobe e o save guarda a pedra e a carga. */
describe('Pedra Eterna na copa', () => {
    function play(seed: string, item: string | null, held?: number) {
        g().newRun('Pallet FC', seed);
        const r = new Rng(seed, 'demo');
        const lineup = [74, 67, 64, 93, 25].map((id) => createInstance(id, r));
        lineup[3] = { ...lineup[3], item, evo: EVO_THRESHOLD, ...(held && { held }) };
        useGame.setState({
            run: {
                ...g().run!,
                formation: '1-2-1',
                picks: lineup,
                lineup: lineup.map((p) => p.uid),
                bench: [],
                captainUid: lineup[4].uid,
                draftRound: 7,
                status: 'lineup',
                stage: 0,
            },
        });
        const team = playerTeam(g().run!);
        g().lockMatch(team);
        const m = runMatch(FUTSAL_5, team, g().run!.opponents[0], `${seed}-stage-0`);
        g().recordResult(m);
        return { m, haunter: g().run!.picks.find((p) => p.uid === lineup[3].uid)! };
    }

    it('com a pedra o Haunter segue Haunter, a carga sobe 1 e a barra fica no limite; sem ela, vira Gengar', () => {
        const { m, haunter } = play('pedra-store', 'everstone', 1);
        expect(m.events.some((e) => e.type === 'evolveHeld' && e.uid === haunter.uid)).toBe(true);
        expect(haunter.speciesId).toBe(93);
        expect(haunter.held).toBe(2);
        expect(haunter.evo).toBe(EVO_THRESHOLD);

        const solto = play('pedra-store', null, 2).haunter;
        expect(solto.speciesId).toBe(94);
        expect(solto.held).toBeUndefined();
        expect(solto.heldBonus).toBe(2);
    });

    it('save com a pedra e a carga volta igual (sem migração: campos opcionais)', () => {
        const { haunter } = play('pedra-save', 'everstone', 1);
        const run = g().run as RunState;
        const json = JSON.parse(JSON.stringify({ run, records: { cups: 0, titles: 0, perfect: 0 } }));
        const out = migrateSave(json, SAVE_VERSION);
        expect(out.run?.picks.find((p) => p.uid === haunter.uid)).toEqual(haunter);
        // o save v6 de verdade (sem nenhum campo novo) continua abrindo
        const backup = JSON.parse(readFileSync('scripts/fixtures/backup-v6-pt.json', 'utf8'));
        expect(() => migrateSave(backup.save, 6)).not.toThrow();
    });
});
