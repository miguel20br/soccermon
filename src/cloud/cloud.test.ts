import { afterAll, describe, expect, it, vi } from 'vitest';

/**
 * Sincronização com a nuvem de ponta a ponta (cloud.ts), com um Supabase de mentira: o que sobe, quando a hora local
 * é marcada e o que a conta nova recebe quando o aparelho era de outra conta.
 */
const sb = vi.hoisted(() => {
    const rows = new Map<string, { data: unknown; updated_at: string; version: number }>();
    const upserts: { table: string; row: Record<string, unknown> }[] = [];
    let onAuth: ((event: string, session: unknown) => void) | null = null;
    const client = {
        auth: {
            onAuthStateChange: (cb: typeof onAuth) => {
                onAuth = cb;
                return { data: { subscription: { unsubscribe() {} } } };
            },
            signOut: async () => ({ error: null }),
            initialize: async () => {},
        },
        realtime: { connect() {} },
        from: (table: string) => ({
            upsert: async (row: Record<string, unknown>) => {
                upserts.push({ table, row });
                return { error: null };
            },
            // gravação condicional do save (U-01): insere só se não existe, atualiza só se `updated_at` bate
            insert: (row: Record<string, unknown>) => ({
                select: async () => {
                    const uid = row.user_id as string;
                    if (rows.has(uid)) return { data: null, error: { code: '23505' } };
                    rows.set(uid, row as never);
                    upserts.push({ table, row });
                    return { data: [{ user_id: uid }], error: null };
                },
            }),
            update: (patch: Record<string, unknown>) => ({
                eq: (_c: string, uid: string) => ({
                    gte: (_c2: string, from: string) => ({
                        lt: (_c3: string, to: string) => ({
                            select: async () => {
                                const cur = rows.get(uid);
                                const at = cur ? Date.parse(cur.updated_at) : Number.NaN;
                                if (!(at >= Date.parse(from) && at < Date.parse(to))) return { data: [], error: null };
                                rows.set(uid, { ...cur, ...patch } as never);
                                upserts.push({ table, row: patch });
                                return { data: [{ user_id: uid }], error: null };
                            },
                        }),
                    }),
                }),
            }),
            select: () => ({
                eq: (_col: string, uid: string) => ({
                    maybeSingle: async () => ({ data: rows.get(uid) ?? null, error: null }),
                }),
            }),
        }),
    };
    return {
        rows,
        upserts,
        client,
        signIn: (id: string) => onAuth?.('SIGNED_IN', { user: { id, user_metadata: {} } }),
    };
});

vi.mock('@supabase/supabase-js', () => ({ createClient: () => sb.client }));
vi.mock('idb-keyval', () => ({ get: async () => undefined, set: async () => {}, del: async () => {} }));
vi.stubEnv('VITE_SUPABASE_URL', 'https://teste.supabase.co');
vi.stubEnv('VITE_SUPABASE_PUBLISHABLE_KEY', 'chave');
const mem = new Map<string, string>();
const storage = {
    getItem: (k: string) => mem.get(k) ?? null,
    setItem: (k: string, v: string) => void mem.set(k, String(v)),
    removeItem: (k: string) => void mem.delete(k),
    key: (i: number) => [...mem.keys()][i] ?? null,
    get length() {
        return mem.size;
    },
};
vi.stubGlobal('localStorage', storage);
vi.stubGlobal('sessionStorage', storage);
// os relógios pela global na hora da chamada (o vi.useFakeTimers troca a global)
vi.stubGlobal('window', {
    location: { search: '', hash: '', origin: '', pathname: '/' },
    setTimeout: (f: () => void, ms: number) => setTimeout(f, ms),
    clearTimeout: (id: number) => clearTimeout(id),
});

const { loadCloud, startCloudSync, cloudUserId, tokenIssuedAt } = await import('./cloud');
const { useGame, savePart, SAVE_VERSION } = await import('../store/game-store');
const { newUltimate } = await import('../store/ultimate/ultimate');
const { claim, useDesafio } = await import('./desafio');
const { setUtNow } = await import('../store/ultimate/clock');
const { useSaveHealth } = await import('../store/save-health');

afterAll(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
});

const until = async (ok: () => boolean) => {
    for (let i = 0; i < 1000 && !ok(); i++) await new Promise((r) => setTimeout(r, 10));
    expect(ok()).toBe(true);
};
const saves = () => sb.upserts.filter((u) => u.table === 'saves');

describe('sincronização com a nuvem', () => {
    it('mudar só o Time Ultimate marca a hora local e sobe o save', async () => {
        await until(() => useGame.persist.hasHydrated());
        startCloudSync();
        await loadCloud();
        sb.signIn('conta-a');
        // conta sem save e aparelho sem progresso: sobe direto
        await until(() => cloudUserId() === 'conta-a' && saves().length === 1);

        vi.useFakeTimers();
        try {
            mem.set('soccermon-local-updated', '1');
            const u = useGame.getState().ultimate;
            useGame.setState({ ultimate: { ...u, fichas: u.fichas + 50 } });
            expect(Number(mem.get('soccermon-local-updated'))).toBeGreaterThan(1);
            await vi.advanceTimersByTimeAsync(3000);
        } finally {
            vi.useRealTimers();
        }
        expect(saves()).toHaveLength(2);
        const up = saves()[1].row.data as ReturnType<typeof savePart>;
        expect(up.ultimate.fichas).toBe(useGame.getState().ultimate.fichas);
    });

    it('jogo aberto em outra aba: esta não sobe nada pra nuvem nem marca a hora local (QA 06/12)', async () => {
        const before = saves().length;
        const u = useGame.getState().ultimate;
        mem.set('soccermon-local-updated', '1');
        useSaveHealth.setState({ elsewhere: true });
        vi.useFakeTimers();
        try {
            useGame.setState({ ultimate: { ...u, fichas: 0, cards: [] } });
            await vi.advanceTimersByTimeAsync(3000);
            useGame.setState({ ultimate: u });
        } finally {
            vi.useRealTimers();
            useSaveHealth.setState({ elsewhere: false });
        }
        expect(saves()).toHaveLength(before);
        expect(mem.get('soccermon-local-updated')).toBe('1');
    });

    it('entrar com outra conta não traz o Time Ultimate da conta anterior', async () => {
        // o aparelho agora é da conta A, com Fichas; a conta B tem o próprio UT na nuvem
        const mineA = useGame.getState().ultimate;
        expect(mineA.fichas).toBe(50);
        const ofB = { ...newUltimate('b'), fichas: 7 };
        sb.rows.set('conta-b', {
            data: { ...savePart(useGame.getState()), ultimate: ofB, dex: {} },
            updated_at: new Date().toISOString(),
            version: SAVE_VERSION,
        });
        sb.signIn('conta-b');
        await until(() => cloudUserId() === 'conta-b' && useGame.getState().ultimate.salt === 'b');
        expect(useGame.getState().ultimate.fichas).toBe(7);

        // conta C sem save nenhum: nasce com um UT novo, e não com o da B
        sb.signIn('conta-c');
        await until(() => cloudUserId() === 'conta-c' && useGame.getState().ultimate.salt !== 'b');
        expect(useGame.getState().ultimate.fichas).toBe(0);
    });

    it('os gols do Desafio da conta anterior não abrem prêmio na conta nova', () => {
        setUtNow(Date.parse('2026-12-20T12:00:00-03:00'));
        try {
            expect(cloudUserId()).toBe('conta-c');
            // a conta B tinha 37 gols; a C acabou de entrar e a leitura dos gols dela ainda não voltou
            useDesafio.setState({ total: 10000, meus: 37, uid: 'conta-b' });
            claim();
            expect(useGame.getState().ultimate.gifts).toEqual([]);
            // os gols são desta conta: abre
            useDesafio.setState({ uid: 'conta-c' });
            claim();
            expect(useGame.getState().ultimate.gifts).toHaveLength(8);
        } finally {
            setUtNow(null);
        }
    });
    it('aba velha não sobrescreve a nuvem: a gravação vê que o celular subiu antes e junta (achado U-01)', async () => {
        sb.signIn('conta-d');
        await until(() => cloudUserId() === 'conta-d' && sb.rows.has('conta-d'));
        await until(() => useGame.getState().ultimate.salt !== 'b' && saves().length > 0);
        const before = saves().length;
        // o celular joga e sobe: 9 copas e 7 partidas do Time Ultimate
        const phone = savePart(useGame.getState());
        const phoneAt = new Date(Date.now() + 60_000).toISOString();
        sb.rows.set('conta-d', {
            data: {
                ...phone,
                records: { ...phone.records, cups: 9 },
                ultimate: { ...phone.ultimate, played: 7, wins: 7 },
            },
            updated_at: phoneAt,
            version: SAVE_VERSION,
        });
        // a aba do PC (que não viu nada disso) mexe no save: antes subia por cima e o celular perdia tudo
        const u = useGame.getState().ultimate;
        useGame.setState({ ultimate: { ...u, fichas: u.fichas + 5 } });
        await until(() => saves().length > before && sb.rows.get('conta-d')?.updated_at !== phoneAt);
        const row = sb.rows.get('conta-d')!.data as ReturnType<typeof savePart>;
        expect(row.records.cups).toBe(9);
        expect(row.ultimate.played).toBe(7);
        expect(useGame.getState().records.cups).toBe(9);
        expect(Date.parse(sb.rows.get('conta-d')!.updated_at)).toBeGreaterThan(Date.parse(phoneAt));
    });
    it('hora do servidor sai do token da sessão (relógio do Time Ultimate, U-09)', () => {
        const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
        expect(tokenIssuedAt(`${b64({ alg: 'HS256' })}.${b64({ iat: 1_765_000_000, sub: 'x' })}.sig`)).toBe(
            1_765_000_000_000,
        );
        expect(tokenIssuedAt(undefined)).toBeNull();
        expect(tokenIssuedAt('lixo')).toBeNull();
        expect(tokenIssuedAt(`a.${b64({ iat: 'x' })}.c`)).toBeNull();
    });
});
