import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { newUltimate } from './ultimate/ultimate';

vi.mock('idb-keyval', () => ({ get: async () => undefined, set: async () => {}, del: async () => {} }));

import { placeBalloon } from '../ui/coach/place';
import {
    AMB_TABS,
    ambEarned,
    ambFresh,
    ambLit,
    COACH_GROUPS,
    COACH_IDS,
    COACH_REPLAY,
    coachSeen,
    isFirstVisit,
    modeMenuDue,
    relampagoJogoDue,
    resumeCupDue,
    rotaNovaDue,
    whenHydrated,
} from './coach';
import { DEFAULT_SETTINGS, migrateSave, type PersistedSave, withUnlocks } from './game-store';
import { mergeProfileUnlocks } from './missions';
import { DEFAULT_PROFILE, EMPTY_CAREER } from './profile';

const save = (patch: Partial<PersistedSave> = {}): PersistedSave => ({
    run: null,
    ultimate: newUltimate('t', 0),
    settings: { ...DEFAULT_SETTINGS, lang: 'pt' },
    records: { cups: 0, titles: 0, perfect: 0 },
    profile: { ...DEFAULT_PROFILE, seen: [] },
    dex: {},
    moves: {},
    binder: [],
    career: EMPTY_CAREER,
    onboarded: false,
    parkedRuns: [],
    hall: [],
    duels: [],
    daily: [],
    ...patch,
});

describe('balões do tutorial: o que já foi jogado não aparece', () => {
    it('backup v6 de verdade (4 copas rápidas, Hall): Home e Relâmpago vistos; o resto continua novo', () => {
        for (const lang of ['pt', 'en']) {
            const backup = JSON.parse(readFileSync(`scripts/fixtures/backup-v6-${lang}.json`, 'utf8'));
            const s = migrateSave(backup.save, backup.version);
            const coach = s.profile.coach;
            expect(Array.isArray(coach)).toBe(true);
            expect(coachSeen(coach, 'intro')).toBe(true);
            for (const id of COACH_GROUPS.relampago) expect(coachSeen(coach, id)).toBe(true);
            for (const id of ['rota', 'rotaGrupo', 'duelo', 'dueloSala', 'dia', 'liga'] as const)
                expect(coachSeen(coach, id)).toBe(false);
        }
    });

    it('aviso do duelo da bicuda: aparece até marcar como visto, e fica de fora do grupo dos outros', () => {
        expect(coachSeen([], 'bicuda')).toBe(false);
        expect(coachSeen(['intro'], 'bicuda')).toBe(false);
        expect(coachSeen(['bicuda'], 'bicuda')).toBe(true);
        expect(COACH_GROUPS.bicuda).toEqual(['bicuda']);
    });

    it('quem nunca jogou vê tudo', () => {
        expect(withUnlocks(save()).profile.coach).toEqual([]);
    });

    it('Duelo e Copa do Dia jogados contam; Rota jogada conta, sem apagar a Relâmpago', () => {
        const s = withUnlocks(
            save({
                onboarded: true,
                records: { cups: 1, titles: 0, perfect: 0, longCups: 1, duelWins: 2 },
                daily: [{ day: '2026-10-20' } as PersistedSave['daily'][number]],
            }),
        );
        const c = s.profile.coach;
        expect(['rota', 'rotaGrupo', 'duelo', 'dueloSala', 'dia'].every((id) => c?.includes(id))).toBe(true);
        expect(coachSeen(c, 'relampago')).toBe(false);
        expect(coachSeen(c, 'liga')).toBe(false);
    });

    it('o campo existente não é recalculado, e a nuvem junta os dois lados', () => {
        const s = withUnlocks(save({ profile: { ...DEFAULT_PROFILE, seen: [], coach: ['dia'] }, onboarded: true }));
        expect(s.profile.coach).toEqual(['dia']);
        const merged = mergeProfileUnlocks({ ...DEFAULT_PROFILE, coach: ['dia'] }, { coach: ['liga', 'dia'] });
        expect(merged.coach).toEqual(expect.arrayContaining(['dia', 'liga']));
    });

    it('todo id tem grupo e Pular vale pro grupo do próprio id', () => {
        for (const id of COACH_IDS) expect(COACH_GROUPS[id]).toContain(id);
    });

    it('Time Ultimate: Pular vale pros 3 balões (Início, Clube, Jogar), a repetida fica de fora, e volta pela Ajuda', () => {
        for (const id of ['ut', 'utClube', 'utJogar'] as const)
            expect(COACH_GROUPS[id]).toEqual(['ut', 'utClube', 'utJogar']);
        expect(COACH_GROUPS.utRepetida).toEqual(['utRepetida']);
        expect(COACH_REPLAY).toContain('ut');
    });
});

describe('balão da Rota Índigo (rotaNova)', () => {
    const one = { cups: 1 };
    it('só depois da 1ª copa, com a Home de 1ª visita já vista, e uma vez só', () => {
        expect(rotaNovaDue({ cups: 0 }, ['intro'])).toBe(false);
        expect(rotaNovaDue(one, [])).toBe(false);
        expect(rotaNovaDue(one, ['intro'])).toBe(true);
        expect(rotaNovaDue(one, ['intro', 'rotaNova'])).toBe(false);
        expect(rotaNovaDue({ cups: 2 }, ['intro'])).toBe(false);
        expect(rotaNovaDue({ cups: 1, longCups: 1 }, ['intro'])).toBe(false);
    });
});

describe('placeBalloon: o balão nunca cobre o alvo', () => {
    const overlaps = (a: { left: number; top: number; width: number; height: number }, b: typeof a) =>
        a.left < b.left + b.width && b.left < a.left + a.width && a.top < b.top + b.height && b.top < a.top + a.height;
    const sizes: [number, number][] = [
        [320, 568],
        [390, 844],
        [844, 390],
        [1440, 900],
    ];
    it.each(sizes)('em %ix%i, alvos de vários tamanhos e lugares', (vw, vh) => {
        const b = { width: Math.min(300, vw - 16), height: 110 };
        for (const fy of [0.05, 0.4, 0.9]) {
            for (const fx of [0.05, 0.5, 0.9]) {
                const hole = { left: vw * fx - 40, top: vh * fy - 20, width: 80, height: 40 };
                const p = placeBalloon(hole, b, vw, vh);
                expect(p.side).not.toBe('inside');
                expect(overlaps({ ...b, left: p.left, top: p.top }, hole)).toBe(false);
                expect(p.left).toBeGreaterThanOrEqual(0);
                expect(p.left + b.width).toBeLessThanOrEqual(vw);
                expect(p.top).toBeGreaterThanOrEqual(0);
                expect(p.top + b.height).toBeLessThanOrEqual(vh);
            }
        }
    });
});

describe('Home da 1ª visita (só o "Jogar")', () => {
    it('save novo vê a Home de 1ª visita; quem começou uma copa, jogou Duelo ou Copa do Dia vê a de sempre', () => {
        expect(isFirstVisit(save())).toBe(true);
        expect(isFirstVisit(save({ onboarded: true }))).toBe(false);
        expect(isFirstVisit(save({ records: { cups: 1, titles: 0, perfect: 0 } }))).toBe(false);
        expect(isFirstVisit(save({ duels: [{ id: 'x' } as PersistedSave['duels'][number]] }))).toBe(false);
        expect(isFirstVisit(save({ daily: [{ day: '2026-10-20' } as PersistedSave['daily'][number]] }))).toBe(false);
    });

    it('save antigo (backup v6) nunca cai na Home de 1ª visita', () => {
        for (const lang of ['pt', 'en']) {
            const backup = JSON.parse(readFileSync(`scripts/fixtures/backup-v6-${lang}.json`, 'utf8'));
            const old = { ...backup.save };
            delete old.onboarded; // save de antes do campo: vale o histórico
            expect(isFirstVisit(migrateSave(old, backup.version))).toBe(false);
        }
    });
});

describe('copa em andamento na abertura', () => {
    it('volta direto pra copa; copa acabada, sem copa ou link com parâmetro ficam na abertura de sempre', () => {
        const run = (status: string) => ({ run: { status, seed: 'abc' } as PersistedSave['run'] });
        expect(resumeCupDue(run('lineup'))).toBe(true);
        expect(resumeCupDue(run('shop'), '?vel=16')).toBe(true);
        expect(resumeCupDue(run('champion'))).toBe(false);
        expect(resumeCupDue(run('eliminated'))).toBe(false);
        expect(resumeCupDue(save())).toBe(false);
        expect(resumeCupDue(run('lineup'), '?duelo=K7M2QX')).toBe(false);
        expect(resumeCupDue(run('lineup'), '?seed=abc')).toBe(true);
        expect(resumeCupDue(run('lineup'), '?seed=outra')).toBe(false);
    });
});

describe('menu de modos na abertura', () => {
    it('só pra quem já terminou uma partida; save novo e copa só começada vão direto pra Home', () => {
        expect(modeMenuDue(save())).toBe(false);
        expect(modeMenuDue(save({ onboarded: true }))).toBe(false);
        expect(modeMenuDue(save({ career: { ...EMPTY_CAREER, matches: 1 } }))).toBe(true);
        // save de antes da carreira: a copa jogada conta
        expect(modeMenuDue(save({ records: { cups: 1, titles: 0, perfect: 0 } }))).toBe(true);
        expect(modeMenuDue(save({ duels: [{ id: 'x' } as PersistedSave['duels'][number]] }))).toBe(true);
    });

    it('link de duelo e demo abrem a tela deles, sem o menu', () => {
        const played = save({ career: { ...EMPTY_CAREER, matches: 3 } });
        expect(modeMenuDue(played, '?duelo=K7M2QX')).toBe(false);
        expect(modeMenuDue(played, '?demo=campeao')).toBe(false);
        expect(modeMenuDue(played, '?vel=8')).toBe(true);
    });

    it('?lab=ultimate abre o menu até num save novo (a prévia não tinha caminho pro Time Ultimate)', () => {
        expect(modeMenuDue(save(), '?lab=ultimate')).toBe(true);
        expect(modeMenuDue(save(), '?lab=ultimate-off')).toBe(false);
    });
});

describe('whenHydrated', () => {
    it('save que já carregou antes da assinatura ainda avisa (a Home de quem voltou ficava sem os modos)', () => {
        const cb = vi.fn();
        whenHydrated({ hasHydrated: () => true, onFinishHydration: () => () => {} }, cb);
        expect(cb).toHaveBeenCalledTimes(1);
    });

    it('save que ainda vai carregar avisa quando terminar', () => {
        const cb = vi.fn();
        let done = () => {};
        const onFinishHydration = (fn: () => void) => {
            done = fn;
            return () => {};
        };
        whenHydrated({ hasHydrated: () => false, onFinishHydration }, cb);
        expect(cb).not.toHaveBeenCalled();
        done();
        expect(cb).toHaveBeenCalledTimes(1);
    });
});

describe('balão relampagoJogo', () => {
    it('só depois do 1º gol ou no intervalo, nunca no apito inicial', () => {
        expect(relampagoJogoDue([0, 0], false)).toBe(false);
        expect(relampagoJogoDue([1, 0], false)).toBe(true);
        expect(relampagoJogoDue([0, 2], false)).toBe(true);
        expect(relampagoJogoDue([0, 0], true)).toBe(true);
    });
});

describe('abas dos ambientes acendem pela progressão (menos-e-mais.md §7 C)', () => {
    const fresh = (patch: Partial<PersistedSave> = {}) => {
        const s = save(patch);
        return { ...s, profile: { ...s.profile, ambLit: [] } };
    };
    const cups = (n: number, titles = 0) => ({ records: { cups: n, titles, perfect: 0 } });

    it('save novo: só o Estádio; 1ª partida acende o Lab; 1ª copa, a Rota e a Sede; 2ª copa ou título, a Arena', () => {
        expect(ambLit(fresh())).toEqual(['estadio']);
        expect(ambLit(fresh({ career: { ...EMPTY_CAREER, matches: 1 } }))).toEqual(['lab', 'estadio']);
        expect(ambLit(fresh({ ...cups(1), career: { ...EMPTY_CAREER, matches: 4 } }))).toEqual([
            'lab',
            'rota',
            'estadio',
            'sede',
        ]);
        expect(ambLit(fresh(cups(2)))).toEqual([...AMB_TABS]);
        expect(ambLit(fresh(cups(1, 1)))).toEqual([...AMB_TABS]);
        // o convidado do Duelo já jogou na Arena: ela fica acesa
        expect(ambEarned(fresh({ duels: [{ id: 'x' } as PersistedSave['duels'][number]] }))).toContain('arena');
    });

    it('aba acesa nunca apaga; o destaque sai só pra aba recém-acesa (nunca o Estádio)', () => {
        const s = fresh(cups(1));
        expect(ambFresh(s)).toEqual(['lab', 'rota', 'sede']);
        const after = { ...s, profile: { ...s.profile, ambLit: ['lab', 'rota', 'sede', 'arena'] } };
        expect(ambFresh(after)).toEqual([]);
        expect(ambLit(after)).toEqual([...AMB_TABS]);
    });

    it('save antigo (backup v6) continua com as 5 abas acesas e sem destaque; save vazio sem o campo, só o Estádio', () => {
        for (const lang of ['pt', 'en']) {
            const backup = JSON.parse(readFileSync(`scripts/fixtures/backup-v6-${lang}.json`, 'utf8'));
            const s = migrateSave(backup.save, backup.version);
            expect(ambLit(s)).toEqual([...AMB_TABS]);
            expect(ambFresh(s)).toEqual([]);
        }
        expect(ambLit(withUnlocks(save()))).toEqual(['estadio']);
        // quem já jogou uma partida antes desta versão também não perde aba
        expect(ambLit(withUnlocks(save({ career: { ...EMPTY_CAREER, matches: 1 } })))).toEqual([...AMB_TABS]);
    });
});
