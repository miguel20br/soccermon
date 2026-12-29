import { describe, expect, it, vi } from 'vitest';

// sem IndexedDB no Node: o save fica só na memória
vi.mock('idb-keyval', () => ({ get: async () => undefined, set: async () => {}, del: async () => {} }));

import { ENGINE_VERSION, FUTSAL_5 } from '../engine/config';
import { type Prize, ROTA_RULES } from '../engine/cup-map';
import { bestFit, DRAFT_PICKS } from '../engine/draft';
import { evolutionTarget, evolveInstance, type Stone } from '../engine/evolution';
import { formationOf } from '../engine/formations';
import { createInstance, type PokemonInstance, slotRating, viewInstance } from '../engine/instance';
import { playerLines } from '../engine/match-stats';
import { ARCADE_SPONSORS, type Reward, SPONSOR_REWARD_CHANCE, withSponsor } from '../engine/rewards';
import { Rng } from '../engine/rng';
import { runMatch } from '../engine/runners/batch-runner';
import { metalOf, PRICES, sellPrice, shopOffers, winEarnings } from '../engine/shop';
import { SIGNATURE } from '../engine/signature-moves';
import { specialBonus } from '../engine/specials';
import { SPONSOR_FAMILY } from '../engine/sponsors';
import { canLearn, isProtectedMove, teachMove } from '../engine/tm';
import { profile as enProfile } from '../i18n/en/profile';
import { profile as ptProfile } from '../i18n/pt/profile';
import { type DuelRecord, mergeDuels } from './duels';
import {
    DEFAULT_SETTINGS,
    dexLines,
    liveOf,
    markEvolvedPlayed,
    migrateSave,
    playerTeam,
    type RunState,
    SAVE_VERSION,
    type Settings,
    type SlotRef,
    slotRole,
    stoneToBag,
    useGame,
    withSettingDefaults,
} from './game-store';
import { foulOf, groupTable, longWinEarnings, ROTA_JOGO_PAY } from './long-cup';
import { applySkip, choiceTargets, eventChoices, type LongEvent, skipTagOf, stoners } from './long-events';
import { BANNER_COUNT, bannerOf, EDITION_BIT, EMPTY_ENTRY, isNovo, recordMatchInDex } from './profile';
import { casaOf } from './rota-map';

const eventChoiceIds = (run: RunState, ev: LongEvent) => eventChoices(run, ev).map((c) => c.id);

describe('save', () => {
    it('v4 → v5: perfil com o nome do time, Pokédex com a copa em andamento e sem boas-vindas', () => {
        useGame.getState().newRun('Cerulean United', 'teste-v5');
        const s = useGame.getState();
        s.chooseFormation(s.run!.formation);
        const cap = useGame.getState().run!.options[0];
        useGame.getState().pick(cap.uid, { zone: 'lineup', index: 0 });
        const run = useGame.getState().run as RunState;
        const out = migrateSave({ run, records: { cups: 0, titles: 0, perfect: 0 } }, 4);
        expect(out.profile.clubName).toBe('Cerulean United');
        expect(out.profile.clubTag).toBe('CER');
        expect(out.dex[cap.speciesId]).toBeDefined();
        expect(out.dex[cap.speciesId].bestOvr).toBeGreaterThan(0);
        expect(out.onboarded).toBe(true);
        expect(out.settings.namesOnField).toBe('all');
    });

    it('save novo começa sem boas-vindas vistas', () => {
        const out = migrateSave({}, SAVE_VERSION);
        expect(out.onboarded).toBe(false);
        expect(out.profile.clubName).toBe('Pallet FC');
    });

    it('a 1ª copa é a entrada no jogo: sem passo a passo na 1ª visita, começar marca onboarded (funil)', () => {
        useGame.setState({ onboarded: false });
        useGame.getState().newRun('Pallet FC', 'teste-entrada');
        expect(useGame.getState().onboarded).toBe(true);
    });

    it('retomar copa guardada leva pra ela e não deixa a outra como "guardada" na Home (vai e volta infinito)', () => {
        const g = useGame.getState();
        g.newRun('Time A', 'seed-a');
        const a = useGame.getState().run!;
        useGame.setState({ screen: 'home', parkedRuns: [{ ...a, seed: 'seed-b', teamName: 'Time B', status: 'map' }] });
        useGame.getState().resumeParked('seed-b');
        const s = useGame.getState();
        expect(s.run!.teamName).toBe('Time B');
        expect(s.screen).toBe('map');
        expect(s.parkedRuns.map((r) => r.teamName)).toEqual(['Time A']);
    });

    it('draft marca as opções como vistas e a nova copa usa o nome do clube', () => {
        useGame.setState({ dex: {}, profile: { ...useGame.getState().profile, clubName: 'Lavender FC' } });
        useGame.getState().newRun(undefined, 'teste-dex');
        expect(useGame.getState().run!.teamName).toBe('Lavender FC');
        useGame.getState().chooseFormation(useGame.getState().run!.formation);
        for (const o of useGame.getState().run!.options) expect(useGame.getState().dex[o.speciesId]).toBeDefined();
    });

    it('save antigo (instância sem `taught`) continua válido: dá para ensinar MT e evoluir', () => {
        useGame.getState().newRun('Pallet FC', 'teste-mt-save');
        const rng = new Rng('teste-mt-save', 'team');
        const picks = [5, 7, 25, 74, 95].map((id) => createInstance(id, rng));
        const run = { ...(useGame.getState().run as RunState), picks };
        const json = JSON.parse(JSON.stringify({ run, records: { cups: 1, titles: 0, perfect: 0 } }));
        const out = migrateSave(json, SAVE_VERSION);
        expect(out.run?.picks).toEqual(picks);
        const charmeleon = out.run!.picks[0];
        expect(charmeleon.taught).toBeUndefined();
        const taught = teachMove(charmeleon, 'bide', 3)!;
        expect(evolveInstance(taught, 6).moves).toContain('bide');
    });

    it('posição herdada na evolução sobrevive a salvar e carregar', () => {
        useGame.getState().newRun('Pallet FC', 'teste-heranca-save');
        const rng = new Rng('teste-heranca-save', 'team');
        const nidoqueen = evolveInstance(createInstance(30, rng), 31, 'ALA');
        const run = { ...(useGame.getState().run as RunState), picks: [nidoqueen] };
        const json = JSON.parse(JSON.stringify({ run, records: { cups: 1, titles: 0, perfect: 0 } }));
        expect(migrateSave(json, SAVE_VERSION).run?.picks[0].inherited).toEqual(['ALA']);
    });

    it('pegar a MT na recompensa ensina o golpe; a assinatura não sai', () => {
        useGame.getState().newRun('Pallet FC', 'teste-mt-claim');
        const rng = new Rng('teste-mt-claim', 'team');
        const lineup = [95, 7, 5, 25, 74].map((id) => createInstance(id, rng));
        const base = useGame.getState().run as RunState;
        const charmeleon = lineup[2];
        const reward = { kind: 'tm' as const, move: 'bide', leader: 'Brock' };
        const ready: RunState = {
            ...base,
            picks: lineup,
            lineup: lineup.map((p) => p.uid),
            bench: [],
            captainUid: lineup[0].uid,
            status: 'reward',
            rewards: [reward],
        };
        useGame.setState({ run: ready });
        // assinatura: nada acontece
        useGame.getState().claimReward(0, charmeleon.uid, 0);
        expect(useGame.getState().run!.status).toBe('reward');
        expect(useGame.getState().run!.picks[2].moves[0]).toBe(SIGNATURE[5]);
        // golpe da vaga 1 sai, Bide entra e a copa segue
        useGame.getState().claimReward(0, charmeleon.uid, 1);
        const after = useGame.getState().run!;
        expect(after.status).toBe('lineup');
        expect(after.stage).toBe(base.stage + 1);
        const p = after.picks.find((x) => x.uid === charmeleon.uid)!;
        expect(p.moves[1]).toBe('bide');
        expect(p.taught).toEqual(['bide']);
    });
});

describe('duelos (save v8)', () => {
    const rec = (id: string, date: number): DuelRecord => ({
        id,
        date,
        mode: 'ready',
        rival: 'Bia',
        rivalClub: 'Cerulean',
        score: [3, 2],
        shootout: null,
        result: 'win',
    });

    it('copa em andamento estragada (nuvem ou backup editado) sai; o resto do save fica (achado U-14)', () => {
        const out = migrateSave(
            { run: { seed: 'x', picks: 'nada' } as never, records: { cups: 3, titles: 1, perfect: 0 } },
            SAVE_VERSION,
        );
        expect(out.run).toBeNull();
        expect(out.records.cups).toBe(3);
        expect(migrateSave({ run: 7 as never }, SAVE_VERSION).run).toBeNull();
    });

    it('v7 sem histórico vira v8 com lista vazia; lista estragada também', () => {
        expect(migrateSave({}, 7).duels).toEqual([]);
        expect(migrateSave({ duels: 'x' } as never, 7).duels).toEqual([]);
        expect(migrateSave({ duels: [rec('A-1', 1), null] } as never, 8).duels).toHaveLength(1);
    });

    it('mesma partida não entra duas vezes e a nuvem junta com o aparelho', () => {
        useGame.setState({ duels: [] });
        useGame.getState().recordDuel(rec('A-1', 1));
        useGame.getState().recordDuel(rec('A-1', 1));
        useGame.getState().recordDuel(rec('A-2', 2));
        expect(useGame.getState().duels.map((d) => d.id)).toEqual(['A-2', 'A-1']);
        expect(mergeDuels([rec('A-1', 1)], [rec('B-1', 5), rec('A-1', 1)]).map((d) => d.id)).toEqual(['B-1', 'A-1']);
    });
});

describe('partida no meio', () => {
    it('só retoma se for do mesmo motor (save de antes da 0.8.4 recomeça do 0 a 0)', () => {
        const live = { stage: 1, orders: [], tick: 900 };
        expect(liveOf({ stage: 1, live })).toBeNull();
        expect(liveOf({ stage: 1, live: { ...live, engine: ENGINE_VERSION } })?.tick).toBe(900);
        expect(liveOf({ stage: 2, live: { ...live, engine: ENGINE_VERSION } })).toBeNull();
    });
});

describe('backup antigo (scripts/fixtures)', () => {
    it('save v6 de verdade vira o save atual sem perder Hall da Fama', async () => {
        const { readFileSync } = await import('node:fs');
        for (const lang of ['pt', 'en']) {
            const backup = JSON.parse(readFileSync(`scripts/fixtures/backup-v6-${lang}.json`, 'utf8'));
            const save = migrateSave(backup.save, backup.version);
            expect(save.hall.length).toBe(backup.save.hall.length);
            // v8: histórico de duelos nasce vazio
            expect(save.duels).toEqual([]);
            expect(Array.isArray(save.profile.missionsDone)).toBe(true);
            expect(save.profile.trainer).toBeTruthy();
            // v9: quem jogou já entra no álbum com a figurinha Normal; visto não ganha nada
            const played = Object.values(save.dex).filter((e) => e.matches > 0);
            expect(played.length).toBeGreaterThan(0);
            for (const e of played) expect((e.editions ?? 0) & EDITION_BIT.normal).toBeTruthy();
            for (const e of Object.values(save.dex).filter((x) => x.matches === 0)) expect(e.editions).toBeUndefined();
            expect(save.settings.goalCry).toBe(true);
            // 0.9.7: volume da música (configuração) e balões do tutorial (perfil) migram juntos
            expect(save.settings.musicVolume).toBe(DEFAULT_SETTINGS.musicVolume);
            expect(save.profile.coach).toContain('intro');
            // faixa da torcida (0.8.7): campo opcional, save antigo fica com a 1ª frase
            expect(save.profile.banner).toBeUndefined();
            expect(bannerOf(save.profile.banner)).toBe(0);
        }
    });

    it('edições em camadas (0.8.8): save antigo segue valendo e combo novo (shiny + Evento MVP) sobrevive', async () => {
        const { readFileSync } = await import('node:fs');
        for (const lang of ['pt', 'en']) {
            const backup = JSON.parse(readFileSync(`scripts/fixtures/backup-v6-${lang}.json`, 'utf8'));
            const save = migrateSave(backup.save, backup.version);
            const cards = save.run?.picks ?? [];
            for (const c of cards) expect(specialBonus(c)).toBeGreaterThanOrEqual(0);
            for (const c of cards) expect(specialBonus(c)).toBeLessThanOrEqual(6);
        }
        useGame.getState().newRun('Pallet FC', 'teste-combo-save');
        const run = useGame.getState().run;
        if (!run) throw new Error('sem run');
        const card = {
            ...createInstance(4, new Rng('combo')),
            shiny: true,
            special: { kind: 'evento' as const, type: 'Fire', level: 2 },
        };
        const saved = migrateSave(JSON.parse(JSON.stringify({ run: { ...run, picks: [card] } })), SAVE_VERSION);
        expect(saved.run?.picks[0].shiny).toBe(true);
        expect(saved.run?.picks[0].special).toEqual({ kind: 'evento', type: 'Fire', level: 2 });
        expect(specialBonus(saved.run?.picks[0] as PokemonInstance)).toBe(5);
    });

    it('faixa da torcida: a escolhida sobrevive a salvar e carregar; número estragado vira a 1ª', () => {
        const keep = migrateSave(JSON.parse(JSON.stringify({ profile: { banner: 4 } })), SAVE_VERSION);
        expect(bannerOf(keep.profile.banner)).toBe(4);
        expect(keep.profile.clubName).toBe('Pallet FC');
        for (const bad of [99, -1, 2.5, '3', null]) expect(bannerOf(bad)).toBe(0);
        // a lista fechada tem as mesmas 12 frases nos dois idiomas, e a 1ª leva o nome do clube
        expect(ptProfile.club.banners).toHaveLength(BANNER_COUNT);
        expect(enProfile.club.banners).toHaveLength(BANNER_COUNT);
        expect(ptProfile.club.banners[0]).toContain('{club}');
        expect(enProfile.club.banners[0]).toContain('{club}');
    });

    it('v8 → v9: álbum retroativo pelo Hall (shiny) e pelas copas guardadas (Destaque só depois de virar)', () => {
        useGame.getState().newRun('Pallet FC', 'album');
        const rng = new Rng('album', 'team');
        const star = { ...createInstance(25, rng), special: { kind: 'destaque' as const } };
        const ev = { ...createInstance(4, rng), special: { kind: 'evento' as const, type: 'Fire' } };
        const line = (uid: string, speciesId: number) => ({ uid, speciesId, minutes: 20 });
        const result = (stage: number, players: ReturnType<typeof line>[], destaqueUid: string | null = null) =>
            ({
                stage,
                opponent: 'X',
                score: [1, 0],
                shootout: null,
                won: true,
                destaqueUid,
                stats: { players },
            }) as never;
        const run = {
            ...(useGame.getState().run as RunState),
            seed: 'album',
            picks: [star, ev],
            // Pikachu virou Destaque na fase 0 e jogou a 1 já como Destaque; o Charmander Evento só jogou a 0
            results: [result(0, [line(star.uid, 25), line(ev.uid, 4)], star.uid), result(1, [line(star.uid, 25)])],
        };
        const entry = { matches: 2, minutes: 40, goals: 0, assists: 0, wins: 2, titles: 0, bestRating: 7, bestOvr: 70 };
        const mate = (speciesId: number, shiny: boolean) => ({
            speciesId,
            shiny,
            name: '',
            ovr: 70,
            goals: 0,
            captain: false,
        });
        const hall = [{ id: 'h', date: 1, perfect: false, scores: [[1, 0]], squad: [mate(7, true), mate(1, false)] }];
        const old = { run, dex: { 25: entry, 4: entry, 7: entry, 1: entry, 150: { ...entry, matches: 0 } }, hall };
        const dex = migrateSave(JSON.parse(JSON.stringify(old)), 8).dex;
        expect(dex[25].editions).toBe(EDITION_BIT.normal | EDITION_BIT.destaque);
        expect(dex[4].editions).toBe(EDITION_BIT.normal | EDITION_BIT.evento);
        expect(dex[7].editions).toBe(EDITION_BIT.normal | EDITION_BIT.shiny);
        expect(dex[1].editions).toBe(EDITION_BIT.normal);
        expect(dex[150].editions).toBeUndefined();
        // save já na v9 não refaz o retroativo
        expect(migrateSave(JSON.parse(JSON.stringify(old)), 9).dex[25].editions).toBeUndefined();
    });

    it('item novo pra quem já segura um: o antigo vai pra quem o jogador escolher', () => {
        useGame.getState().newRun('Pallet FC', 'teste-item-passa');
        const rng = new Rng('teste-item-passa', 'team');
        const lineup = [95, 7, 5, 25, 74].map((id) => createInstance(id, rng));
        lineup[1].item = 'leftovers';
        lineup[3].item = 'choiceband';
        const base = useGame.getState().run as RunState;
        const ready: RunState = {
            ...base,
            picks: lineup,
            lineup: lineup.map((p) => p.uid),
            bench: [],
            captainUid: lineup[0].uid,
            status: 'reward',
            rewards: [{ kind: 'item', item: 'scopelens' }],
        };
        useGame.setState({ run: ready });
        useGame.getState().claimReward(0, lineup[1].uid, undefined, lineup[2].uid);
        const after = useGame.getState().run!;
        const itemOf = (i: number) => after.picks.find((p) => p.uid === lineup[i].uid)?.item;
        expect(itemOf(1)).toBe('scopelens');
        expect(itemOf(2)).toBe('leftovers');
        expect(itemOf(3)).toBe('choiceband');
    });
});

describe('Monta pra mim (draft automático, escolha do jogador)', () => {
    const g = () => useGame.getState();
    const squad = () => {
        const run = g().run!;
        return [...run.lineup, ...run.bench].map((u) => run.picks.find((p) => p.uid === u)?.speciesId);
    };
    /** O mesmo draft feito na mão, sempre com a carta de maior nota na vaga (vagas na ordem da formação). */
    const manualBest = (seed: string) => {
        g().newRun('Pallet FC', seed);
        g().chooseFormation(g().run!.formation);
        const cap = g().run!.options;
        const fit = bestFit(cap, formationOf(g().run!.formation).slots);
        g().pick(cap[fit.option].uid, { zone: 'lineup', index: fit.role });
        while (g().run!.status === 'drafting') {
            const run = g().run!;
            const i = run.lineup.indexOf('');
            const slot: SlotRef =
                i >= 0 ? { zone: 'lineup', index: i } : { zone: 'bench', index: run.bench.indexOf('') };
            const role = slotRole(run, slot);
            g().chooseSlot(slot);
            const best = g().run!.options.reduce((b, o) => (slotRating(o, role) > slotRating(b, role) ? o : b));
            g().pick(best.uid);
        }
        return squad();
    };

    it('da formação ao fim: time completo, na escalação, igual ao draft na mão pela melhor carta', () => {
        const hand = manualBest('teste-monta');
        expect(g().run!.autoFrom).toBeUndefined();
        g().newRun('Pallet FC', 'teste-monta');
        const rerolls = g().run!.rerolls;
        g().autoDraft();
        const run = g().run!;
        expect(run.status).toBe('lineup');
        expect(g().screen).toBe('lineup');
        expect(run.picks).toHaveLength(DRAFT_PICKS);
        expect([...run.lineup, ...run.bench].every(Boolean)).toBe(true);
        expect(run.captainUid).toBeTruthy();
        expect(run.autoFrom).toBe(0);
        expect(run.rerolls).toBe(rerolls);
        // as mesmas cartas do draft na mão; no fim, os melhores em quadra
        const sorted = (l: (number | undefined)[]) => [...l].sort((x, y) => (x ?? 0) - (y ?? 0));
        expect(sorted(squad())).toEqual(sorted(hand));
        const auto = squad();
        // mesma seed, mesmo time
        g().newRun('Pallet FC', 'teste-monta');
        g().autoDraft();
        expect(squad()).toEqual(auto);
    });

    it('no fim, ninguém do banco joga melhor numa vaga do que o titular dela (Zapdos 89 ficava no banco)', () => {
        for (const seed of ['teste-monta', 'monta-a', 'monta-b', 'monta-c', 'monta-d', 'monta-e']) {
            g().newRun('Pallet FC', seed);
            g().autoDraft();
            const run = g().run!;
            const of = (u: string) => run.picks.find((p) => p.uid === u)!;
            const slots = formationOf(run.formation).slots;
            const total = (l: string[]) => l.reduce((t, u, i) => t + slotRating(of(u), slots[i]), 0);
            expect(run.lineup).toContain(run.captainUid);
            for (const b of run.bench)
                for (let i = 0; i < slots.length; i++) {
                    if (run.lineup[i] === run.captainUid) continue;
                    const swapped = run.lineup.map((u, k) => (k === i ? b : u));
                    expect(total(swapped)).toBeLessThanOrEqual(total(run.lineup));
                }
        }
    });

    it('no meio do draft: guarda o que já foi escolhido e respeita o capitão marcado', () => {
        g().newRun('Pallet FC', 'teste-monta-meio');
        g().chooseFormation('2-2');
        const cap = g().run!.options[2];
        g().autoDraft(cap.uid);
        expect(g().run!.captainUid).toBe(cap.uid);
        expect(g().run!.formation).toBe('2-2');

        g().newRun('Pallet FC', 'teste-monta-meio');
        g().chooseFormation('2-2');
        g().pick(g().run!.options[0].uid, { zone: 'lineup', index: 4 });
        g().chooseSlot({ zone: 'bench', index: 0 });
        const benchPick = g().run!.options[1];
        g().pick(benchPick.uid);
        g().autoDraft();
        const run = g().run!;
        expect(run.status).toBe('lineup');
        expect(run.autoFrom).toBe(2);
        expect(run.bench[0]).toBe(benchPick.uid);
        expect(new Set(run.picks.map((p) => p.speciesId)).size).toBe(DRAFT_PICKS);
    });
});

describe('evolução em quadra na Pokédex', () => {
    it('a forma evoluída de copas antigas conta como "jogou"', () => {
        const meowth = createInstance(52, new Rng('evo', 'dex'));
        const persian = { ...meowth, speciesId: 53, evolved: 1 };
        const dex = markEvolvedPlayed({ 52: { ...EMPTY_ENTRY, matches: 2 } }, [
            { picks: [persian] } as unknown as RunState,
        ]);
        expect(dex[53].matches).toBe(1);
        expect(markEvolvedPlayed(dex, [{ picks: [persian] } as unknown as RunState])).toBe(dex);
    });

    it('copas guardadas dão o "jogou" da forma de antes pelas evoluções do resumo de cada partida', () => {
        const run = {
            picks: [],
            results: [{ stats: { players: [], digest: { evolutions: [{ uid: 'x', from: 4, into: 5 }] } } }],
        } as unknown as RunState;
        const dex = markEvolvedPlayed({ 5: { ...EMPTY_ENTRY, matches: 1 } }, [run]);
        expect(dex[4].matches).toBe(1);
        expect(markEvolvedPlayed(dex, [run])).toBe(dex);
    });

    it('a forma de antes ganha a figurinha da carta (shiny), sem inventar Destaque', () => {
        const card = { ...createInstance(5, new Rng('evo', 'sticker')), uid: 'x', shiny: true, special: null };
        const run = {
            picks: [{ ...card, evolved: 1, special: { kind: 'destaque' } }],
            results: [{ stats: { players: [], digest: { evolutions: [{ uid: 'x', from: 4, into: 5 }] } } }],
        } as unknown as RunState;
        const dex = markEvolvedPlayed({}, [run]);
        expect(dex[4].editions).toBe(EDITION_BIT.shiny);
        expect(dex[5].editions).toBe(EDITION_BIT.shiny);
    });
});

describe('gol da copa: replay guardado no save', () => {
    it('a partida com gol seu guarda time e ordens; rodar de novo dá o mesmo placar e passa pelo save', () => {
        const g = () => useGame.getState();
        let found = false;
        for (let k = 0; k < 12 && !found; k++) {
            const seed = `teste-replay${k}`;
            g().newRun('Pallet FC', seed);
            const rng = new Rng(seed, 'demo');
            const lineup = [143, 68, 151, 142, 150].map((id) => createInstance(id, rng));
            const bench = [149, 25].map((id) => createInstance(id, rng));
            useGame.setState({
                run: {
                    ...g().run!,
                    formation: '1-2-1',
                    picks: [...lineup, ...bench],
                    lineup: lineup.map((p) => p.uid),
                    bench: bench.map((p) => p.uid),
                    captainUid: lineup[4].uid,
                    draftRound: 7,
                    status: 'lineup',
                },
            });
            const team = playerTeam(g().run!);
            g().lockMatch(team);
            const run = g().run!;
            const m = runMatch(FUTSAL_5, team, run.opponents[0], `${seed}-stage-0`);
            g().recordResult(m);
            const res = g().run!.results[0];
            if (m.score[0] === 0) {
                expect(res.replay).toBeUndefined();
                continue;
            }
            found = true;
            expect(res.replay?.engine).toBe(ENGINE_VERSION);
            const again = runMatch(FUTSAL_5, res.replay!.team, run.opponents[0], `${seed}-stage-0`, {
                orders: res.replay!.orders,
                snapshots: false,
            });
            expect(again.score).toEqual(res.score);
            const saved = migrateSave(JSON.parse(JSON.stringify({ run: g().run })), SAVE_VERSION);
            expect(saved.run?.results[0].replay?.team.lineup).toHaveLength(5);
        }
        expect(found).toBe(true);
    });
});

describe('Pokédex com evolução no meio da partida', () => {
    it('a forma de antes também jogou (a linha da partida já vem com a forma nova)', () => {
        const g = () => useGame.getState();
        useGame.setState({ dex: {} });
        g().newRun('Pallet FC', 'dex-evo');
        const base = g().run!;
        // time de quem evolui, com a barra quase cheia: evolui na primeira bola parada depois de fazer algo
        const rng = new Rng('dex-evo', 'team');
        const picks = [1, 4, 7, 60, 66, 92, 147].map((id) => ({ ...createInstance(id, rng), evo: 13.5 }));
        const run: RunState = {
            ...base,
            status: 'lineup',
            picks,
            lineup: picks.slice(0, 5).map((p) => p.uid),
            bench: picks.slice(5).map((p) => p.uid),
            captainUid: picks[0].uid,
        };
        useGame.setState({ run });
        const team = playerTeam(g().run!, 0xe8423f);
        g().lockMatch(team);
        const m = runMatch(FUTSAL_5, team, run.opponents[0], 'dex-evo-0');
        const ev = m.events.find((e) => e.type === 'evolve' && e.team === 0 && e.minute >= 2);
        expect(ev?.type).toBe('evolve');
        if (ev?.type !== 'evolve') return;
        g().recordResult(m);
        expect(g().dex[ev.into].matches).toBe(1);
        expect(g().dex[ev.from].matches).toBe(1);
        expect(g().dex[ev.from].minutes).toBeGreaterThan(0);
        // a passagem em quadra se divide entre as duas formas (sem dobrar)
        const line = playerLines(m).find((l) => l.team === 0 && l.uid === ev.uid)!;
        expect(g().dex[ev.from].minutes + g().dex[ev.into].minutes).toBe(line.minutes);
    });

    it('evoluiu no apito inicial ou no último minuto: as duas formas jogaram (a de segundos também)', () => {
        const rng = new Rng('dex-evo-borda', 'team');
        const picks = [16, 4, 7, 60, 66].map((id) => ({ ...createInstance(id, rng), evo: 13.5 }));
        const team = {
            name: 'Pallet FC',
            lineup: picks,
            bench: [],
            tactic: 'balanced' as const,
            color: 0xe8423f,
            formation: '1-2-1' as const,
            captainUid: picks[0].uid,
            manualSubs: true,
        };
        const m = runMatch(FUTSAL_5, team, useGame.getState().run!.opponents[0], 'dex-evo-borda');
        const ev = m.events.find((e) => e.type === 'evolve' && e.team === 0);
        expect(ev?.type).toBe('evolve');
        if (ev?.type !== 'evolve') return;
        // a mesma partida com a evolução no minuto 0,2 (barra cheia de antes) e no 39,8 (antes do apito final)
        for (const minute of [0.2, 39.8]) {
            const moved = { ...m, events: m.events.map((e) => (e === ev ? { ...e, minute } : e)) };
            const dex = recordMatchInDex({}, dexLines(moved), true);
            expect(dex[ev.from].matches, `minuto ${minute}`).toBe(1);
            expect(dex[ev.into].matches, `minuto ${minute}`).toBe(1);
            const line = playerLines(m).find((l) => l.team === 0 && l.uid === ev.uid)!;
            expect(dex[ev.from].minutes + dex[ev.into].minutes).toBe(line.minutes);
        }
    });
});

describe('Duelo na Pokédex', () => {
    it('quem jogou pelo seu lado vira "jogou" (as duas formas de quem evoluiu), o rival fica "visto"', () => {
        const rng = new Rng('duelo-dex', 'team');
        const mk = (ids: number[], name: string, evo?: number) => {
            const ps = ids.map((id) => ({ ...createInstance(id, rng), ...(evo ? { evo } : {}) }));
            return {
                name,
                lineup: ps.slice(0, 5),
                bench: ps.slice(5),
                tactic: 'balanced' as const,
                color: 0x3a7bd5,
                formation: '1-2-1' as const,
                captainUid: ps[0].uid,
                manualSubs: true,
            };
        };
        const host = mk([95, 111, 74, 27, 50], 'Anfitrião');
        const guest = mk([1, 4, 7, 60, 66, 92, 147], 'Convidado', 13.5);
        const m = runMatch(FUTSAL_5, host, guest, 'duelo-dex-0');
        const ev = m.events.find((e) => e.type === 'evolve' && e.team === 1 && e.minute >= 2);
        expect(ev?.type).toBe('evolve');
        if (ev?.type !== 'evolve') return;
        useGame.setState({ dex: {} });
        useGame.getState().recordDuelDex(m, 1);
        const dex = useGame.getState().dex;
        expect(dex[ev.from].matches).toBe(1);
        expect(dex[ev.into].matches).toBe(1);
        // o anfitrião é o rival de quem gravou: visto, não jogou
        expect(dex[95]).toBeDefined();
        expect(dex[95].matches).toBe(0);
    });
});

describe('Ícones escalados', () => {
    it('Ícone que chega como reforço na recompensa também conta (antes só o do draft)', () => {
        useGame.getState().newRun('Pallet FC', 'icone-reforco');
        const rng = new Rng('icone-reforco', 'team');
        const team = [95, 7, 5, 25, 74, 1, 4].map((id) => createInstance(id, rng));
        const mew = { ...createInstance(151, rng), special: { kind: 'icone' as const, title: 'Mew Ancestral' } };
        const ready: RunState = {
            ...(useGame.getState().run as RunState),
            picks: team,
            lineup: team.slice(0, 5).map((p) => p.uid),
            bench: team.slice(5).map((p) => p.uid),
            captainUid: team[0].uid,
            status: 'reward',
            rewards: [{ kind: 'pokemon', inst: mew, from: null }],
        };
        useGame.setState({ run: ready, records: { cups: 0, titles: 0, perfect: 0, icones: 2 } });
        useGame.getState().claimReward(0, team[6].uid);
        expect(useGame.getState().run!.bench).toContain(mew.uid);
        expect(useGame.getState().records.icones).toBe(3);
    });
});

describe('reforço no lugar de um titular', () => {
    const setup = () => {
        useGame.getState().newRun('Pallet FC', 'reforco-titular');
        const rng = new Rng('reforco-titular', 'team');
        const team = [95, 7, 5, 25, 74, 1, 4].map((id) => createInstance(id, rng));
        const lapras = { ...createInstance(131, rng), item: null };
        const ready: RunState = {
            ...(useGame.getState().run as RunState),
            picks: team.map((p, i) => (i === 2 ? { ...p, item: 'leftovers' as const } : p)),
            lineup: team.slice(0, 5).map((p) => p.uid),
            bench: team.slice(5).map((p) => p.uid),
            captainUid: team[0].uid,
            status: 'reward',
            rewards: [{ kind: 'pokemon', inst: lapras, from: null }],
        };
        useGame.setState({ run: ready });
        return { team, lapras };
    };

    it('entra na vaga do titular escolhido, com o item dele; o banco fica igual', () => {
        const { team, lapras } = setup();
        useGame.getState().claimReward(0, team[2].uid);
        const run = useGame.getState().run!;
        expect(run.lineup[2]).toBe(lapras.uid);
        expect(run.bench).toEqual(team.slice(5).map((p) => p.uid));
        expect(run.picks.some((p) => p.uid === team[2].uid)).toBe(false);
        expect(run.picks.find((p) => p.uid === lapras.uid)?.item).toBe('leftovers');
    });

    it('o capitão nunca sai', () => {
        const { team, lapras } = setup();
        useGame.getState().claimReward(0, team[0].uid);
        const run = useGame.getState().run!;
        expect(run.lineup[0]).toBe(team[0].uid);
        expect(run.picks.some((p) => p.uid === lapras.uid)).toBe(false);
    });
});

describe('sequência de títulos', () => {
    it('nova copa por cima de uma em andamento zera a sequência (como abandonar); depois do fim, não', () => {
        const records = { cups: 3, titles: 3, perfect: 0, streak: 3, bestStreak: 3 };
        useGame.setState({ records });
        useGame.getState().newRun('Pallet FC', 'seq-a');
        useGame.getState().newRun('Pallet FC', 'seq-b');
        expect(useGame.getState().records.streak).toBe(0);
        expect(useGame.getState().records.bestStreak).toBe(3);
        useGame.setState({ records, run: { ...useGame.getState().run!, status: 'champion' } });
        useGame.getState().newRun('Pallet FC', 'seq-c');
        expect(useGame.getState().records.streak).toBe(3);
    });
});

describe('estilo dos gritos: o padrão virou o Novo (0.8.9)', () => {
    it('save antigo no Gen 1 sem ter escolhido conta como padrão e vai pro Novo', () => {
        const old = { ...DEFAULT_SETTINGS, cries: 'legacy' as const, criesChosen: undefined };
        expect(migrateSave({ settings: old }, SAVE_VERSION).settings.cries).toBe('latest');
    });
    it('quem escolheu em Configurações fica com o que escolheu', () => {
        const chosen = { ...DEFAULT_SETTINGS, cries: 'legacy' as const, criesChosen: true };
        expect(migrateSave({ settings: chosen }, SAVE_VERSION).settings.cries).toBe('legacy');
    });
    it('jogador novo começa no Novo', () => {
        expect(DEFAULT_SETTINGS.cries).toBe('latest');
    });
});

describe('Arcade (Relâmpago e Copa do Dia): sem ₽ nem Mercado, Patrocínio na recompensa', () => {
    const ready = (seed: string, patch: Partial<RunState> = {}): RunState => {
        useGame.getState().newRun('Pallet FC', seed);
        const rng = new Rng(seed, 'team');
        const team = [95, 7, 5, 25, 74, 1, 4].map((id) => createInstance(id, rng));
        return {
            ...(useGame.getState().run as RunState),
            picks: team,
            lineup: team.slice(0, 5).map((p) => p.uid),
            bench: team.slice(5).map((p) => p.uid),
            captainUid: team[0].uid,
            status: 'reward',
            stage: 0,
            rewards: [{ kind: 'item', item: 'scopelens' }],
            results: [{ stage: 0, opponent: 'x', score: [3, 0], shootout: null, won: true }],
            ...patch,
        };
    };
    /** Copa antiga (antes de 11/11/2026) parada no Mercado depois da vitória: o save tem que continuar jogável. */
    const oldShop = (seed: string, patch: Partial<RunState> = {}): RunState => {
        const run = ready(seed, patch);
        const sponsors = run.sponsors ?? [];
        const earned = winEarnings(3, 0, run.money ?? 0, sponsors);
        const offers = shopOffers({
            seed,
            stage: 0,
            reroll: 0,
            team: run.picks,
            sponsors,
            eventType: null,
            captain: run.picks[0],
        });
        return {
            ...run,
            rewards: [],
            status: 'shop',
            money: (run.money ?? 0) + earned.total,
            shop: { stage: 0, rerolls: 0, offers, sold: [], earned },
        };
    };

    it('vitória → recompensa → escalação da próxima fase, sem ₽ (Relâmpago, Copa do Dia e save sem resultado)', () => {
        for (const patch of [{}, { daily: '2026-10-20' }, { results: [] }]) {
            useGame.setState({ run: ready('arcade-fluxo', patch) });
            useGame.getState().skipReward();
            const run = useGame.getState().run!;
            expect(run.status).toBe('lineup');
            expect(run.stage).toBe(1);
            expect(run.money ?? 0).toBe(0);
            expect(run.shop ?? null).toBeNull();
        }
    });

    it('o Patrocínio da recompensa: um só, que você não tem, de campo ou o Cinnabar; sem teto de vagas', () => {
        let offered = 0;
        for (let k = 0; k < 300; k++) {
            const opts: Reward[] = [
                { kind: 'item', item: 'scopelens' },
                { kind: 'item', item: 'leftovers' },
            ];
            const owned = k % 3 === 0 ? ['academia', 'charanga'] : [];
            const out = withSponsor(opts, `sp-${k}`, k % 3, 0, owned, 3 - (k % 3));
            const sp = out.filter((r) => r.kind === 'sponsor');
            expect(sp.length).toBeLessThanOrEqual(1);
            expect(out).toHaveLength(opts.length);
            for (const r of sp) {
                offered++;
                expect(ARCADE_SPONSORS).toContain(r.id);
                expect(owned).not.toContain(r.id);
                // com só a Final pela frente o Cinnabar (+1 opção na recompensa) não valeria mais nada
                if (k % 3 === 2) expect(r.id).not.toBe('cinnabar');
            }
            // mesma seed, mesma recompensa
            expect(withSponsor(opts, `sp-${k}`, k % 3, 0, owned, 3 - (k % 3))).toEqual(out);
        }
        expect(offered / 300).toBeCloseTo(SPONSOR_REWARD_CHANCE, 1);
        for (const id of ARCADE_SPONSORS) expect(['campo', 'recompensa']).toContain(SPONSOR_FAMILY[id]);
    });

    it('pegar o Patrocínio entra na escalação (sem teto de vagas); o sorteio da recompensa traz Patrocínio às vezes', () => {
        const run = ready('arcade-patrocinio', {
            sponsors: ['academia'],
            rewards: [
                { kind: 'item', item: 'scopelens' },
                { kind: 'sponsor', id: 'charanga' },
            ],
        });
        useGame.setState({ run });
        useGame.getState().claimReward(1, '');
        const after = useGame.getState().run!;
        expect(after.sponsors).toEqual(['academia', 'charanga']);
        expect(after.status).toBe('lineup');
        // sem teto: com 3 já contratados, o 4º entra; o mesmo de novo não assina nem sai da tela
        useGame.setState({ run: { ...run, sponsors: ['academia', 'silph', 'torcida'] } });
        useGame.getState().claimReward(1, '');
        expect(useGame.getState().run!.sponsors).toEqual(['academia', 'silph', 'torcida', 'charanga']);
        useGame.setState({ run: { ...run, sponsors: ['charanga'] } });
        useGame.getState().claimReward(1, '');
        expect(useGame.getState().run!.status).toBe('reward');
        // a recompensa do arcade sorteia Patrocínio; a da Rota, nunca
        let arcade = 0;
        for (let k = 0; k < 40; k++) {
            useGame.setState({ run: ready(`arcade-sorteio-${k}`, { rerolls: 1 }) });
            useGame.getState().rerollReward();
            arcade += useGame.getState().run!.rewards.filter((r) => r.kind === 'sponsor').length;
        }
        expect(arcade).toBeGreaterThan(0);
    });

    it('copa antiga parada no Mercado: compra, abre pacote, troca Patrocínio e sai pra escalação', () => {
        useGame.setState({ run: oldShop('mercado-fluxo', { money: 4 }) });
        let run = useGame.getState().run!;
        expect(run.money).toBe(14);
        const i = run.shop!.offers.findIndex((o) => o.kind === 'pokemon');
        const offer = run.shop!.offers[i];
        useGame.getState().buyOffer(i, run.bench[0]);
        run = useGame.getState().run!;
        expect(run.money).toBe(14 - offer.price);
        expect(run.picks.some((p) => offer.kind === 'pokemon' && p.uid === offer.inst.uid)).toBe(true);
        // vendido não vende de novo
        useGame.getState().buyOffer(i, run.bench[1]);
        expect(useGame.getState().run!.money).toBe(run.money);
        useGame.getState().leaveShop();
        run = useGame.getState().run!;
        expect(run.status).toBe('lineup');
        expect(run.stage).toBe(1);
        expect(run.shop).toBeNull();
    });

    it('Mercado: Patrocínio sem teto, o 4º custa ₽15 e o 5º ₽20; sem ₽ não compra', () => {
        useGame.setState({
            run: oldShop('mercado-patrocinio', { sponsors: ['loja', 'creche', 'cassino'], money: 40 }),
        });
        const run = useGame.getState().run!;
        const [i, j] = run.shop!.offers.flatMap((o, k) => (o.kind === 'sponsor' ? [k] : []));
        useGame.getState().buyOffer(i);
        let after = useGame.getState().run!;
        expect(after.sponsors).toHaveLength(4);
        expect(after.money).toBe(run.money! - 15);
        useGame.getState().buyOffer(j);
        after = useGame.getState().run!;
        expect(after.sponsors).toHaveLength(5);
        expect(after.money).toBe(run.money! - 15 - 20);

        useGame.setState({ run: { ...after, money: 1, shop: { ...after.shop!, sold: [] } } });
        useGame.getState().buyOffer(0, after.bench[0]);
        expect(useGame.getState().run!.shop!.sold).toEqual([]);
    });

    it('Mercado: vende um reserva pela metade do preço (pra cima); capitão e titular não saem', () => {
        useGame.setState({ run: oldShop('mercado-venda', { money: 0 }) });
        const run = useGame.getState().run!;
        const money = run.money ?? 0;
        useGame.getState().sellBench(run.captainUid!);
        useGame.getState().sellBench(run.lineup.find((u) => u && u !== run.captainUid)!);
        expect(useGame.getState().run!.money ?? 0).toBe(money);
        const uid = run.bench.find((u) => u && u !== run.captainUid)!;
        const inst = run.picks.find((p) => p.uid === uid)!;
        const price = sellPrice(inst);
        expect([2, 3, 4]).toContain(price);
        useGame.getState().sellBench(uid);
        const after = useGame.getState().run!;
        expect(after.money).toBe(money + price);
        expect(after.picks.some((p) => p.uid === uid)).toBe(false);
        expect(after.bench).toContain('');
        expect(sellPrice({ ...inst })).toBe(Math.ceil(PRICES.pokemon[metalOf(viewInstance(inst).overall)] / 2));
    });

    it('Mercado antigo: pacote de tipo abre, você fica com 1 no lugar de um reserva', () => {
        useGame.setState({ run: oldShop('mercado-pacote', { money: 20 }) });
        const i = useGame.getState().run!.shop!.offers.findIndex((o) => o.kind === 'pack');
        useGame.getState().buyOffer(i);
        let run = useGame.getState().run!;
        expect(run.shop!.pack!.length).toBe(3);
        // com o pacote aberto não sai do Mercado
        useGame.getState().leaveShop();
        expect(useGame.getState().run!.status).toBe('shop');
        const card = run.shop!.pack![1];
        useGame.getState().claimPack(1, run.bench[1]);
        run = useGame.getState().run!;
        expect(run.bench[1]).toBe(card.uid);
        expect(run.shop!.pack).toBeUndefined();
    });

    it('save antigo com MT na vitrine aberta: ainda compra e ensina', () => {
        useGame.setState({ run: oldShop('mercado-mt-antiga', { money: 20 }) });
        const run = useGame.getState().run!;
        const target = run.picks.find((p) => p.uid !== run.captainUid && canLearn(p, 'toxic'));
        if (!target) throw new Error('ninguém aprende Toxic neste time');
        const tm = { kind: 'tm' as const, move: 'toxic', leader: null, price: 5 };
        useGame.setState({ run: { ...run, shop: { ...run.shop!, offers: [...run.shop!.offers, tm] } } });
        const forget = target.moves.findIndex((_, i) => !isProtectedMove(target, i));
        useGame.getState().buyOffer(run.shop!.offers.length, target.uid, forget);
        const after = useGame.getState().run!;
        expect(after.money).toBe(run.money! - 5);
        expect(after.picks.find((p) => p.uid === target.uid)!.moves).toContain('toxic');
    });

    it('dá pra fechar o pacote sem pegar nenhuma carta e seguir', () => {
        useGame.setState({ run: oldShop('mercado-pular', { money: 20 }) });
        const run = useGame.getState().run!;
        const card = { ...createInstance(1, new Rng('pular', 'x')), uid: 'pulada' };
        useGame.setState({ run: { ...run, shop: { ...run.shop!, pack: [card] } } });
        useGame.getState().skipPack();
        const after = useGame.getState().run!;
        expect(after.shop!.pack).toBeUndefined();
        expect(after.picks.map((p) => p.uid)).toEqual(run.picks.map((p) => p.uid));
        useGame.getState().leaveShop();
        expect(useGame.getState().run!.status).toBe('lineup');
    });

    it('não entra um segundo Pokémon da mesma espécie (pacote e vitrine podem trazer o mesmo)', () => {
        useGame.setState({ run: oldShop('mercado-repetido', { money: 20 }) });
        const run = useGame.getState().run!;
        const twin = { ...createInstance(run.picks[0].speciesId, new Rng('gemeo', 'x')), uid: 'gemeo' };
        useGame.setState({ run: { ...run, shop: { ...run.shop!, pack: [twin] } } });
        useGame.getState().claimPack(0, run.bench[0]);
        expect(useGame.getState().run!.picks.some((p) => p.uid === 'gemeo')).toBe(false);
    });

    it('Patrocínio de campo vai pro time da partida (carta = campo)', () => {
        const run = ready('mercado-campo', { sponsors: ['academia'] });
        expect(playerTeam(run, 15221311).sponsors).toEqual(['academia']);
        expect(playerTeam({ ...run, sponsors: [] }, 15221311).sponsors).toBeUndefined();
    });
});

describe('Copa longa', () => {
    const start = (seed: string) => {
        useGame.getState().newRun('Pallet FC', seed, undefined, 'longa');
        useGame.getState().autoDraft();
        return useGame.getState().run!;
    };

    it('nasce com o mapa e sem rivais; o time pronto vai pro mapa', () => {
        const run = start('longa-mapa');
        expect(run.mode).toBe('longa');
        expect(run.map?.rows).toBe(9);
        expect(run.opponents).toEqual([]);
        expect(run.status).toBe('map');
        expect(useGame.getState().screen).toBe('map');
    });

    it('casa de partida: rival da prévia na escalação; casa fora do caminho não entra', () => {
        const run = start('longa-casa');
        const far = run.map!.nodes.find((n) => n.row === 4)!;
        useGame.getState().enterNode(far.id);
        expect(useGame.getState().run!.status).toBe('map');
        const first = run.map!.nodes.find((n) => n.row === 0)!;
        useGame.getState().enterNode(first.id);
        const now = useGame.getState().run!;
        expect(now.status).toBe('lineup');
        expect(now.at).toBe(first.id);
        expect(now.opponents[0]?.name).toBeTruthy();
    });

    it('vitória paga ₽ e vai pro prêmio da casa (ou direto pro mapa); derrota na 1ª partida é perdoada', () => {
        const run = start('longa-partida');
        // a casa sem pedra (a da pedra abre a tela dela depois do prêmio)
        const node = run.map!.nodes.find((n) => n.row === 0 && !n.stone && !casaOf(n))!;
        useGame.getState().enterNode(node.id);
        const cur = useGame.getState().run!;
        const team = playerTeam(cur, 15221311);
        useGame.getState().lockMatch(team);
        const m = runMatch(FUTSAL_5, team, cur.opponents[0], `${cur.seed}-stage-0`);
        useGame.getState().recordResult(m);
        const after = useGame.getState().run!;
        expect(after.results[0].final).toBe(false);
        if (m.winner === 0) {
            expect(after.money).toBeGreaterThanOrEqual(5 + ROTA_JOGO_PAY);
            expect(after.status).toBe(node.prize === 'money' ? 'map' : 'reward');
            if (after.status === 'reward') useGame.getState().skipReward();
            expect(useGame.getState().run!.status).toBe('map');
        } else {
            expect(after.status).toBe('map');
            expect(after.cards ?? 0).toBe(0);
        }
    });

    it('a 1ª derrota da Rota não dá amarelo; a 2ª no mapa dá, e a 3ª é o vermelho', () => {
        start('longa-perdoa');
        const lose = (row: number) => {
            const now = useGame.getState().run!;
            const node = now.map!.nodes.find((n) => n.row === row && n.kind === 'jogo' && !n.stone)!;
            // a casa de antes ligada nela (o mapa largo só abre as casas ligadas à atual)
            const from = now.map!.nodes.find((n) => n.next.includes(node.id))?.id ?? null;
            useGame.setState({ run: { ...now, status: 'map', at: from } });
            useGame.getState().enterNode(node.id);
            const cur = useGame.getState().run!;
            const team = playerTeam(cur, 15221311);
            useGame.getState().lockMatch(team);
            const m = runMatch(FUTSAL_5, team, cur.opponents[cur.stage], `${cur.seed}-stage-${cur.stage}`);
            useGame.getState().recordResult({ ...m, winner: 1, score: [0, 3] });
            return useGame.getState().run!;
        };
        const first = lose(0);
        expect(first.status).toBe('map');
        expect(first.cards ?? 0).toBe(0);
        expect(first.results[0].forgiven).toBe(true);
        expect(foulOf(first)).toBe('forgiven');
        const second = lose(2);
        expect(second.status).toBe('map');
        expect(second.cards).toBe(1);
        expect(second.results[1].forgiven).toBeUndefined();
        expect(foulOf(second)).toBe('yellow');
        const third = lose(5);
        expect(third.status).toBe('eliminated');
        expect(foulOf(third)).toBe('red');
    });

    it('Mercado é casa do mapa: juros ao entrar, sair volta pro mapa', () => {
        const run = start('longa-mercado');
        const first = run.map!.nodes.find((n) => n.row === 0)!;
        const shopNode = first.next
            .map((id) => run.map!.nodes.find((n) => n.id === id)!)
            .find((n) => n.kind === 'mercado');
        if (!shopNode) return;
        useGame.setState({ run: { ...run, at: first.id, money: 12 } });
        useGame.getState().enterNode(shopNode.id);
        const shop = useGame.getState().run!;
        expect(shop.status).toBe('shop');
        expect(shop.money).toBe(14);
        useGame.getState().leaveShop();
        expect(useGame.getState().run!.status).toBe('map');
    });

    it('Treino: barra de evolução enche metade, ou Folga (+₽5 e quem está fora volta)', () => {
        const base = start('longa-treino');
        // Charmander no banco: alguém que evolui com certeza
        const evolver = { ...createInstance(4, new Rng('treino', 'x')), uid: 'charmander' };
        const run = { ...base, picks: [...base.picks.slice(0, -1), evolver], bench: [base.bench[0], 'charmander'] };
        expect(evolutionTarget(evolver.speciesId, evolver.uid)).not.toBeNull();
        useGame.setState({ run: { ...run, status: 'treino', money: 3, out: { charmander: 2 } } });
        useGame.getState().train('rest');
        // a Folga: ₽ e quem está fora volta (o Descanso dava +1 sorteio, que não tinha onde gastar)
        expect(useGame.getState().run!.rerolls).toBe(run.rerolls);
        expect(useGame.getState().run!.money).toBe(8);
        expect(useGame.getState().run!.out).toBeUndefined();
        useGame.setState({ run: { ...run, status: 'treino' } });
        useGame.getState().train('evo', evolver.uid);
        expect(useGame.getState().run!.status).toBe('map');
        expect(useGame.getState().run!.picks.find((p) => p.uid === evolver.uid)!.evo).toBe(7);
        // com alguém que evolui, o treino de técnica não vale
        useGame.setState({ run: { ...run, status: 'treino' } });
        useGame.getState().train('item');
        expect(useGame.getState().run!.status).toBe('treino');
    });

    it('Treino sem ninguém que evolua: 1 de 2 itens (sem Pokémon, também no sorteio); depois o grupo', () => {
        const base = start('longa-treino-item');
        // time de quem não evolui mais (Tauros, Lapras, Snorlax, Kangaskhan, Scyther, Pinsir, Aerodactyl)
        const done = [128, 131, 143, 115, 123, 127, 142].map((id, i) => ({
            ...createInstance(id, new Rng('treino-item', `${i}`)),
            uid: `d${i}`,
        }));
        expect(done.every((p) => evolutionTarget(p.speciesId, p.uid) === null)).toBe(true);
        const last = base.map!.nodes.find((n) => n.row === base.map!.rows - 1 && n.kind === 'treino')!;
        const run = {
            ...base,
            picks: done,
            lineup: done.slice(0, 5).map((p) => p.uid),
            bench: done.slice(5).map((p) => p.uid),
            captainUid: 'd0',
            at: last.id,
            rerolls: 1,
            status: 'treino' as const,
        };
        useGame.setState({ run });
        useGame.getState().train('item');
        let now = useGame.getState().run!;
        expect(now.status).toBe('reward');
        expect(now.rewards).toHaveLength(2);
        expect(now.rewards.every((r) => r.kind !== 'pokemon')).toBe(true);
        useGame.getState().rerollReward();
        now = useGame.getState().run!;
        expect(now.rewards.every((r) => r.kind !== 'pokemon')).toBe(true);
        const i = now.rewards.findIndex((r) => r.kind === 'item');
        if (i >= 0) {
            useGame.getState().claimReward(i, 'd1');
            expect(useGame.getState().run!.picks.find((p) => p.uid === 'd1')!.item).toBeTruthy();
        } else useGame.getState().skipReward();
        expect(useGame.getState().run!.status).toBe('group');
    });

    /** Vence o 1º Jogo com o prêmio `prize` (procura a seed em que o time pronto ganha). */
    const winFirstJogo = (prize: Prize, stone?: Stone, from = 0, benchSpecies?: number) => {
        for (let s = from; s < from + 30; s++) {
            const run = start(`longa-rival-${s}`);
            // um Jogo de verdade (no mapa largo a 1ª linha também tem o Ás, com o prêmio dele)
            const first = run.map!.nodes.find((n) => n.row === 0 && !casaOf(n))!;
            const map = { ...run.map!, nodes: run.map!.nodes.map((n) => (n === first ? { ...n, prize, stone } : n)) };
            // `benchSpecies`: um reserva trocado por essa espécie (quem usa a pedra, por exemplo)
            const out = run.bench.find((u) => u !== run.captainUid)!;
            const mon = benchSpecies
                ? { ...createInstance(benchSpecies, new Rng(`b${s}`, 'x')), uid: 'reserva' }
                : null;
            const swap = mon
                ? {
                      picks: [...run.picks.filter((p) => p.uid !== out), mon],
                      bench: run.bench.map((u) => (u === out ? 'reserva' : u)),
                  }
                : {};
            useGame.setState({ run: { ...run, map, ...swap } });
            useGame.getState().enterNode(first.id);
            const cur = useGame.getState().run!;
            const team = playerTeam(cur, 15221311);
            useGame.getState().lockMatch(team);
            const m = runMatch(FUTSAL_5, team, cur.opponents[0], `${cur.seed}-stage-0`);
            useGame.getState().recordResult(m);
            if (m.winner === 0) return { m, rival: cur.opponents[0].name, s };
        }
        throw new Error('nenhuma vitória');
    };

    it('todo Jogo vencido (regra ligada): 1 de 3 do rival, depois o prêmio da casa', () => {
        const before = ROTA_RULES.rivalEveryJogo;
        ROTA_RULES.rivalEveryJogo = true;
        try {
            const { rival } = winFirstJogo('tm');
            let now = useGame.getState().run!;
            expect(now.status).toBe('reward');
            expect(now.rivalPick).toBe(true);
            expect(now.rewards).toHaveLength(3);
            expect(now.rewards.every((r) => r.kind === 'pokemon')).toBe(true);
            expect(now.rewards.some((r) => r.kind === 'pokemon' && r.from === rival)).toBe(true);
            // Dispensar o rival: +₽2 (antes não dava nada) e abre o prêmio (MT) na mesma tela
            const rerolls = now.rerolls;
            const money = now.money ?? 0;
            expect(skipTagOf(now)).toBe('dispensar');
            useGame.getState().skipReward();
            now = useGame.getState().run!;
            expect(now.status).toBe('reward');
            expect(now.rivalPick).toBe(false);
            expect(now.rerolls).toBe(rerolls);
            expect(now.money).toBe(money + 2);
            expect(now.rewards.some((r) => r.kind === 'tm')).toBe(true);
            expect(now.rewards.every((r) => r.kind !== 'pokemon')).toBe(true);
            // o prêmio da casa: pular dá a etiqueta que estava no botão
            const want = applySkip(now);
            expect(skipTagOf(now)).not.toBeNull();
            useGame.getState().skipReward();
            const after = useGame.getState().run!;
            expect(after.status).toBe('map');
            for (const k of ['rerolls', 'money', 'shopFree', 'rivalShift', 'picks'] as const)
                expect(after[k]).toEqual(want[k]);

            // ₽ em dobro: o ₽ entra na vitória, o rival vem igual, e depois volta pro mapa
            const { m } = winFirstJogo('money');
            now = useGame.getState().run!;
            expect(now.results[0].bonus?.prize).toBeGreaterThan(0);
            expect(now.status).toBe('reward');
            expect(now.rewards.every((r) => r.kind === 'pokemon')).toBe(true);
            const w = now.rewards.findIndex((r) => r.kind === 'pokemon');
            const leaving = now.bench.find((u) => u !== now.captainUid)!;
            useGame.getState().claimReward(w, leaving);
            expect(useGame.getState().run!.status).toBe('map');
            expect(m.winner).toBe(0);
        } finally {
            ROTA_RULES.rivalEveryJogo = before;
        }
    });

    it('Jogo com pedra: o rival, o prêmio da casa e depois a pedra (junto, não no lugar)', () => {
        const before = ROTA_RULES.rivalEveryJogo;
        ROTA_RULES.rivalEveryJogo = true;
        try {
            winFirstJogo('item', 'folha');
            expect(useGame.getState().run!.rivalPick).toBe(true);
            useGame.getState().skipReward();
            // o prêmio da casa continua lá
            const prize = useGame.getState().run!;
            expect(prize.status).toBe('reward');
            expect(prize.rewards.length).toBeGreaterThan(0);
            expect(prize.rewards.every((r) => r.kind === 'item')).toBe(true);
            // a pedra: a tela dela se alguém do time evolui com ela; senão vai direto pra Mochila (a linha no prêmio)
            const stoneOutcome = (stone: Stone, from: RunState) => {
                const uses = stoners(from, stone).length > 0;
                const now = useGame.getState();
                if (uses) {
                    expect(now.screen).toBe('event');
                    expect(now.run!.event).toEqual({ id: 'pedra', stone });
                } else {
                    expect(now.run!.status).toBe('map');
                    expect(now.run!.event ?? null).toBeNull();
                    expect(now.run!.bag).toEqual([...(from.bag ?? []), stone]);
                }
                return uses;
            };
            expect(stoneToBag(prize)).toBe(stoners(prize, 'folha').length ? null : 'folha');
            useGame.getState().claimReward(0, prize.lineup[1]);
            const used = [stoneOutcome('folha', prize)];
            // ₽ em dobro com pedra: o ₽ na vitória, o rival e a pedra
            winFirstJogo('money', 'lua');
            expect(useGame.getState().run!.results[0].bonus?.prize).toBeGreaterThan(0);
            const rival = useGame.getState().run!;
            useGame.getState().skipReward();
            used.push(stoneOutcome('lua', rival));
            // as duas saídas foram vistas nas seeds do teste (senão o teste não prova nada)
            expect(used).toContain(false);
        } finally {
            ROTA_RULES.rivalEveryJogo = before;
        }
    });

    it('ponta a ponta: o Pikachu do 1 de 3 do rival vira Raichu com a Pedra do Trovão da mesma casa', () => {
        const before = ROTA_RULES.rivalEveryJogo;
        ROTA_RULES.rivalEveryJogo = true;
        try {
            // a seed em que o rival trouxe o Pikachu (na outra ele traz o Eevee)
            let from = 0;
            let i = -1;
            for (let k = 0; k < 20 && i < 0; k++) {
                from = winFirstJogo('tm', 'trovao', from).s + 1;
                const run = useGame.getState().run!;
                expect(run.rewards.some((r) => r.kind === 'pokemon' && [25, 133].includes(r.inst.speciesId))).toBe(
                    true,
                );
                i = run.rewards.findIndex((r) => r.kind === 'pokemon' && r.inst.speciesId === 25);
            }
            expect(i).toBeGreaterThanOrEqual(0);
            const run = useGame.getState().run!;
            const pika = run.rewards[i];
            const leaving = run.bench.find((u) => u !== run.captainUid)!;
            useGame.getState().claimReward(i, leaving);
            const uid = pika.kind === 'pokemon' ? pika.inst.uid : '';
            expect(useGame.getState().run!.bench).toContain(uid);
            // a MT da casa, depois a pedra: quem acabou de entrar já pode usar
            expect(useGame.getState().run!.status).toBe('reward');
            useGame.getState().skipReward();
            const ev = useGame.getState().run!;
            expect(ev.event).toEqual({ id: 'pedra', stone: 'trovao' });
            expect(choiceTargets(ev, ev.event!, 'stone')).toContain(uid);
            useGame.getState().chooseEvent('usar', uid);
            expect(useGame.getState().screen).toBe('map');
            expect(useGame.getState().run!.picks.find((p) => p.uid === uid)!.speciesId).toBe(26);
        } finally {
            ROTA_RULES.rivalEveryJogo = before;
        }
    });

    it('Rota guardada antes (pedra no lugar do prêmio): depois do rival, a tela da pedra; usar evolui na hora (Eevee + Pedra de Fogo = Flareon)', () => {
        const before = ROTA_RULES.rivalEveryJogo;
        ROTA_RULES.rivalEveryJogo = true;
        try {
            winFirstJogo('pedra', 'fogo');
            // um Eevee no banco (ninguém usando a pedra, ela iria direto pra Mochila sem tela)
            // shiny: o fichário guarda as cartas de edição (a forma nova entra como "evolução")
            const eevee = { ...createInstance(133, new Rng('p', 'e')), uid: 'eevee', shiny: true };
            const won = useGame.getState().run!;
            const leaving = won.bench.find((u) => u !== won.captainUid)!;
            useGame.setState({
                run: {
                    ...won,
                    picks: [...won.picks.filter((p) => p.uid !== leaving), eevee],
                    bench: won.bench.map((u) => (u === leaving ? 'eevee' : u)),
                },
            });
            useGame.getState().skipReward();
            const now = useGame.getState().run!;
            expect(useGame.getState().screen).toBe('event');
            expect(now.event).toEqual({ id: 'pedra', stone: 'fogo' });
            useGame.getState().chooseEvent('usar', 'eevee');
            const after = useGame.getState().run!;
            expect(useGame.getState().screen).toBe('map');
            expect(after.picks.find((p) => p.uid === 'eevee')!.speciesId).toBe(136);
            expect(after.eventNote).toMatchObject({ id: 'pedra', choice: 'usar', target: 'eevee' });
            expect(useGame.getState().binder.some((c) => c.id === '136:shiny' && c.from === 'evolucao')).toBe(true);
        } finally {
            ROTA_RULES.rivalEveryJogo = before;
        }
    });

    it('Sortear de novo no rival: cartas novas do elenco todo dele (antes voltavam as mesmas 3)', () => {
        const before = ROTA_RULES.rivalEveryJogo;
        ROTA_RULES.rivalEveryJogo = true;
        try {
            winFirstJogo('tm');
            const now = useGame.getState().run!;
            const opp = now.opponents[now.stage];
            const roster = new Set([...opp.lineup, ...opp.bench].map((p) => p.speciesId));
            const species = (r: RunState) => r.rewards.flatMap((x) => (x.kind === 'pokemon' ? [x.inst.speciesId] : []));
            const first = species(now);
            useGame.setState({ run: { ...now, rerolls: 1 } });
            useGame.getState().rerollReward();
            const again = useGame.getState().run!;
            expect(again.rerolls).toBe(0);
            expect(species(again)).toHaveLength(3);
            for (const sp of species(again)) expect(roster.has(sp)).toBe(true);
            // o elenco do rival (5 + banco) tem mais de 3 contratáveis: vem pelo menos uma carta nova
            expect(species(again).some((sp) => !first.includes(sp))).toBe(true);
            // sem ninguém novo no elenco, o botão apaga e o sorteio não é gasto
            const only = { ...opp, lineup: opp.lineup.filter((p) => first.includes(p.speciesId)), bench: [] };
            const stuck = { ...now, rerolls: 1, opponents: now.opponents.map((o, i) => (i === now.stage ? only : o)) };
            useGame.setState({ run: stuck });
            useGame.getState().rerollReward();
            expect(useGame.getState().run!.rerolls).toBe(1);
        } finally {
            ROTA_RULES.rivalEveryJogo = before;
        }
    });

    it('Mercado da Rota: a troca grátis do Pular e depois o sorteio pagam a troca de vitrine antes do ₽', () => {
        const run = start('longa-mercado-sorteio');
        const first = run.map!.nodes.find((n) => n.row === 0)!;
        const shopNode = run.map!.nodes.find((n) => n.kind === 'mercado')!;
        const map = {
            ...run.map!,
            nodes: run.map!.nodes.map((n) => (n === first ? { ...n, next: [shopNode.id] } : n)),
        };
        useGame.setState({ run: { ...run, map, at: first.id, money: 10, rerolls: 1, shopFree: 1 } });
        useGame.getState().enterNode(shopNode.id);
        const offers = useGame.getState().run!.shop!.offers;
        const money = useGame.getState().run!.money;
        useGame.getState().rerollShop();
        let now = useGame.getState().run!;
        expect(now.shop!.offers).not.toEqual(offers);
        expect([now.money, now.shopFree, now.rerolls]).toEqual([money, 0, 1]);
        useGame.getState().rerollShop();
        now = useGame.getState().run!;
        expect([now.money, now.rerolls]).toEqual([money, 0]);
        useGame.getState().rerollShop();
        now = useGame.getState().run!;
        expect(now.money).toBeLessThan(money!);
    });

    it('Mochila: a pedra que ninguém usa fica guardada e evolui quem entrar depois; ou vende', () => {
        const run = start('longa-mochila');
        const ev = { id: 'pedra' as const, stone: 'fogo' as const };
        useGame.setState({ run: { ...run, status: 'event', event: ev } });
        expect(eventChoiceIds(run, ev)).toEqual(['usar', 'guardar', 'vender']);
        useGame.getState().chooseEvent('guardar');
        let now = useGame.getState().run!;
        expect(now.status).toBe('map');
        expect(now.bag).toEqual(['fogo']);
        // entra um Growlithe: tira da Mochila e usa
        const growl = { ...createInstance(58, new Rng('mochila', 'g')), uid: 'growl' };
        const leaving = now.bench.find((u) => u !== now.captainUid)!;
        useGame.setState({
            run: {
                ...now,
                picks: [...now.picks.filter((p) => p.uid !== leaving), growl],
                bench: now.bench.map((u) => (u === leaving ? 'growl' : u)),
            },
        });
        useGame.getState().openBag('agua');
        expect(useGame.getState().run!.status).toBe('map');
        useGame.getState().openBag('fogo');
        now = useGame.getState().run!;
        expect(now.event).toEqual({ id: 'pedra', stone: 'fogo', bag: true });
        // guardar de volta não duplica
        useGame.getState().chooseEvent('guardar');
        expect(useGame.getState().run!.bag).toEqual(['fogo']);
        useGame.getState().openBag('fogo');
        useGame.getState().chooseEvent('usar', 'growl');
        now = useGame.getState().run!;
        expect(now.picks.find((p) => p.uid === 'growl')!.speciesId).toBe(59);
        expect(now.bag).toBeUndefined();
        // vender: +₽4
        useGame.setState({ run: { ...now, status: 'event', event: { id: 'pedra', stone: 'lua' }, money: 1 } });
        useGame.getState().chooseEvent('vender');
        expect(useGame.getState().run!.money).toBe(5);
        expect(useGame.getState().run!.bag).toBeUndefined();
    });

    it('Centro sem nada pra tratar vira o PC do Bill: um reserva por uma carta à vista', () => {
        const run = start('longa-pc');
        const centro = { id: 'c-test', row: 0, col: 0, kind: 'centro' as const, next: [] };
        const map = { ...run.map!, nodes: [...run.map!.nodes.filter((n) => n.row !== 0), centro] };
        useGame.setState({ run: { ...run, map, cards: 0 } });
        useGame.getState().enterNode('c-test');
        const now = useGame.getState().run!;
        expect(now.event?.id).toBe('pc');
        const card = now.event!.cards![0];
        const leaving = now.bench.find((u) => u !== now.captainUid)!;
        useGame.getState().chooseEvent('trocar', leaving);
        const after = useGame.getState().run!;
        expect(after.bench).toContain(card.uid);
        expect(after.picks.some((p) => p.uid === leaving)).toBe(false);
        // com amarelo, é o Centro de sempre
        useGame.setState({ run: { ...run, map, cards: 1, at: null, path: [] } });
        useGame.getState().enterNode('c-test');
        expect(useGame.getState().run!.event?.id).toBe('centro');
    });

    it('Rota guardada antes da 0.9.44 (sem Mochila nem troca grátis): carrega e as telas novas funcionam', () => {
        const run = start('longa-guardada');
        // como o 0.9.43 salvava: sem `bag`, sem `shopFree`, com a nota de "Deixar" a pedra
        const old = { ...run, eventNote: { id: 'pedra', choice: 'deixar', cost: 0 } } as RunState;
        delete (old as Partial<RunState>).bag;
        delete (old as Partial<RunState>).shopFree;
        const save = migrateSave({ run: old, records: { cups: 0, titles: 0, perfect: 0 } }, SAVE_VERSION);
        expect(save.run?.bag).toBeUndefined();
        expect(save.run?.shopFree).toBeUndefined();
        useGame.setState({ run: { ...save.run!, status: 'event', event: { id: 'pedra', stone: 'agua' } } });
        useGame.getState().chooseEvent('guardar');
        expect(useGame.getState().run!.bag).toEqual(['agua']);
        const shopNode = run.map!.nodes.find((n) => n.kind === 'mercado')!;
        const first = run.map!.nodes.find((n) => n.row === 0)!;
        const map = {
            ...run.map!,
            nodes: run.map!.nodes.map((n) => (n === first ? { ...n, next: [shopNode.id] } : n)),
        };
        useGame.setState({ run: { ...save.run!, map, at: first.id, rerolls: 0, money: 10 } });
        useGame.getState().enterNode(shopNode.id);
        const money = useGame.getState().run!.money!;
        useGame.getState().rerollShop();
        expect(useGame.getState().run!.money).toBeLessThan(money);
    });

    it('regra desligada: ₽ em dobro volta direto pro mapa (sem recompensa)', () => {
        const before = ROTA_RULES.rivalEveryJogo;
        ROTA_RULES.rivalEveryJogo = false;
        try {
            winFirstJogo('money');
            expect(useGame.getState().run!.status).toBe('map');
        } finally {
            ROTA_RULES.rivalEveryJogo = before;
        }
    });

    it('Jogo vencido (11/11/2026): o ₽ no lugar do 1 de 3 do rival, depois só o prêmio da casa', () => {
        expect(ROTA_RULES.rivalEveryJogo).toBe(false);
        const { m } = winFirstJogo('tm');
        const now = useGame.getState().run!;
        expect(now.rivalPick).toBe(false);
        expect(now.status).toBe('reward');
        expect(now.rewards.some((r) => r.kind === 'tm')).toBe(true);
        expect(now.rewards.every((r) => r.kind !== 'pokemon' && r.kind !== 'sponsor')).toBe(true);
        expect(now.money).toBe(longWinEarnings(m.score, [], true).total);
        expect(longWinEarnings(m.score, [], true).total).toBe(longWinEarnings(m.score).total + ROTA_JOGO_PAY);
        // ₽ em dobro dobra o Jogo inteiro, e não tem tela de recompensa
        const two = winFirstJogo('money');
        const paid = useGame.getState().run!;
        expect(paid.status).toBe('map');
        expect(paid.money).toBe(2 * longWinEarnings(two.m.score, [], true).total);
    });

    it('₽ em dobro com pedra: sem tela de recompensa, a pedra vem direto (o "Continuar" abre ela) ou vai pra Mochila', () => {
        // um Clefairy no banco: a Pedra da Lua tem quem usar
        winFirstJogo('money', 'lua', 0, 35);
        const now = useGame.getState().run!;
        expect(now.status).toBe('event');
        expect(now.event).toEqual({ id: 'pedra', stone: 'lua' });
        useGame.setState({ screen: 'result' });
        useGame.getState().advance();
        expect(useGame.getState().screen).toBe('event');
        useGame.getState().chooseEvent('usar', 'reserva');
        expect(useGame.getState().run!.picks.find((p) => p.uid === 'reserva')!.speciesId).toBe(36);
        // ninguém usa (um Caterpie no lugar): direto pra Mochila, com a nota no mapa
        winFirstJogo('money', 'lua', 0, 10);
        const bag = useGame.getState().run!;
        if (stoners(bag, 'lua').length) return;
        expect(bag.status).toBe('map');
        expect(bag.bag).toEqual(['lua']);
        expect(bag.eventNote).toMatchObject({ id: 'pedra', choice: 'guardar' });
    });
});

describe('Rota Índigo: fase de grupos', () => {
    it('depois do Treino vem o grupo; 3 rodadas; quem fica entre os 2 primeiros joga a Final contra a Liga Índigo', () => {
        useGame.getState().newRun('Pallet FC', 'grupo-1', undefined, 'longa');
        useGame.getState().autoDraft();
        const run = useGame.getState().run!;
        const treino = run.map!.nodes.find((n) => n.row === run.map!.rows - 1 && n.kind === 'treino')!;
        // 4 partidas das eliminatórias "jogadas" (só os resultados), parado no Treino
        const results = [0, 1, 2, 3].map((stage) => ({
            stage,
            opponent: 'x',
            score: [2, 1] as [number, number],
            shootout: null,
            won: true,
        }));
        useGame.setState({ run: { ...run, at: treino.id, status: 'treino', results, stage: 3 } });
        useGame.getState().train('rest');
        let now = useGame.getState().run!;
        expect(now.status).toBe('group');
        expect(now.group?.rivals).toHaveLength(3);
        for (let md = 0; md < 3; md++) {
            useGame.getState().playNext();
            now = useGame.getState().run!;
            expect(now.status).toBe('lineup');
            expect(now.stage).toBe(4 + md);
            expect(now.opponents[now.stage].name).toBe(now.group!.rivals[md].name);
            const team = playerTeam(now, 15221311);
            useGame.getState().lockMatch(team);
            useGame
                .getState()
                .recordResult(runMatch(FUTSAL_5, team, now.opponents[now.stage], `${now.seed}-stage-${now.stage}`));
            now = useGame.getState().run!;
            if (now.status === 'eliminated') {
                expect(md).toBe(2);
                return;
            }
            if (now.status === 'reward') useGame.getState().skipReward();
            expect(useGame.getState().run!.status).toBe('group');
        }
        useGame.getState().playNext();
        now = useGame.getState().run!;
        expect(now.stage).toBe(7);
        expect(now.opponents[7].name).toBe('Liga Índigo');
    });

    it('tabela: vitória 3, vitória nos pênaltis 2, derrota nos pênaltis 1', () => {
        const rivals = [0, 1, 2].map((i) => ({ name: `R${i}`, color: 0 }) as never);
        const results = [
            { stage: 4, score: [3, 1] as [number, number], won: true, shootout: null },
            { stage: 5, score: [2, 2] as [number, number], won: true, shootout: [4, 3] },
            { stage: 6, score: [1, 1] as [number, number], won: false, shootout: [2, 4] },
        ];
        const rows = groupTable({ seed: 'tab', teamName: 'Eu', group: { rivals }, results }, 0);
        expect(rows.find((r) => r.you)!.pts).toBe(6);
        expect(rows.reduce((n, r) => n + r.played, 0)).toBe(12);
    });
});

describe('Música (configuração nova)', () => {
    it('save antigo sem musicVolume ganha o padrão e mantém o resto', () => {
        const { musicVolume: _m, ...old } = { ...DEFAULT_SETTINGS, volume: 0.2 };
        const s = withSettingDefaults(old as Settings);
        expect(s.musicVolume).toBe(DEFAULT_SETTINGS.musicVolume);
        expect(s.volume).toBe(0.2);
        expect(withSettingDefaults({ ...DEFAULT_SETTINGS, musicVolume: 0 }).musicVolume).toBe(0);
    });
});

describe('trocar o capitão na escalação', () => {
    const g = () => useGame.getState();
    const lineupRun = () => {
        g().newRun('Pallet FC', 'teste-capitao');
        g().autoDraft();
        return g().run!;
    };

    it('outro titular vira capitão; banco, travado e fora da escalação não', () => {
        const run = lineupRun();
        expect(run.status).toBe('lineup');
        const novo = run.lineup.find((u) => u !== run.captainUid)!;
        g().setCaptain(novo);
        expect(g().run!.captainUid).toBe(novo);
        expect(playerTeam(g().run!).captainUid).toBe(novo);
        // reserva não vira capitão (a aura e o golpe máximo são de quem está em quadra)
        g().setCaptain(run.bench[0]);
        expect(g().run!.captainUid).toBe(novo);
        // com a partida travada (saiu no meio e voltou) não troca: a partida segue com o time que começou
        g().lockMatch(playerTeam(g().run!));
        g().setCaptain(run.captainUid!);
        expect(g().run!.captainUid).toBe(novo);
        // fora da escalação (recompensa, mapa...) também não
        useGame.setState({ run: { ...g().run!, lockedTeam: null, status: 'reward' } });
        g().setCaptain(run.captainUid!);
        expect(g().run!.captainUid).toBe(novo);
    });

    it('a proteção do banco vai pro capitão novo: o antigo pode sair por um reforço, o novo não', () => {
        const run = lineupRun();
        const old = run.captainUid!;
        const novo = run.lineup.find((u) => u !== old)!;
        g().setCaptain(novo);
        // os dois vão pro banco (troca com os dois primeiros reservas)
        g().swapSlots({ zone: 'lineup', index: g().run!.lineup.indexOf(old) }, { zone: 'bench', index: 0 });
        g().swapSlots({ zone: 'lineup', index: g().run!.lineup.indexOf(novo) }, { zone: 'bench', index: 1 });
        expect(g().run!.bench.slice(0, 2)).toEqual([old, novo]);
        const ids = new Set(g().run!.picks.map((p) => p.speciesId));
        const sp = [1, 4, 7, 25, 133, 143].find((id) => !ids.has(id))!;
        const inst = { ...createInstance(sp, new Rng('cap', 'reforco')), uid: 'reforco' };
        const reward = { kind: 'pokemon' as const, inst, from: null };
        useGame.setState({ run: { ...g().run!, status: 'reward', rewards: [reward] } });
        g().claimReward(0, novo);
        expect(g().run!.picks.some((p) => p.uid === novo)).toBe(true);
        expect(g().run!.status).toBe('reward');
        g().claimReward(0, old);
        expect(g().run!.picks.some((p) => p.uid === old)).toBe(false);
        expect(g().run!.bench).toContain('reforco');
    });

    // a barra do golpe máximo é contada dos eventos de cada partida (maxCharge): começa vazia, nada passa de uma pra outra
    it('a próxima partida sai com o capitão novo', () => {
        const run = lineupRun();
        const novo = run.lineup.find((u) => u !== run.captainUid)!;
        g().setCaptain(novo);
        const team = playerTeam(g().run!);
        const m = runMatch(FUTSAL_5, team, team, 'teste-capitao-barra');
        expect(m.roster.find((r) => r.team === 0 && r.captain)?.uid).toBe(novo);
    });
});

describe('selo NOVO (Pokédex de antes das cartas aparecerem)', () => {
    it('as opções do draft são novas mesmo com o "visto" já gravado; na 2ª vez deixam de ser', () => {
        const g = () => useGame.getState();
        useGame.setState({ dex: {} });
        g().newRun('Pallet FC', 'teste-novo');
        g().chooseFormation(g().run!.formation);
        const cap = g().run!.options;
        // o "visto" já foi gravado quando a carta nasceu: ler só a Dex diria que ninguém é novo
        for (const o of cap) expect(g().dex[o.speciesId]).toBeDefined();
        for (const o of cap) expect(isNovo(g().dex, o.speciesId)).toBe(true);
        // capitão escolhido, próxima rodada: novo só quem não estava na Dex antes dela
        g().pick(cap[0].uid, { zone: 'lineup', index: 0 });
        const before = new Set(Object.keys(g().dex).map(Number));
        g().chooseSlot({ zone: 'lineup', index: 1 });
        for (const o of g().run!.options) expect(isNovo(g().dex, o.speciesId)).toBe(!before.has(o.speciesId));
    });
});
