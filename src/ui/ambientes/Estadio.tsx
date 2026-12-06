import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import { ESPECIAL_EVENT, NATAL_EVENT } from '../../engine/specials';
import { typeName } from '../../i18n';
import { useT } from '../../i18n/react';
import { ligaTeaser } from '../../league/rules';
import { isFirstVisit } from '../../store/coach';
import { dailyDay, NATAL_WEEKS, weekEvent } from '../../store/daily';
import { resumeScreenOf, seedFromUrl, useGame } from '../../store/game-store';
import type { CupMode } from '../../store/long-cup';
import { isNatalCup } from '../../store/natal-cup';
import { bannerInk, clubColorHex } from '../../store/profile';
import { markSeen, useHydrated } from '../coach/Coach';
import { cupStep } from '../components/AccountLink';
import { DesafioStrip, useDesafioLed } from '../components/DesafioNatal';
import { Logo } from '../components/LogoHits';
import { HudIcon } from '../components/MatchHud';
import { PixelTrophy } from '../components/PixelTrophy';
import { reduceMotionOn } from '../settings-sync';
import { neonOn, useTimeLeft } from '../tema';
import './neon.css';
import { ParkedRuns } from '../components/ParkedRuns';
import { ConfirmSheet } from '../kit/Sheet';
import { FriendChallenge } from '../profile/FriendsTab';
import { dailyInPlay, useDailyBegin } from '../screens/Daily';
import { ClockCtx, useSceneClock } from './clock';
import { FieldSprite } from './FieldSprite';
import { myMon } from './metas';
import { Luzes } from './Neve';
import { chosenMode, type Mode, type ModeId, PlayBar, playModes } from './PlayBar';
import { estadioScale } from './sprite-scale';
import { type Blockers, type Threats, useMq, useWild, type WildScene, WildZone, type ZoneDef } from './WildZone';
import { dirOf, type Pt, type Wild } from './wild';

const css = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
/** Escurece uma cor 0xRRGGBB (sombra da camisa na torcida). */
const shade = (n: number, k: number) =>
    css(((((n >> 16) & 255) * k) << 16) | ((((n >> 8) & 255) * k) << 8) | ((n & 255) * k));

const SKIN = ['#d9b08c', '#a87754', '#7a5038', '#e0c3a4'];
const HAIR = ['#2b1d14', '#5a3820', '#b89a52', '#1b1b1b'];
/** Mistura duas cores 0xRRGGBB (k = quanto de `b`): a torcida fica mais apagada que a cor viva do clube. */
const mix = (a: number, b: number, k: number) => {
    const ch = (s: number) => Math.round(((a >> s) & 255) * (1 - k) + ((b >> s) & 255) * k);
    return (ch(16) << 16) | (ch(8) << 8) | ch(0);
};
const SEAT = 0x232a58;

/**
 * Um pedaço da torcida em pixel art (SVG em data URI, repetido de lado): 6 lugares de 7 px, 4 ocupados e 2 cadeiras
 * vazias (respiro), com o 2º quadro logo abaixo. Só 1 dos 4 levanta os braços no 2º quadro: a fileira quase não mexe.
 * Camisas na cor do clube puxada pro azul do estádio (calma), uma clara e uma escura.
 */
function crowdTile(club: number): string {
    const calm = mix(club, SEAT, 0.38);
    const shirts = [css(calm), '', '#a9adc0', shade(calm, 0.7), '', css(calm)];
    let r = '';
    const rect = (x: number, y: number, w: number, h: number, c: string) =>
        (r += `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="${c}"/>`);
    for (let f = 0; f < 2; f++) {
        for (let j = 0; j < 6; j++) {
            const ox = j * 7;
            const oy = f * 9;
            const s = shirts[j];
            if (!s) {
                // cadeira vazia: o encosto
                rect(ox, oy + 5, 6, 4, css(SEAT));
                rect(ox, oy + 5, 6, 1, '#2e3670');
                continue;
            }
            const up = f === 1 && j === 2;
            const dy = up ? 0 : 1;
            if (up) {
                rect(ox, oy, 1, 3, s);
                rect(ox + 5, oy, 1, 3, s);
            }
            rect(ox + 1, oy + dy, 4, 1, HAIR[(j * 3 + 1) % 4]);
            rect(ox + 1, oy + dy + 1, 4, 2, SKIN[(j * 2 + 1) % 4]);
            rect(ox, oy + dy + 3, 6, 9 - dy - 3, s);
        }
    }
    return `url("data:image/svg+xml,${encodeURIComponent(
        `<svg xmlns="http://www.w3.org/2000/svg" width="42" height="18" shape-rendering="crispEdges">${r}</svg>`,
    )}")`;
}

/** Fileiras da torcida (poucas: o olho vai pro JOGAR e pros Pokémon, não pra arquibancada). */
const ROWS = 4;
/** Flashes de câmera na torcida: dois, raros e fora de compasso. */
const FLASHES = [
    { x: 18, y: 30, d: 11.3 },
    { x: 77, y: 58, d: 14.9 },
];

/** Tábuas da quadra: mais finas no fundo, mais grossas perto do túnel (perspectiva). */
const PLANKS = Array.from({ length: 18 }, (_, i) => {
    const y = (k: number) => 100 * (k / 18) ** 1.45;
    return [y(i), y(i + 1) - y(i) + 0.01] as const;
});

/** Torre de refletor (pixel art): o poste, a grade de lâmpadas e o facho. */
export function Floodlight({ side }: { side: 'l' | 'r' }) {
    return (
        <svg className={`es-flood ${side}`} viewBox="0 0 24 40" shapeRendering="crispEdges" aria-hidden>
            <polygon className="es-beam" points="2,10 22,10 40,40 -16,40" />
            <rect x="11" y="12" width="2" height="28" fill="#0b1026" />
            <rect x="9" y="16" width="6" height="1" fill="#0b1026" />
            <rect x="9" y="22" width="6" height="1" fill="#0b1026" />
            <rect x="3" y="2" width="18" height="10" fill="#0b1026" />
            {[0, 1, 2].map((row) =>
                [0, 1, 2, 3].map((col) => (
                    <rect
                        key={`${row}-${col}`}
                        className={`es-bulb b${(row + col) % 3}`}
                        x={4 + col * 4}
                        y={3 + row * 3}
                        width="3"
                        height="2"
                    />
                )),
            )}
        </svg>
    );
}

/** Palmeira em silhueta (Noite Neon): tronco torto e as folhas caídas. */
function Palm({ side }: { side: 'l' | 'r' }) {
    return (
        <svg className={`nn-palm ${side}`} viewBox="0 0 32 48" shapeRendering="crispEdges" aria-hidden>
            <rect x="16" y="11" width="2" height="9" />
            <rect x="15" y="20" width="2" height="9" />
            <rect x="15" y="29" width="3" height="9" />
            <rect x="14" y="38" width="3" height="10" />
            <polygon points="16,11 3,8 0,14 8,11" />
            <polygon points="17,11 29,8 32,14 24,11" />
            <polygon points="16,11 7,2 3,4" />
            <polygon points="17,11 25,2 29,4" />
            <polygon points="16,11 11,22 8,20" />
            <polygon points="17,11 22,22 25,20" />
        </svg>
    );
}

/** O céu da Noite Neon: o sol listrado nascendo atrás da arquibancada e as palmeiras. */
export function NeonSky() {
    if (!neonOn) return null;
    return (
        <>
            <i className="nn-sun" />
            <Palm side="l" />
            <Palm side="r" />
        </>
    );
}

/** O piso da quadra: tábuas em perspectiva e as linhas (o Estádio e o herói do menu de modos). */
export function CourtFloor() {
    return (
        <svg
            className="es-floor"
            viewBox="0 0 240 100"
            preserveAspectRatio="xMidYMin slice"
            shapeRendering="crispEdges"
            aria-hidden
        >
            {PLANKS.map(([y, h], i) => (
                <rect key={y} x="0" y={y} width="240" height={h} fill={i % 2 ? '#b8773f' : '#c7864b'} />
            ))}
            <g className="es-lines" fill="none">
                <line x1="0" y1="3" x2="240" y2="3" />
                <line x1="0" y1="97" x2="240" y2="97" />
                <line x1="120" y1="3" x2="120" y2="97" />
                <ellipse cx="120" cy="30" rx="25" ry="10" />
                <path d="M0 9 Q34 11 36 30 Q34 52 0 58" />
                <path d="M240 9 Q206 11 204 30 Q206 52 240 58" />
            </g>
            <rect x="119" y="29.4" width="2" height="1.2" fill="#f4f1e6" />
        </svg>
    );
}

/** As cores do clube que a torcida, a faixa e o letreiro usam (`style` da cena). */
export const clubVars = (club: number) =>
    ({ '--club': css(club), '--club-ink': css(bannerInk(club)), '--crowd': crowdTile(club) }) as CSSProperties;

/**
 * A arquibancada do outro lado (torcida na cor do clube, flashes, a faixa) e o letreiro de LED embaixo dela: a mesma
 * peça no Estádio, no herói do menu de modos e no fundo da Copa do Dia. `children` entra na arquibancada (o dorminhoco do Estádio).
 */
export function Stands({
    clubName,
    led: text,
    ola,
    children,
}: {
    clubName: string;
    led?: string;
    /** Voltou campeão: a torcida faz a ola (uma faixa de braços pra cima correndo as fileiras). */
    ola?: boolean;
    children?: ReactNode;
}) {
    const { t } = useT();
    const ev = weekEvent();
    const left = useTimeLeft();
    // Semana Fora da Lei: o nome com o cronômetro numa entrada só (a semana do tipo fica desligada nela, `weekEvent`)
    // Evento de Natal: o nome e o último dia (o letreiro ao lado já conta os gols do Desafio de Natal)
    const [, endM, endD] = NATAL_WEEKS.to.split('-');
    const week = (
        ev === NATAL_EVENT
            ? t('home.amb.ledNatalEvent', { dd: endD, mm: endM })
            : ev === ESPECIAL_EVENT
              ? left
                  ? t('home.amb.neonEnds', { left })
                  : t('home.eventEspecial')
              : t('home.eventWeek', { type: typeName(ev) })
    ).toUpperCase();
    // `led`: o letreiro de outra tela (a Copa do Dia escreve o dia nele)
    // notícia, não a lista de modos: a Copa do Dia de hoje ainda não jogada e a Liga que está pra abrir
    const playedToday = useGame((s) => s.daily.some((e) => e.day === dailyDay()));
    const liga = ligaTeaser();
    const day = dailyDay();
    const [, mm, dd] = day.split('-');
    const desafio = useDesafioLed();
    const news = [
        isNatalCup(day) ? t('home.amb.ledNatal', { dd, mm }).toUpperCase() : week,
        desafio,
        !playedToday && t('home.amb.ledDaily'),
        liga && t('home.amb.ledLiga', { d: liga.d }),
    ];
    const led = (text ? `${text} · ` : `${news.filter(Boolean).join(' · ')} · `).repeat(3);
    const stand = useRef<HTMLDivElement>(null);
    // a ola anda de pedaço em pedaço da torcida (42 px de pixel) até atravessar a arquibancada, fileira por fileira
    useEffect(() => {
        const el = stand.current;
        if (!ola || !el || reduceMotionOn()) return;
        const tile = 42 * (Number.parseFloat(getComputedStyle(el).getPropertyValue('--px')) || 3);
        const n = Math.ceil(el.clientWidth / tile) + 3;
        const runs = [...el.querySelectorAll<HTMLElement>('.es-ola')].map((b, r) =>
            b.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${n * tile}px)` }], {
                duration: n * 130 + 1400,
                delay: r * 130,
                iterations: Number.POSITIVE_INFINITY,
                easing: `steps(${n})`,
            }),
        );
        return () => {
            for (const a of runs) a.cancel();
        };
    }, [ola]);
    return (
        <>
            <div ref={stand} className={`es-stand${ola ? ' es-ola-on' : ''}`}>
                {Array.from({ length: ROWS }, (_, i) => (
                    <i
                        // biome-ignore lint/suspicious/noArrayIndexKey: fileiras fixas
                        key={i}
                        className="es-row"
                        style={{ '--r': i } as CSSProperties}
                    >
                        {ola && <b className="es-ola" />}
                    </i>
                ))}
                {FLASHES.map((f) => (
                    <i
                        key={`${f.x}-${f.y}`}
                        className="es-flash"
                        style={{ left: `${f.x}%`, top: `${f.y}%`, animationDuration: `${f.d}s` }}
                    />
                ))}
                <span className="es-banner">{clubName}</span>
                {/* Noite Neon (ui/tema.ts): o letreiro pendurado na cobertura */}
                {/* o do Estádio mora no fluxo da tela (`NeonSign` abaixo do telão): aqui o logo cobria */}
                {neonOn && <NeonSign />}
                {children}
            </div>
            <div className="es-led">
                <span>
                    {led}
                    {led}
                </span>
            </div>
        </>
    );
}

/** O letreiro da Semana Fora da Lei (pendurado na cobertura; no Estádio, `flow`, vem logo abaixo do telão). */
export function NeonSign({ flow }: { flow?: boolean }) {
    const { t } = useT();
    const left = useTimeLeft();
    return (
        <b className={`nn-sign${flow ? ' nn-flow' : ''}`}>
            {t('home.amb.ledNeon')}
            {left && <small>{t('home.amb.neonEndsShort', { left })}</small>}
        </b>
    );
}

/** A quadra vista do túnel: tábuas, linhas em perspectiva, o capitão fazendo embaixadinha e quem está em volta. */
function Court({
    captain,
    play,
    scale,
    wild,
    look,
    champ,
}: {
    captain: { id: number; shiny?: boolean };
    play: boolean;
    scale: number;
    wild: WildScene;
    look: number;
    /** Voltou campeão: a taça de pixel do lado e a pose no lugar da embaixadinha. */
    champ?: boolean;
}) {
    return (
        <div className="es-court">
            <CourtFloor />
            <i className="es-spot" />
            <WildZone wild={wild} zone="ball" />
            <WildZone wild={wild} zone="edge" />
            <div className="es-captain" style={{ '--sc': scale } as CSSProperties}>
                <i className="es-shadow" />
                <FieldSprite
                    id={captain.id}
                    shiny={captain.shiny}
                    anim={champ ? 'Pose' : 'Idle'}
                    dir={look}
                    scale={scale}
                    play={play}
                    hat
                    className="es-mon"
                />
                {champ ? (
                    <PixelTrophy kind="taca" metal="ouro" className="es-cup" />
                ) : (
                    <img className="es-ball" src="assets/ui/ball.svg" alt="" width="16" height="16" />
                )}
            </div>
        </div>
    );
}

/** A Copa do Dia de hoje: o que o botão diz (jogar, continuar ou ver o resultado) e pra onde leva. */
function useDaily() {
    const { t } = useT();
    const daily = useGame((s) => s.daily);
    const go = useGame((s) => s.go);
    useGame((s) => s.run?.status);
    const entry = daily.find((e) => e.day === dailyDay());
    const playing = dailyInPlay();
    const { begin, busy } = useDailyBegin();
    const done = !!entry && !playing;
    return {
        busy,
        done,
        played: !!entry,
        label: playing ? t('liga.home.dailyContinue') : entry ? t('liga.home.dailyDone') : t('liga.home.dailyPlay'),
        go: () => (done ? go('daily') : void begin('jogar')),
    };
}

const SMALL = '(max-width: 359px), (max-height: 700px)';
const BIG = '(min-width: 900px) and (min-height: 700px)';
const LANDSCAPE = '(orientation: landscape) and (max-height: 520px)';
/**
 * O que os Pokémon do Estádio respeitam: o placar e os botões, a boca do túnel (fica na frente de tudo), a faixa e o
 * letreiro (o dorminhoco não deita em cima) e o capitão (ninguém entra no sprite dele).
 */
const STADIUM: Blockers = {
    // as placas Modos e Ranking ficam fora da caixa das ações (em cima delas, por cima da quadra): bloqueiam por conta
    ui: '.es-ui > *, .es-actions > .es-tomodes, .es-actions > .es-rank.on, .es-wall, .es-lintel, .es-lamp',
    props: '.es-banner, .es-led, .es-captain .fs-sprite',
};
const SCARE: Record<string, Pt[]> = {
    edge: [{ x: 0.5, y: 1.4, r: 9 }],
    ball: [{ x: 0.5, y: 1.4, r: 9 }],
    stand: [{ x: 0.5, y: 0.5, r: 9 }],
};

/**
 * As zonas do Estádio: o dorminhoco sentado nas fileiras de baixo da arquibancada (fora da faixa do clube), o gandula
 * correndo na linha de fundo e os torcedores/mascotes na beira, dos lados (o meio é do capitão; deitado, só à
 * direita, porque os botões ficam à esquerda). Todos na escala da cena (sceneScale): 1x no celular pequeno ou baixo,
 * 2x no celular, 4x no PC (estadioScale).
 */
function zonesOf(small: boolean, big: boolean, wide: boolean): Record<string, ZoneDef> {
    // uma escala pra cena inteira (revisão de arte, F3): arquibancada, gandula, beira e capitão iguais
    const k = estadioScale(small, big);
    return {
        stand: {
            ok: (x, y) => y > 0.62 && y < 0.9 && (x < 0.33 || x > 0.67),
            speed: 0,
            still: true,
            scale: k,
            z: () => 2,
        },
        ball: { ok: (_x, y) => y > 0.1 && y < 0.2, speed: 0.4, scale: k },
        edge: {
            ok: wide
                ? (x, y) => y > 0.45 && y < 0.85 && x > 0.55
                : // longe das paredes do túnel (que cobrem a beira da quadra no celular em pé)
                  (x, y) => y > 0.22 && y < 0.45 && ((x > 0.13 && x < 0.3) || (x > 0.7 && x < 0.87)),
            speed: 0.2,
            scale: k,
        },
    };
}

/**
 * O capitão vira pro dedo (ou pro mouse): a direção PMD do toque mais recente em relação a ele; parado 2,5 s, volta
 * a olhar pra frente. Só com a aba na tela.
 */
function useLook(active: boolean): number {
    const [dir, setDir] = useState(0);
    useEffect(() => {
        if (!active) return;
        let idle = 0;
        const on = (e: PointerEvent) => {
            const el = document.querySelector('.amb-estadio .es-captain');
            if (!el) return;
            const r = el.getBoundingClientRect();
            const dx = e.clientX - r.left;
            const dy = e.clientY - (r.top - 20);
            setDir(Math.hypot(dx, dy) < 24 ? 0 : dirOf(dx, dy));
            window.clearTimeout(idle);
            idle = window.setTimeout(() => setDir(0), 2500);
        };
        window.addEventListener('pointerdown', on);
        window.addEventListener('pointermove', on);
        return () => {
            window.removeEventListener('pointerdown', on);
            window.removeEventListener('pointermove', on);
            window.clearTimeout(idle);
            setDir(0);
        };
    }, [active]);
    return dir;
}

/**
 * Estádio (centro, a entrada e a vitrine do jogo): visto da boca do túnel, com a torcida na cor do clube, os
 * refletores e o letreiro de LED. Em cima, o logo e o placar da Copa do Dia (na 1ª visita, a frase); embaixo, o
 * JOGAR (copa em andamento, desafio ou Copa Relâmpago) e o seletor dos outros modos.
 */
export function Estadio({
    active,
    enter,
    wild,
    entering,
    onModes,
}: {
    active: boolean;
    enter: (action: () => void) => void;
    wild: Wild[];
    entering: boolean;
    /** Volta pro menu de modos (quem já jogou): toque no logo, no lugar da setinha da barra de cima. */
    onModes?: () => void;
}) {
    const { t } = useT();
    const clock = useSceneClock(active);
    const small = useMq(SMALL);
    const big = useMq(BIG);
    const wide = useMq(LANDSCAPE);
    const zones = zonesOf(small, big, wide);
    // o time saindo do túnel espanta quem está na beira (e acorda o dorminhoco)
    const threats: Threats = useRef<Record<string, Pt[] | undefined>>({});
    threats.current = entering ? SCARE : {};
    const w = useWild(clock, wild, zones, threats, STADIUM);
    const run = useGame((s) => s.run);
    const newRun = useGame((s) => s.newRun);
    const go = useGame((s) => s.go);
    const clubName = useGame((s) => s.profile.clubName || 'Pallet FC');
    const club = useGame((s) => clubColorHex(s.profile.clubColor));
    const avatar = useGame((s) => s.profile.avatar);
    const hydrated = useHydrated();
    // 1ª visita (nada jogado): no lugar do placar, o logo e a frase; o JOGAR é o único botão
    const firstVisit = useGame(isFirstVisit);
    // link de desafio (?seed=): o mesmo draft do amigo vira o botão principal
    const [challenge] = useState(seedFromUrl);
    /** Começar outra copa apaga a atual: com uma em andamento, pede confirmação antes. */
    const [confirm, setConfirm] = useState<{ seed?: string; mode?: CupMode }>();
    // o modo escolhido na pílula (vale enquanto a Home está aberta; voltar de outra tela volta pro padrão)
    const [chosen, setChosen] = useState<ModeId | null>(null);
    const inProgress = !!run && !['eliminated', 'champion'].includes(run.status);
    // voltou campeão (animacoes-novas.md, C2): até a próxima copa, a ola, o letreiro e o capitão com a taça
    const champ = run?.status === 'champion';
    const lead = inProgress || champ ? (run.picks.find((p) => p.uid === run.captainUid) ?? run.picks[0]) : undefined;
    const captain = lead ? { id: lead.speciesId, shiny: lead.shiny } : myMon(run, avatar);
    const play = (seed?: string, mode?: CupMode) => {
        if (inProgress && !confirm) {
            setConfirm({ seed, mode });
            return;
        }
        markSeen(['intro']);
        enter(() => newRun(clubName, seed, undefined, mode));
    };
    const daily = useDaily();
    const step = run && `${run.teamName} · ${cupStep({ ...run, played: run.results.length })}`;
    const modes: Record<ModeId, Omit<Mode, 'id'>> = {
        continue: {
            // a placa diz qual copa é; o botão grande diz "Continuar"
            title: run?.daily
                ? t('liga.home.dailyTag')
                : run?.mode === 'longa'
                  ? t('home.longCup.title')
                  : t('home.quickCup.title'),
            sub: step || '',
            icon: 'play',
            verb: t('home.resume'),
            go: () => run && go(resumeScreenOf(run.status)),
        },
        challenge: {
            title: t('home.challenge', { seed: challenge ?? '' }),
            sub: t('home.playTag'),
            icon: 'addFriend',
            go: () => play(challenge ?? undefined),
        },
        quick: {
            title: inProgress ? t('home.newCup') : t('home.quickCup.title'),
            sub: t('home.quickCup.tag'),
            icon: 'stopwatch',
            go: () => play(),
        },
        long: {
            title: t('home.longCup.title'),
            sub: t('home.longCup.tag'),
            icon: 'map',
            go: () => play(undefined, 'longa'),
        },
        daily: {
            title: t('liga.home.dailyTag'),
            sub: daily.label,
            verb: daily.label,
            icon: 'cup',
            busy: daily.busy,
            go: daily.go,
        },
        duel: { title: t('duel.title'), sub: t('home.amb.signDuel'), icon: 'friends', go: () => go('duel') },
    };
    const mode = (id: ModeId): Mode => ({ id, ...modes[id] });
    const cups = useGame((s) => s.records.cups);
    const dailyNew = cups > 0 && !firstVisit && !daily.played;
    const plan = playModes({ inProgress, challenge, firstVisit, dailyNew });
    const cur = chosenMode(plan, chosen);
    // sem pílula (1ª visita), o JOGAR diz o modo embaixo: "Jogar · Copa Relâmpago · 4 jogos"
    const main =
        dailyNew && cur === 'daily'
            ? { ...mode('daily'), title: '', verb: t('home.dailyNew'), sub: t('home.dailyNewSub') }
            : !plan.sheet.length && cur === 'quick'
              ? { ...mode('quick'), sub: t('home.playTag') }
              : mode(cur);
    const look = useLook(active);
    const vars = clubVars(club);

    return (
        <ClockCtx.Provider value={clock}>
            <div className="amb-scene es-scene" style={vars} aria-hidden>
                <div className="amb-layer es-sky" style={{ '--depth': 0.6 } as CSSProperties}>
                    <i className="es-stars" />
                    <i className="es-stars s2" />
                    <NeonSky />
                    <Floodlight side="l" />
                    <Floodlight side="r" />
                </div>
                <div className="amb-layer es-arena" style={{ '--depth': 0.3 } as CSSProperties}>
                    <Stands
                        clubName={clubName}
                        ola={champ}
                        led={
                            champ
                                ? t('home.amb.ledChamp', {
                                      cup: (run?.mode === 'longa'
                                          ? t('home.longCup.title')
                                          : run?.daily
                                            ? t('liga.home.dailyTag')
                                            : t('home.quickCup.title')
                                      ).toUpperCase(),
                                      club: run?.teamName.toUpperCase() ?? '',
                                  })
                                : undefined
                        }
                    >
                        <WildZone wild={w} zone="stand" />
                    </Stands>
                    <Court
                        captain={captain}
                        play={active}
                        scale={estadioScale(small, big)}
                        wild={w}
                        look={look}
                        champ={champ}
                    />
                </div>
                <div className="amb-layer es-tunnel" style={{ '--depth': 0 } as CSSProperties}>
                    <i className="es-wall l" />
                    <i className="es-wall r" />
                    <i className="es-lintel" />
                    <i className="es-lamp" />
                    <i className="es-mat" />
                </div>
            </div>
            <div className={`amb-ui es-ui${firstVisit ? ' es-first' : ''}`}>
                {/* o logo fica sempre; a frase só na 1ª visita */}
                <div className="es-top">
                    <Luzes />
                    <i className="es-cable l" aria-hidden />
                    <i className="es-cable r" aria-hidden />
                    <h1 className="es-logo">
                        {onModes && !firstVisit ? (
                            <button
                                type="button"
                                className="es-logo-btn"
                                aria-label={t('home.modes.back')}
                                title={t('home.modes.back')}
                                onClick={onModes}
                            >
                                <Logo alt="Soccermon" idle />
                            </button>
                        ) : (
                            <Logo alt="Soccermon" idle />
                        )}
                    </h1>
                    {hydrated && firstVisit && !challenge && <p className="es-tagline">{t('home.tagline')}</p>}
                </div>
                {neonOn && <NeonSign flow />}
                <div className="es-actions">
                    {/* "Fulano te chamou pro Duelo" (na Home o aviso por cima não aparece: fica aqui, onde todo mundo chega) */}
                    <FriendChallenge />
                    <ParkedRuns />
                    {/* Desafio de Natal (07/12 a 05/01): a barra com cara de letreiro; antes, a contagem. Quem nunca
                        terminou uma copa não vê (jornadas da 0.10.1: o "Entre com Google" acima do JOGAR parecia pedir conta) */}
                    {hydrated && cups > 0 && <DesafioStrip variant="led" />}
                    <PlayBar main={main} sheet={plan.sheet.map(mode)} onPick={setChosen} />
                    {/* a placa Modos (revisão dos menus, E1): o caminho visível pro menu de modos (Time Ultimate,
                        História); o logo continua abrindo também. À esquerda, acima das placas, espelhando o ranking */}
                    {onModes && !firstVisit && (
                        <button type="button" className="es-tomodes" onClick={onModes}>
                            <HudIcon kind="modes" />
                            {t('home.amb.modesSign')}
                        </button>
                    )}
                    {/* quem ainda não jogou hoje também acha o ranking (depois de jogar, o botão principal já leva). Fica
                        sempre montado e por cima da quadra: aparecer não empurra as placas pra cima */}
                    {!daily.played && plan.sheet.includes('daily') && (
                        <button
                            type="button"
                            className={`es-rank${cur === 'daily' ? ' on' : ''}`}
                            aria-hidden={cur !== 'daily'}
                            tabIndex={cur === 'daily' ? 0 : -1}
                            onClick={() => go('daily')}
                        >
                            <HudIcon kind="chart" />
                            {t('liga.home.dailyRanking')}
                        </button>
                    )}
                    <ConfirmSheet
                        open={!!confirm}
                        onClose={() => setConfirm(undefined)}
                        title={t('home.newTitle')}
                        text={t('home.newText', { team: run?.teamName ?? '' })}
                        confirm={t('home.confirmYes')}
                        onConfirm={() => confirm && play(confirm.seed, confirm.mode)}
                    />
                </div>
            </div>
        </ClockCtx.Provider>
    );
}
