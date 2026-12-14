import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ENGINE_VERSION } from '../engine/config';
import { evoPaths } from '../store/ultimate/evolutions';
import { MATCH_FICHAS_DAY_MAX } from '../store/ultimate/rules';
import {
    buyPack,
    dropEvo,
    finishMatch,
    homeTeam,
    newUltimate,
    openMany,
    startEvo,
    type UltimateSave,
    ultimateRival,
} from '../store/ultimate/ultimate';
import {
    COACH_EVENTS,
    contextProps,
    EVENT_NAMES,
    entryOf,
    errorGate,
    errorProps,
    firstLeave,
    inAppOf,
    isBot,
    navProps,
    pickedReward,
    rewardEvent,
    screenProps,
    sendable,
    UT_EVENTS,
    utEvents,
} from './track';

/** O teto do props na última migração do game_events_props_check (acima dele o banco recusa o lote inteiro). */
const PROPS_MAX = (() => {
    const dir = 'supabase/migrations';
    const last = readdirSync(dir)
        .filter((f) => readFileSync(`${dir}/${f}`, 'utf8').includes('add constraint game_events_props_check'))
        .sort()
        .at(-1)!;
    return Number(readFileSync(`${dir}/${last}`, 'utf8').match(/pg_column_size\(props\) <= (\d+)/)![1]);
})();
/**
 * Quanto o props ocupa no banco (jsonb), por cima: o jsonb gasta ~1,5x o texto do JSON (o match_end de 371 caracteres
 * deu 540 bytes no Postgres), então a régua é o dobro do texto.
 */
const jsonbSize = (props: object) => 2 * JSON.stringify(props).length;

describe('teto do props', () => {
    it('o match_end mais cheio cabe (na 0.11.1 o fps_min_jogo passou dos 512 e o banco recusou todos de 08 a 14/12)', () => {
        // o match_end real mais pesado da 0.11.0 (produção) + o fps_min_jogo, com os textos no tamanho máximo
        const end = {
            ga: 14,
            gf: 14,
            dpr: 2.625,
            fps: 60,
            won: true,
            mode: 'longa',
            delta: -23.5,
            o_sub: 99,
            speed: 'step',
            stage: 7,
            long_n: 999,
            orders: 999,
            perf_s: 9999,
            tactic: 'counter',
            fps_min: 60,
            fps_p10: 60,
            long_ms: 99999,
            long_max: 9999,
            long_top: 'ultimate-match',
            o_corner: 99,
            o_lineup: 99,
            o_tactic: 99,
            shootout: true,
            formation: '1-2-1',
            res_level: 3,
            fps_min_jogo: 60,
        };
        expect(jsonbSize(end)).toBeLessThanOrEqual(PROPS_MAX);
    });
});

describe('nomes dos eventos', () => {
    it('a lista do cliente é a da última migração do game_events_name_check (fora dela, o lote inteiro dá 400)', () => {
        const dir = 'supabase/migrations';
        const last = readdirSync(dir)
            .filter((f) => readFileSync(`${dir}/${f}`, 'utf8').includes('add constraint game_events_name_check'))
            .sort()
            .at(-1)!;
        const sql = readFileSync(`${dir}/${last}`, 'utf8');
        const list = sql.slice(sql.indexOf('name in ('));
        const names = [...list.slice(0, list.indexOf(')')).matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);
        expect([...EVENT_NAMES].sort()).toEqual(names.sort());
    });

    it('nome desconhecido não entra; coach_* só com a migração no ar', () => {
        expect(sendable('screen')).toBe(true);
        expect(sendable('nao_existe')).toBe(false);
        expect(sendable('coach_shown')).toBe(COACH_EVENTS);
        // ut_* só depois da migração 20261204120000_eventos_ut.sql no ar
        expect(sendable('ut_pack')).toBe(UT_EVENTS);
    });
});

describe('utEvents (Time Ultimate, revisão A1)', () => {
    const MON = Date.UTC(2026, 10, 2, 15);
    const names = (a: UltimateSave, b: UltimateSave) => utEvents(b, a).map(([n, p]) => [n, p] as const);
    it('pacote aberto, compra de pacote, partida no teto e Evolução viram um evento cada', () => {
        let u = newUltimate('ev', MON);
        const opened = openMany(u, MON, 'mini', 2).u;
        expect(names(u, opened)).toEqual([['ut_pack', { kind: 'mini', n: 2, repeats: 0 }]]);
        u = { ...opened, fichas: 1000 };
        const bought = buyPack(u)!;
        expect(names(u, bought)).toEqual([['ut_buy', { what: 'pack', price: 150, metal: null, species: null }]]);
        const live: UltimateSave = {
            ...u,
            // o teto do dia já batido: a vitória paga 0
            matchFichas: { day: '2026-11-02', n: MATCH_FICHAS_DAY_MAX },
            live: {
                n: 0,
                level: 'normal',
                home: homeTeam(u, 'Eu', 0),
                rival: ultimateRival(u.salt, 0, 'normal', 60),
                orders: [],
                tick: 0,
                engine: ENGINE_VERSION,
            },
        };
        const [end] = names(live, finishMatch(live, { score: [2, 0], shootout: null }, MON));
        expect(end).toEqual([
            'ut_match_end',
            expect.objectContaining({ draft: false, level: 'normal', outcome: 'win', fichas: 0, capped: true }),
        ]);
        const card = u.cards[0];
        const evo = startEvo(u, card.uid, evoPaths(card)[0])!;
        expect(names(u, evo)).toEqual([['ut_evo', { action: 'start', kind: 'evolve', species: card.speciesId }]]);
        expect(names(evo, dropEvo(evo, card.uid))[0][1]).toMatchObject({ action: 'drop' });
        expect(names(u, u)).toEqual([]);
    });
});

const mon = (uid: string, moves: string[], item: string | null = null) => ({ uid, speciesId: uid, moves, item });

describe('pickedReward', () => {
    const rewards = [
        { kind: 'pokemon', inst: mon('pidgey', ['tackle']), from: null },
        { kind: 'tm', move: 'bubblebeam', leader: null },
        { kind: 'item', item: 'leftovers' },
    ];
    // biome-ignore lint/suspicious/noExplicitAny: só os campos que a função lê
    const run = (picks: unknown[]) => ({ picks, rewards }) as any;
    const before = run([mon('a', ['tackle', 'growl']), mon('b', ['ember'])]);

    it('acha Pokémon, MT e item; pular dá null', () => {
        expect(pickedReward(before, run([...before.picks, mon('pidgey', ['tackle'])]))?.kind).toBe('pokemon');
        expect(pickedReward(before, run([mon('a', ['bubblebeam', 'growl']), before.picks[1]]))?.kind).toBe('tm');
        expect(pickedReward(before, run([before.picks[0], mon('b', ['ember'], 'leftovers')]))?.kind).toBe('item');
        expect(pickedReward(before, before)).toBeNull();
    });
});

describe('rewardEvent', () => {
    const base = {
        seed: 's',
        status: 'reward',
        stage: 1,
        rerolls: 1,
        rerollsUsed: 0,
        picks: [mon('a', ['tackle'])],
        rewards: [{ kind: 'item', item: 'leftovers' }],
    };
    // biome-ignore lint/suspicious/noExplicitAny: só os campos que a função lê
    const run = (patch: object) => ({ ...base, ...patch }) as any;

    it('Rota: grava a recompensa mesmo quando a tela seguinte é o mapa ou o prêmio da casa (antes ficava cega)', () => {
        const rival = run({ mode: 'longa', rivalPick: true });
        // dispensou o rival: o prêmio da casa abre na mesma tela de recompensa
        const prize = run({ mode: 'longa', rewards: [{ kind: 'item', item: 'scopelens' }], money: 2 });
        expect(rewardEvent(rival, prize)).toMatchObject({ skipped: true, screen: 'rival', tag: 'dispensar' });
        const held = run({ mode: 'longa', status: 'map', picks: [mon('a', ['tackle'], 'scopelens')] });
        expect(rewardEvent(prize, held)).toMatchObject({ skipped: false, kind: 'item', what: 'scopelens', tag: null });
        // sortear de novo não é resolver a tela
        expect(rewardEvent(prize, { ...prize, rerollsUsed: 1, rewards: [] })).toBeNull();
        // Relâmpago: igual a antes (sem tela nem etiqueta)
        const quick = rewardEvent(run({}), run({ status: 'lineup' }));
        expect(quick).toMatchObject({ skipped: true, stage: 1 });
        expect(quick).not.toHaveProperty('screen');
    });
});

describe('isBot', () => {
    const ua = {
        chrome: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Safari/537.36',
        cubot: 'Mozilla/5.0 (Linux; Android 10; CUBOT KingKong 5 Pro) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36',
        googlebot:
            'Mozilla/5.0 (Linux; Android 6.0.1; Nexus 5X Build/MMB29P) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0 Mobile Safari/537.36 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
        headless:
            'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) HeadlessChrome/155.0 Safari/537.36',
    };

    it('navegador automatizado (Playwright, Puppeteer: os testes no ar contavam como desktop novo) e rastreador não contam', () => {
        expect(isBot({ webdriver: true, userAgent: ua.chrome })).toBe(true);
        expect(isBot({ webdriver: false, userAgent: ua.googlebot })).toBe(true);
        expect(isBot({ webdriver: false, userAgent: ua.headless })).toBe(true);
    });

    it('gente conta, inclusive celular com "bot" no nome', () => {
        expect(isBot({ webdriver: false, userAgent: ua.chrome })).toBe(false);
        expect(isBot({ webdriver: false, userAgent: ua.cubot })).toBe(false);
    });

    it('Chrome e Safari de celular de verdade (e os navegadores dentro do TikTok, Instagram e app do Google) contam', () => {
        const real = [
            // Chrome Android (UA reduzido, o de hoje) e com modelo (Samsung, Motorola)
            'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36',
            'Mozilla/5.0 (Linux; Android 14; SM-A155M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/139.0.7258.143 Mobile Safari/537.36',
            'Mozilla/5.0 (Linux; Android 13; moto g54 5G Build/T1TDS33.16-34-1) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36',
            // Samsung Internet e Firefox Android
            'Mozilla/5.0 (Linux; Android 14; SAMSUNG SM-S921B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/27.0 Chrome/125.0.0.0 Mobile Safari/537.36',
            'Mozilla/5.0 (Android 14; Mobile; rv:142.0) Gecko/142.0 Firefox/142.0',
            // Safari e Chrome no iPhone, iPad
            'Mozilla/5.0 (iPhone; CPU iPhone OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1',
            'Mozilla/5.0 (iPhone; CPU iPhone OS 17_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/140.0.7339.122 Mobile/15E148 Safari/604.1',
            'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15',
            // dentro do TikTok (Android e iPhone), do Instagram e do app do Google
            'Mozilla/5.0 (Linux; Android 12; SM-A125M Build/SP1A.210812.016; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.6099.193 Mobile Safari/537.36 trill_330604 JsSdk/1.0 NetType/WIFI Channel/googleplay AppName/trill app_version/33.6.4 ByteLocale/pt-BR Region/BR BytedanceWebview/d8a21c6',
            'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_35.1.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/pt Region/BR WKWebView/1 BytedanceWebview/d8a21c6',
            'Mozilla/5.0 (Linux; Android 14; 23129RAA4G Build/UKQ1.231003.002; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/130.0.6723.107 Mobile Safari/537.36 Instagram 356.0.0.41.101 Android (34/14; 440dpi; 1080x2400; Xiaomi; 23129RAA4G; topaz; qcom; pt_BR; 664108843)',
            'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) GSA/350.0.698229112 Mobile/15E148 Safari/604.1',
            // app de busca da Yandex (gente) x robô da Yandex
            'Mozilla/5.0 (Linux; Android 13; SM-A536E) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 YaBrowser/24.4.3.97.00 SA/3 Mobile Safari/537.36 YandexSearch/24.41',
        ];
        for (const userAgent of real) expect(isBot({ webdriver: false, userAgent }), userAgent).toBe(false);
        expect(isBot({ userAgent: 'Mozilla/5.0 (compatible; YandexBot/3.0; +http://yandex.com/bots)' })).toBe(true);
    });
});

describe('firstLeave (onde larga quem sai antes da 1ª partida)', () => {
    const base = {
        screen: 'draft',
        records: { cups: 0, titles: 0, perfect: 0 },
        settings: { speed: 1 },
        career: { matches: 0 },
    };
    // biome-ignore lint/suspicious/noExplicitAny: só os campos que a função lê
    const g = (over: object) => ({ ...base, run: null, ...over }) as any;

    it('diz a tela, o passo da copa e as cartas; o evento entra no banco', () => {
        const run = { status: 'drafting', picks: [{}, {}], results: [], stage: 0, live: null };
        expect(firstLeave(g({ run }), 42.4)).toEqual({
            screen: 'draft',
            status: 'drafting',
            picks: 2,
            tick: null,
            speed: '1',
            secs: 42,
        });
        expect(firstLeave(g({ screen: 'home' }), 3)).toMatchObject({ screen: 'home', status: null, picks: 0 });
        expect(sendable('first_leave')).toBe(true);
    });

    it('depois da 1ª partida (ou de uma copa inteira) não manda nada', () => {
        expect(firstLeave(g({ run: { status: 'lineup', picks: [], results: [{}], stage: 1 } }), 9)).toBeNull();
        expect(firstLeave(g({ records: { cups: 1, titles: 0, perfect: 0 } }), 9)).toBeNull();
        // jogou e abandonou a copa: cups 0 e sem copa aberta, mas já jogou
        expect(firstLeave(g({ screen: 'home', career: { matches: 2 } }), 9)).toBeNull();
    });
});

describe('errorGate', () => {
    it('um laço que repete o erro manda no máximo 3 da mesma mensagem e 30 no total por sessão', () => {
        const gate = errorGate();
        const loop = Array.from({ length: 1000 }, () => gate("Cannot read properties of undefined (reading 'zoom')"));
        expect(loop.filter(Boolean).length).toBe(3);
        // mensagem nova ainda passa, até o teto da sessão
        expect(gate('QuotaExceededError')).toBe(true);
        const varied = Array.from({ length: 100 }, (_, i) => gate(`erro ${i}`));
        expect(varied.filter(Boolean).length).toBe(26);
    });
});

describe('screenProps (a casa escolhida no mapa da Rota)', () => {
    const map = {
        rows: 2,
        nodes: [
            { id: 'a', row: 0, col: 0, kind: 'jogo', next: ['b'] },
            { id: 'b', row: 1, col: 0, kind: 'evento', casa: 'cassino', next: [] },
        ],
    };
    const g = (screen: string, at: string | null, status = screen, event?: object) =>
        // biome-ignore lint/suspicious/noExplicitAny: só os campos que a função lê
        ({ screen, run: { mode: 'longa', map, at, status, event } }) as any;

    it('saindo do mapa leva a casa e a linha; o resto, só a tela', () => {
        // o `run.at` muda antes da tela (a troca de tela espera a transição): o anterior já tem a casa nova
        expect(screenProps(g('event', 'b'), g('map', 'b', 'event'))).toEqual({
            screen: 'event',
            casa: 'cassino',
            linha: 1,
        });
        expect(screenProps(g('lineup', 'a'), g('map', 'a', 'lineup'))).toEqual({
            screen: 'lineup',
            casa: 'jogo',
            linha: 0,
        });
        expect(screenProps(g('map', 'a'), g('reward', 'a'))).toEqual({ screen: 'map' });
        // a Mochila (pedra tirada da bolsa) e sair pra Home não são escolher casa
        expect(screenProps(g('event', 'a', 'event', { bag: true }), g('map', 'a'))).toEqual({ screen: 'event' });
        expect(screenProps(g('home', 'a', 'map'), g('map', 'a'))).toEqual({ screen: 'home' });
    });
});

describe('nav', () => {
    it('está na lista de nomes (e, pelo teste acima, na migração) e leva só ids curtos', () => {
        expect(EVENT_NAMES).toContain('nav');
        expect(navProps('tab', 'rota', 'estadio', { lit: 3 })).toEqual({
            kind: 'tab',
            to: 'rota',
            from: 'estadio',
            lit: 3,
        });
    });

    it('não sai quando não saiu do lugar (toque na aba em que já está)', () => {
        expect(navProps('tab', 'rota', 'rota')).toBeNull();
    });
});

describe('erro com tipo, tela e começo da stack', () => {
    it('leva kind, type, tela e os 2 primeiros quadros como arquivo:linha:coluna, sem endereço', () => {
        const e = new TypeError("Cannot read properties of undefined (reading 'zoom')");
        e.stack = [
            "TypeError: Cannot read properties of undefined (reading 'zoom')",
            '    at Xe (https://soccermon.com/bundle/index-B1x2.js:12:3456)',
            '    at https://soccermon.com/bundle/Match-Zz9.js?v=1:3:77',
            '    at f (https://soccermon.com/bundle/index-B1x2.js:1:2)',
        ].join('\n');
        expect(errorProps('react', e, 'match')).toEqual({
            kind: 'react',
            type: 'TypeError',
            screen: 'match',
            msg: "TypeError: Cannot read properties of undefined (reading 'zoom')",
            at: 'index-B1x2.js:12:3456 Match-Zz9.js:3:77',
        });
        // Firefox/Safari (função@url:linha:coluna) e a mensagem separada do window.onerror
        const ff = { name: 'Error', stack: 'g@https://soccermon.com/bundle/index-a.js:5:6\n' };
        expect(errorProps('window', ff, 'home', 'Uncaught Error: x at https://x.com/?t=1')).toMatchObject({
            type: 'Error',
            msg: 'Uncaught Error: x at <url>',
            at: 'index-a.js:5:6',
        });
        // promessa rejeitada com texto solto: sem tipo nem stack
        expect(errorProps('promise', 'falhou: a@b.com', 'draft')).toMatchObject({
            type: null,
            at: null,
            msg: 'falhou: <email>',
        });
    });

    it('o pior caso cabe no teto do props', () => {
        const e = new Error('x'.repeat(400));
        e.stack = `Error\n    at a (https://s.com/${'a'.repeat(80)}.js:99999:99999)\n    at b (https://s.com/${'b'.repeat(80)}.js:99999:99999)`;
        expect(jsonbSize(errorProps('promise', e, 'y'.repeat(80)))).toBeLessThanOrEqual(PROPS_MAX);
    });
});

describe('contexto do session_start', () => {
    const ua = {
        tiktok: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_35.1.0 JsSdk/2.0 BytedanceWebview/d8a21c6',
        instagram:
            'Mozilla/5.0 (Linux; Android 14; wv) AppleWebKit/537.36 Chrome/130.0 Mobile Safari/537.36 Instagram 356.0.0.41.101 Android',
        facebook: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Mobile/15E148 [FBAN/FBIOS;FBAV/480.0.0.0]',
        chrome: 'Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/141.0.0.0 Mobile Safari/537.36',
    };

    it('navegador dentro do TikTok, Instagram e Facebook; fora deles, null', () => {
        expect(inAppOf(ua.tiktok)).toBe('tiktok');
        expect(inAppOf(ua.instagram)).toBe('instagram');
        expect(inAppOf(ua.facebook)).toBe('facebook');
        expect(inAppOf(ua.chrome)).toBeNull();
    });

    it('porta de entrada: Duelo, desafio, Copa do Dia ou Home', () => {
        expect(entryOf('?duelo=K7M2QX')).toBe('duelo');
        expect(entryOf('?utm_source=share&seed=abc')).toBe('seed');
        expect(entryOf('?utm_source=daily')).toBe('daily');
        expect(entryOf('?utm_source=tiktok')).toBe('home');
        expect(entryOf('')).toBe('home');
    });

    it('tela arredondada de 10 em 10 e, com o id do aparelho, o session_start inteiro cabe no teto do props', () => {
        const ctx = contextProps({
            ua: ua.tiktok,
            language: 'pt-BR-x-muito-longo',
            tz: 'America/Argentina/ComodRivadavia-e-mais-um-pouco',
            screen: { width: 393, height: 852 },
            pwa: false,
            search: '?duelo=K7M2QX',
        });
        expect(ctx).toMatchObject({ lang: 'pt-BR-x-', scr: '390x850', inapp: 'tiktok', entry: 'duelo' });
        const start = {
            returning: false,
            ref: 'x'.repeat(40),
            device: 'mobile-land',
            lab: 'y'.repeat(40),
            cups: 9999,
            dex_seen: 151,
            did: '123e4567-e89b-12d3-a456-426614174000',
            first_day: '2026-11-23',
            day_n: 9999,
            days: 9999,
            new_day: true,
            legacy: false,
            ...ctx,
            ui_lang: 'pt',
            load_ms: 123456,
        };
        expect(jsonbSize(start)).toBeLessThanOrEqual(PROPS_MAX);
    });
});
