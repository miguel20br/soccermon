import { cloudApi, isApplyingCloud, takeLoginPending, useCloud } from '../cloud/cloud';
import { takeMatchQuality } from '../game/quality';
import { type GameState, liveOf, useGame } from '../store/game-store';
import { currentNode, isLong } from '../store/long-cup';
import { skipTagOf } from '../store/long-events';
import { seenCount } from '../store/profile';
import { casaOf, houseOf } from '../store/rota-map';
import { FICHAS_PACK_PRICE } from '../store/ultimate/rules';
import { fichasFor, type UltimateSave } from '../store/ultimate/ultimate';
import { standalone } from '../ui/install';
import { lineupAverage } from '../ui/rating';
import { deviceVisit, forgetDevice, localDay, localStore } from './device-id';
import { measureFps, startPerf, takePerf } from './frames';

/**
 * Estatísticas anônimas do jogo, gravadas na tabela `game_events` do Supabase (só inserir; ninguém lê
 * pela API). Sem conta, sem e-mail, sem cookie: cada evento leva um id de sessão aleatório que vive
 * enquanto a aba está aberta, e o `session_start` leva o id sorteado do aparelho (`device-id.ts`, fora do save).
 * Desliga em Configurações (`settings.stats`). No `npm run dev` nada sai: os eventos ficam em
 * `window.__soccermonStats` pra conferir no console.
 * Os eventos saem da observação do save (useGame.subscribe), sem espalhar chamadas pelas telas.
 */

type Props = Record<string, string | number | boolean | null>;
interface Row {
    session: string;
    name: string;
    props: Props;
    app_version: string;
    device: string;
}

/**
 * Robô não é jogador: navegador automatizado (Playwright, Puppeteer, Selenium: `navigator.webdriver`, inclusive os
 * nossos testes no ar, que abrem em 1280x720 e contavam como "desktop novo") e os rastreadores que rodam JavaScript.
 * Pela lista de nomes, não por "bot" solto: celular CUBOT tem "bot" no user agent, e o app de busca da Yandex
 * (gente) tem "YandexSearch"; os robôs dela trazem "yandex.com/bots".
 */
export const isBot = (nav: { webdriver?: boolean; userAgent?: string }) =>
    nav.webdriver === true ||
    /googlebot|google-inspectiontool|bingbot|yandex\.com\/bots|baiduspider|duckduckbot|applebot|ahrefs|semrush|petalbot|bytespider|gptbot|claudebot|headlesschrome|lighthouse|crawler|spider/i.test(
        nav.userAgent ?? '',
    );

/** Só no site oficial: prévias da Vercel, staging e o endereço antigo não sujam as estatísticas. Robô também não. */
const ENABLED = import.meta.env.PROD && !!cloudApi && window.location.hostname === 'soccermon.com' && !isBot(navigator);
/** Dev: os eventos vão pra `window.__soccermonStats` (conferir sem mandar nada). */
const DEBUG = import.meta.env.DEV && typeof window !== 'undefined';
const FLUSH_MS = 8000;

/**
 * Nomes que o banco aceita (`game_events_name_check`, última migração em `supabase/migrations/`). Um nome fora da
 * lista faz o POST do lote inteiro dar 400 e o lote some; por isso `track` só aceita estes e confere de novo na hora.
 */
export const EVENT_NAMES = [
    'session_start',
    'screen',
    'onboarding_done',
    'run_start',
    'formation',
    'pick',
    'match_end',
    'run_end',
    'reward',
    'run_abandon',
    'club_color',
    'setting',
    'login',
    'error',
    'share',
    'shop_buy',
    'shop_leave',
    'coach_shown',
    'coach_next',
    'coach_skip',
    'match_skip',
    'duel_join',
    'duel_match_end',
    'first_leave',
    'nav',
    'ut_match_end',
    'ut_pack',
    'ut_buy',
    'ut_evo',
] as const;
export type EventName = (typeof EVENT_NAMES)[number];

/**
 * Balões do tutorial (`coach_*`): ligados desde que a migração `20261022180000_eventos_tutorial.sql` entrou em produção
 * (22/10/2026). Nome novo de evento: migração antes, senão o servidor recusa.
 */
export const COACH_EVENTS = true;

/**
 * Time Ultimate (`ut_*`, revisão do UT A1): ligados na 0.10.1. A migração `20261204120000_eventos_ut.sql` (ok do Miguel
 * em 05/12) é aplicada pelo lançamento antes do push na main: sem ela, um nome fora da lista derruba o lote inteiro.
 */
export const UT_EVENTS = true;

/** Vai pro banco: está na lista e, se é do tutorial ou do Time Ultimate, a migração já entrou. */
export const sendable = (name: string) =>
    (EVENT_NAMES as readonly string[]).includes(name) &&
    (COACH_EVENTS || !name.startsWith('coach_')) &&
    (UT_EVENTS || !name.startsWith('ut_'));
const MAX_QUEUE = 50;

const session = (() => {
    const make = () => Math.random().toString(36).slice(2) + Date.now().toString(36);
    try {
        const k = 'soccermon-session';
        const id = sessionStorage.getItem(k) ?? make();
        sessionStorage.setItem(k, id);
        return id;
    } catch {
        return make();
    }
})();

const device = () => {
    const w = window.innerWidth;
    const h = window.innerHeight;
    if (Math.min(w, h) < 500) return w > h ? 'mobile-land' : 'mobile';
    return w < 1024 ? 'tablet' : 'desktop';
};

let queue: Row[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

function flush(keepalive = false) {
    if (timer) clearTimeout(timer);
    timer = null;
    // desligou as estatísticas depois de os eventos entrarem na fila: não manda nada
    if (!useGame.getState().settings.stats) queue = [];
    if (!queue.length || !cloudApi) return;
    const rows = queue;
    queue = [];
    // keepalive deixa o envio terminar mesmo com a aba fechando
    fetch(`${cloudApi.url}/rest/v1/game_events`, {
        method: 'POST',
        keepalive,
        headers: {
            apikey: cloudApi.key,
            Authorization: `Bearer ${cloudApi.key}`,
            'Content-Type': 'application/json',
            Prefer: 'return=minimal',
        },
        body: JSON.stringify(rows),
    }).catch(() => {
        // estatística não pode atrapalhar o jogo: perdeu, perdeu
    });
}

type Run = NonNullable<GameState['run']>;

/** Qual das recompensas oferecidas entrou no time (o store não guarda o índice escolhido). */
export function pickedReward(old: Run, run: Run): Run['rewards'][number] | null {
    const before = new Map(old.picks.map((p) => [p.uid, p]));
    return (
        old.rewards.find((r) =>
            run.picks.some((p) => {
                const was = before.get(p.uid);
                if (r.kind === 'pokemon') return p.uid === r.inst.uid && !was;
                if (r.kind === 'tm') return !!was && p.moves.includes(r.move) && !was.moves.includes(r.move);
                if (r.kind === 'sponsor') return false;
                return !!was && p.item === r.item && was.item !== r.item;
            }),
        ) ??
        // Patrocínio da recompensa (arcade): entra nas vagas, não no time
        old.rewards.find(
            (r) => r.kind === 'sponsor' && !old.sponsors?.includes(r.id) && run.sponsors?.includes(r.id),
        ) ??
        null
    );
}

/** Tela de recompensa da Rota: o 1 de 3 do rival, o prêmio da casa, o Baú, o Treino, o Ginásio, o desafio ou o grupo. */
const rewardScreen = (run: Run) => {
    const kind = currentNode(run)?.kind;
    if (run.rivalPick) return 'rival';
    if (run.group) return 'grupo';
    if (run.fight) return 'desafio';
    // o prêmio do Treinador Ás (mapa largo): a carta rara
    if (casaOf(currentNode(run)) === 'as') return 'as';
    return kind === 'bau' || kind === 'treino' || kind === 'ginasio' ? kind : 'premio';
};

/**
 * A recompensa resolvida (pegou ou pulou), ou null. Na Rota a tela seguinte é o mapa, um evento, o grupo ou outra
 * recompensa (o prêmio da casa depois do rival); antes só contava a escalação e o Mercado, e nenhuma recompensa da
 * Rota chegava no `npm run stats`. Sortear de novo não conta (a tela continua a mesma).
 */
export function rewardEvent(old: Run, run: Run): Props | null {
    if (old.status !== 'reward') return null;
    if (run.status === 'reward' && (run.rewards === old.rewards || run.rerollsUsed !== old.rerollsUsed)) return null;
    const got = pickedReward(old, run);
    return {
        stage: old.stage,
        rerolls_left: run.rerolls,
        skipped: !got,
        kind: got?.kind ?? null,
        what: got
            ? got.kind === 'pokemon'
                ? got.inst.speciesId
                : got.kind === 'tm'
                  ? got.move
                  : got.kind === 'sponsor'
                    ? got.id
                    : got.item
            : null,
        // Rota: qual tela e, pulando, o que a etiqueta do Pular deu
        ...(isLong(old) && { screen: rewardScreen(old), tag: got ? null : skipTagOf(old) }),
    };
}

/**
 * O evento `screen`: a tela nova e, saindo do mapa da Rota, a casa escolhida (`casa`: jogo, as, safari…) e a `linha`
 * dela (0 = Rota 1). Sem migração: o banco aceita qualquer campo em `props` (rota-indigo-2.md, item 5).
 */
export function screenProps(s: Pick<GameState, 'screen' | 'run'>, prev: Pick<GameState, 'screen' | 'run'>): Props {
    // a tela troca depois do `run.at` (a troca de tela espera a transição): quem diz que entrou na casa é o status, que
    // deixou de ser o mapa; a Mochila (pedra tirada da bolsa) abre o evento sem andar
    const entered = prev.screen === 'map' && s.run && s.run.status !== 'map' && !s.run.event?.bag;
    const node = entered ? currentNode(s.run!) : undefined;
    return { screen: s.screen, ...(node && { casa: houseOf(node), linha: node.row }) };
}

export function track(name: EventName, props: Props = {}) {
    // antes de o save carregar, `stats` ainda é o padrão (pode ser de quem desligou)
    if (!(ENABLED || DEBUG) || !sendable(name) || !useGame.persist.hasHydrated() || !useGame.getState().settings.stats)
        return;
    const row = { session, name, props, app_version: __APP_VERSION__, device: device() };
    if (!ENABLED) {
        const w = window as unknown as { __soccermonStats?: Row[] };
        w.__soccermonStats ??= [];
        w.__soccermonStats.push(row);
        return;
    }
    queue.push(row);
    if (queue.length >= MAX_QUEUE) flush();
    else timer ??= setTimeout(() => flush(), FLUSH_MS);
}

/**
 * O evento `nav`: a pessoa foi pra outro lugar do menu. `kind` = o tipo ('tab' aba do ambiente, 'door' porta, 'sub' aba
 * dentro da porta, 'metas', 'news', 'mode' fatia do menu de modos, 'help'), `to` e `from` = ids curtos, e `extra` (ex.:
 * `lit`, quantas abas acesas). Só ação da pessoa chama (toque, tecla, arrasto), nunca a troca automática da Home. Fica
 * nos pontos únicos de cada caminho (`setTab`, `openDoor`, `openPage`...), não nas telas. Sem dado pessoal.
 */
export const navProps = (kind: string, to: string, from: string, extra: Props = {}): Props | null =>
    to === from ? null : { kind, to, from, ...extra };
export function trackNav(kind: string, to: string, from: string, extra: Props = {}) {
    const p = navProps(kind, to, from, extra);
    if (p) track('nav', p);
}

/** Domínio de quem mandou a pessoa (linkedin.com, github.com…), ou o utm_source do link. */
function referrer(): string | null {
    try {
        const utm = new URLSearchParams(window.location.search).get('utm_source');
        if (utm) return utm.slice(0, 40);
        if (!document.referrer) return null;
        const host = new URL(document.referrer).hostname.replace(/^www\./, '');
        return host === window.location.hostname ? null : host.slice(0, 40);
    } catch {
        return null;
    }
}

let dailyFrom: string | null = null;
/**
 * Os eventos do Time Ultimate (revisão do UT, A1) pela diferença do save, como os da copa: `ut_match_end` (Batalha ou
 * jogo do Draft: nível pago, resultado, Fichas, se o teto do dia cortou), `ut_pack` (tipo, quantos, repetidas), `ut_buy`
 * (carta, Pick ou pacote, e o preço) e `ut_evo` (começou, deu um passo, desistiu). Sem dado pessoal. A virada da
 * temporada zera o save: não conta nada.
 */
export function utEvents(u: UltimateSave, prev: UltimateSave): [EventName, Props][] {
    const out: [EventName, Props][] = [];
    if (u.season !== prev.season || u === prev) return out;
    if (prev.live && !prev.live.draft && u.played > prev.played && u.last) {
        const l = u.last;
        out.push([
            'ut_match_end',
            {
                draft: false,
                level: l.level,
                outcome: l.outcome,
                gf: l.score[0],
                ga: l.score[1],
                fichas: l.fichas,
                capped: l.fichas < fichasFor(l.level, l.outcome, !!l.gym),
                gym: l.gym ?? null,
                played: u.played,
            },
        ]);
    }
    const games = u.draft.run?.games ?? [];
    if (prev.live?.draft && games.length > (prev.draft.run?.games.length ?? 0)) {
        const g = games.at(-1)!;
        out.push([
            'ut_match_end',
            { draft: true, outcome: g.won ? 'win' : 'loss', gf: g.score[0], ga: g.score[1], game: games.length },
        ]);
    }
    if (u.opened > prev.opened) {
        const repeats = (x: UltimateSave) => x.pending.filter((p) => p.kind === 'card').length;
        out.push([
            'ut_pack',
            {
                kind:
                    u.bigPacks < prev.bigPacks
                        ? 'big'
                        : u.evBig < prev.evBig
                          ? 'evbig'
                          : u.evMini < prev.evMini
                            ? 'evmini'
                            : 'mini',
                n: u.opened - prev.opened,
                repeats: Math.max(0, repeats(u) - repeats(prev)),
            },
        ]);
    }
    const price = prev.fichas - u.fichas;
    if (u.bought > prev.bought) {
        const pick = u.picks.length > prev.picks.length ? u.picks.at(-1)! : null;
        const card = u.cards.find((c) => c.uid.startsWith(`utb${prev.bought}-`));
        out.push([
            'ut_buy',
            { what: pick ? 'pick' : 'card', price, metal: pick?.min ?? null, species: card?.speciesId ?? null },
        ]);
    } else if (u.extraPacks > prev.extraPacks && u.opened === prev.opened && price === FICHAS_PACK_PRICE)
        out.push(['ut_buy', { what: 'pack', price, metal: null, species: null }]);
    const species = (uid: string) => u.cards.find((c) => c.uid === uid)?.speciesId ?? null;
    for (const e of u.evos) {
        const was = prev.evos.find((x) => x.uid === e.uid);
        if (!was)
            out.push([
                'ut_evo',
                { action: 'start', kind: e.path.length ? 'evolve' : 'train', species: species(e.uid) },
            ]);
        else if (e.step > was.step) out.push(['ut_evo', { action: 'step', end: false, species: species(e.uid) }]);
    }
    for (const e of prev.evos)
        if (!u.evos.some((x) => x.uid === e.uid))
            out.push(
                u.evoDone.includes(e.uid) && !prev.evoDone.includes(e.uid)
                    ? ['ut_evo', { action: 'step', end: true, species: species(e.uid) }]
                    : ['ut_evo', { action: 'drop', species: species(e.uid) }],
            );
    return out;
}

/** De onde a Copa do Dia foi começada ('jogar' = botão JOGAR do Estádio, 'tela' = tela da Copa do Dia): vai no `run_start`. */
export const noteDailyOrigin = (from: string) => {
    dailyFrom = from;
};

function onChange(s: GameState, prev: GameState) {
    // mudanças vindas da nuvem (login em outro aparelho) não são ações do jogador
    if (isApplyingCloud()) return;
    if (s.screen !== prev.screen) {
        // a régua de desempenho da tela que saiu (frames.ts): quadros longos e, na Home e no draft, o fps
        track('screen', { ...screenProps(s, prev), from: prev.screen, ...takePerf() });
        measureFps(FPS_SCREENS.includes(s.screen));
    }
    if (s.onboarded && !prev.onboarded) track('onboarding_done');

    const run = s.run;
    const old = prev.run;
    // retomar uma copa guardada não é começar copa nova
    if (run && run.seed !== old?.seed && !(prev.parkedRuns ?? []).some((p) => p.seed === run.seed))
        track('run_start', {
            challenge: new URLSearchParams(location.search).has('seed'),
            daily: !!run.daily,
            from: run.daily ? dailyFrom : null,
            // Rota Índigo ('longa'): 8 partidas, então `stage` não é a fase da Relâmpago
            mode: run.mode ?? null,
            // revanche: o botão "Jogar de novo com este time" (mede o uso)
            rematch: !!run.rematch,
        });
    if (run && old && run.seed === old.seed) {
        if (old.status === 'formation' && run.status === 'captain') track('formation', { formation: run.formation });
        if (run.picks.length > old.picks.length) {
            const p = run.picks.at(-1)!;
            track('pick', {
                species: p.speciesId,
                round: old.draftRound,
                captain: run.captainUid === p.uid && old.status === 'captain',
                special: p.special?.kind ?? null,
                rerolls_left: run.rerolls,
                // "Monta pra mim": a escolha saiu do atalho (teste do funil na 0.8.7)
                auto: run.autoFrom !== undefined,
            });
        }
        if (run.results.length > old.results.length) {
            const r = run.results.at(-1)!;
            const rival = old.opponents[r.stage];
            track('match_end', {
                stage: r.stage,
                // diferença de nota (seu time - rival): é o que mede a zebra de verdade
                delta:
                    old.lockedTeam && rival
                        ? lineupAverage(old.lockedTeam.lineup, old.lockedTeam.formation) -
                          lineupAverage(rival.lineup, rival.formation)
                        : null,
                mode: run.mode ?? null,
                won: r.won,
                gf: r.score[0],
                ga: r.score[1],
                shootout: !!r.shootout,
                speed: String(s.settings.speed),
                formation: run.formation,
                tactic: run.tactic,
                // quanto o técnico mexe ao vivo (base pra decidir as mecânicas de agência)
                ...ordersCount(old.live?.orders ?? []),
                // quadros longos desde a Escalação (VERSUS e partida, frames.ts); o fps é o da quadra, logo abaixo
                ...takePerf(),
                // qualidade da quadra (src/game/quality.ts): fps médio, p10, DPR e degrau de resolução no fim
                ...takeMatchQuality(),
            });
        }
        if (run.status !== old.status && (run.status === 'champion' || run.status === 'eliminated')) {
            const r = run.results.at(-1);
            track('run_end', {
                champion: run.status === 'champion',
                stage: r?.stage ?? 0,
                mode: run.mode ?? null,
                perfect: run.status === 'champion' && run.results.every((x) => x.won && x.score[1] === 0),
                // raridade na tela do título ("só 3% dos campeões tinham..."): espécies do elenco e o capitão
                squad: [...run.lineup, ...run.bench]
                    .map((u) => run.picks.find((p) => p.uid === u)?.speciesId)
                    .filter(Boolean)
                    .join(','),
                captain: run.picks.find((p) => p.uid === run.captainUid)?.speciesId ?? null,
                auto_from: run.autoFrom ?? null,
                sponsors: (run.sponsors ?? []).join(',') || null,
            });
        }
        // Mercado: cada compra (o Patrocínio vai no `what`) e a saída com o ₽ guardado
        const shop = run.shop ?? old.shop;
        if (old.status === 'shop' && shop && (run.shop?.sold.length ?? 0) > (old.shop?.sold.length ?? 0)) {
            const o = shop.offers[run.shop!.sold.at(-1)!];
            track('shop_buy', {
                stage: run.stage,
                kind: o.kind,
                what:
                    o.kind === 'sponsor'
                        ? o.id
                        : o.kind === 'pokemon'
                          ? o.inst.speciesId
                          : o.kind === 'pack'
                            ? o.type
                            : o.kind === 'item'
                              ? o.item
                              : o.move,
                price: o.price,
                money: run.money ?? 0,
            });
        }
        if (old.status === 'shop' && run.status !== 'shop')
            track('shop_leave', {
                stage: old.stage,
                money: run.money ?? 0,
                bought: old.shop?.sold.length ?? 0,
                rerolls: old.shop?.rerolls ?? 0,
                sponsors: (run.sponsors ?? []).join(','),
            });
        const reward = rewardEvent(old, run);
        if (reward) track('reward', reward);
    }
    if (old && !run) track('run_abandon', { stage: old.stage, status: old.status });

    for (const [name, props] of utEvents(s.ultimate, prev.ultimate)) track(name, props);

    if (s.profile.clubColor !== prev.profile.clubColor) track('club_color', { color: s.profile.clubColor });
    for (const k of Object.keys(s.settings) as (keyof GameState['settings'])[]) {
        if (
            k !== 'volume' &&
            k !== 'criesVolume' &&
            k !== 'sfxVolume' &&
            k !== 'crowdVolume' &&
            k !== 'musicVolume' &&
            s.settings[k] !== prev.settings[k]
        ) {
            track('setting', { key: k, value: String(s.settings[k]) });
        }
    }
}

/**
 * Em que passo a pessoa largou o jogo (aba escondida ou fechada) antes de chegar ao apito da 1ª partida: tela, passo da
 * copa, quantas cartas já tinha, onde a partida estava e quanto tempo de página. Null depois da 1ª partida.
 */
export function firstLeave(
    g: Pick<GameState, 'screen' | 'run' | 'records' | 'settings' | 'career'>,
    secs: number,
): Props | null {
    const run = g.run;
    // career.matches conta até partida de copa abandonada (cups só sobe no fim da copa)
    if (g.records.cups > 0 || g.career.matches > 0 || (run?.results.length ?? 0) > 0) return null;
    return {
        screen: g.screen,
        status: run?.status ?? null,
        picks: run?.picks.length ?? 0,
        tick: liveOf(run)?.tick ?? null,
        speed: String(g.settings.speed),
        secs: Math.round(secs),
    };
}

/** Mensagem de erro curta e sem endereços (URLs podem levar tokens ou dados da sessão). */
const errorText = (e: unknown) =>
    String(e)
        .replace(/https?:\/\/\S+/g, '<url>')
        .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '<email>')
        .slice(0, 160);

/**
 * O evento `error`: `kind` (react = tela de crash, window, promise), `type` (TypeError...), a tela, a mensagem e o
 * começo da stack (`at`: os 2 primeiros quadros só como `arquivo:linha:coluna`, sem endereço). `message` é o texto do
 * `window.onerror`, quando a mensagem vem separada do erro.
 */
export function errorProps(kind: string, err: unknown, screen: string, message?: string): Props {
    const e = err as { name?: unknown; stack?: unknown } | null;
    const stack = typeof e?.stack === 'string' ? e.stack : '';
    const at = [...stack.matchAll(/([\w.-]+\.m?[jt]sx?)(?:\?[^:\s)]*)?:(\d+):(\d+)/g)]
        .slice(0, 2)
        .map((m) => `${m[1].slice(-40)}:${m[2]}:${m[3]}`)
        .join(' ');
    return {
        kind,
        type: err instanceof Error || typeof e?.name === 'string' ? String(e?.name).slice(0, 30) : null,
        screen: screen.slice(0, 30),
        msg: errorText(message ?? err),
        at: at || null,
    };
}

const errorOnce = errorGate();
/** Manda um erro (tela de crash, `window.onerror`, promessa sem `catch`) com o teto por sessão do `errorGate`. */
export function reportError(kind: string, err: unknown, message?: string) {
    const p = errorProps(kind, err, useGame.getState().screen, message);
    if (!errorOnce(`${p.kind}|${p.msg}`)) return;
    // erro antes de o save carregar (a tela que quebra já no 1º desenho): espera saber se as estatísticas estão ligadas
    if (useGame.persist.hasHydrated()) track('error', p);
    else useGame.persist.onFinishHydration(() => track('error', p));
}

/** Navegador de dentro de um app (quem toca no link da legenda ou da bio), pelo user agent. */
export function inAppOf(ua: string): string | null {
    if (/musical_ly|BytedanceWebview|trill_/i.test(ua)) return 'tiktok';
    if (/Instagram/.test(ua)) return 'instagram';
    if (/FBAN|FBAV|FB_IAB/.test(ua)) return 'facebook';
    return null;
}

/** Porta de entrada pelo link: convite do Duelo, desafio (seed), Copa do Dia ou a Home. */
export function entryOf(search: string): string {
    const q = new URLSearchParams(search);
    if (q.has('duelo')) return 'duelo';
    if (q.has('seed')) return 'seed';
    if (q.get('utm_source') === 'daily') return 'daily';
    return 'home';
}

/** O link com que a aba abriu (o Duelo limpa o `?duelo=` da barra depois). */
const ENTRY_SEARCH = typeof location !== 'undefined' ? location.search : '';
const round10 = (n: number) => Math.round(n / 10) * 10;

/** Contexto do `session_start`: idioma, fuso, tela (arredondada, pra não virar pista de fingerprint), PWA, app, porta. */
export function contextProps(env: {
    ua: string;
    language: string;
    tz: string;
    screen: { width: number; height: number };
    pwa: boolean;
    search: string;
}): Props {
    return {
        lang: env.language.slice(0, 8) || null,
        tz: env.tz.slice(0, 40) || null,
        scr: `${round10(env.screen.width)}x${round10(env.screen.height)}`,
        pwa: env.pwa,
        inapp: inAppOf(env.ua),
        entry: entryOf(env.search),
    };
}

/**
 * Teto de erros por sessão: um laço que repete o erro a cada quadro mandava dezenas de milhares de linhas (69 mil em 3
 * sessões da 0.9.10). A mesma mensagem vai no máximo `same` vezes, e no total `total`; o resto da sessão fica de fora.
 */
export function errorGate(same = 3, total = 30) {
    const seen = new Map<string, number>();
    let sent = 0;
    return (msg: string) => {
        const n = (seen.get(msg) ?? 0) + 1;
        seen.set(msg, n);
        if (n > same || sent >= total) return false;
        sent++;
        return true;
    };
}

/** Liga as estatísticas (uma vez, no início do app). */
/** Telas de menu com o fps medido (as que mais pesavam no celular); a partida mede o dela (game/quality.ts). */
const FPS_SCREENS: readonly string[] = ['home', 'draft'];

export function startAnalytics() {
    if (!ENABLED && !DEBUG) return;
    startPerf();
    measureFps(FPS_SCREENS.includes(useGame.getState().screen));
    const begin = () => {
        const g = useGame.getState();
        const lab = new URLSearchParams(location.search).get('lab')?.slice(0, 40) ?? null;
        const returning = g.onboarded || g.records.cups > 0;
        const nav = navigator as Navigator & { globalPrivacyControl?: boolean };
        // o id do aparelho só nasce com as estatísticas ligadas; desligadas, some (e o track não manda nada)
        if (!g.settings.stats) forgetDevice(localStore());
        const visit = g.settings.stats
            ? deviceVisit({
                  store: localStore(),
                  today: localDay(),
                  hadSave: returning,
                  gpc: !!nav.globalPrivacyControl,
              })
            : null;
        let tz = '';
        try {
            tz = Intl.DateTimeFormat().resolvedOptions().timeZone ?? '';
        } catch {
            // navegador sem Intl completo: vai sem fuso
        }
        track('session_start', {
            returning,
            ref: referrer(),
            device: device(),
            lab,
            cups: g.records.cups,
            dex_seen: seenCount(g.dex),
            ...visit,
            ...contextProps({
                ua: navigator.userAgent,
                language: navigator.language ?? '',
                tz,
                screen: window.screen,
                pwa: standalone(),
                search: ENTRY_SEARCH,
            }),
            ui_lang: g.settings.lang,
            // ms do início da página até o save carregar (o jogo pronto pra tocar)
            load_ms: Math.round(performance.now()),
        });
        useGame.subscribe(onChange);
        useGame.subscribe((s, prev) => {
            if (prev.settings.stats && !s.settings.stats) forgetDevice(localStore());
        });
        // saída antes da 1ª partida: uma vez por sessão (quem volta e joga aparece no match_end depois)
        let left = false;
        const leave = () => {
            const p = left ? null : firstLeave(useGame.getState(), performance.now() / 1000);
            if (!p) return;
            left = true;
            track('first_leave', p);
            flush(true);
        };
        document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && leave());
        window.addEventListener('pagehide', leave);
    };
    // espera o save carregar (senão todo mundo parece novo)
    if (useGame.persist.hasHydrated()) begin();
    else useGame.persist.onFinishHydration(begin);
    useCloud.subscribe((s, prev) => {
        // só o login que a pessoa pediu agora (abrir o jogo já logado não conta), contado quando termina:
        // merged = o progresso do aparelho foi junto para a conta; choice = qual copa continuou (se houve escolha)
        if (s.lastLink && s.lastLink !== prev.lastLink && takeLoginPending()) track('login', { ...s.lastLink });
    });
    window.addEventListener('error', (e) => {
        // aviso benigno do navegador (ver main.tsx), não erro do jogo
        if (!e.error && /^ResizeObserver loop/.test(e.message)) return;
        reportError('window', e.error, e.message || undefined);
    });
    window.addEventListener('unhandledrejection', (e) => reportError('promise', e.reason));
    if (DEBUG) return;
    document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && flush(true));
}

/** Ordens que o técnico deu na partida, por tipo (tática, troca, escanteio, prancheta). */
function ordersCount(orders: readonly { kind?: string }[]) {
    const n = (k: string) => orders.filter((o) => (o.kind ?? 'tactic') === k).length;
    return {
        orders: orders.length,
        o_tactic: n('tactic'),
        o_sub: n('sub'),
        o_corner: n('corner'),
        o_lineup: n('lineup'),
    };
}
