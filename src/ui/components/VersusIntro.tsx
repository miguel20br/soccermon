import { type CSSProperties, type ReactNode, useEffect, useRef, useState } from 'react';
import { CLUBS } from '../../engine/cup';
import { rivalTrainer } from '../../engine/cup-map';
import { species } from '../../engine/data';
import { formationOf } from '../../engine/formations';
import { viewInstance } from '../../engine/instance';
import type { TeamSetup } from '../../engine/state';
import { computeSynergies } from '../../engine/synergy';
import { GYM_TM } from '../../engine/tm';
import { playCry, playSfx } from '../../game/audio';
import { clubName, formationText, typeName } from '../../i18n';
import { useT } from '../../i18n/react';
import { type ClubLook, lookOfCupClub, lookOfProfile, matchLooks } from '../../store/club-kit';
import { useGame } from '../../store/game-store';
import type { ShowItem, Tier } from '../../store/medals';
import { activeTrainer, type TrainerId, trainerFx, trainerSrc } from '../../store/missions';
import { tagFromName } from '../../store/profile';
import { NatalCapa } from '../ambientes/Neve';
import { usePixelFit } from '../ambientes/sprite-scale';
import { Crest } from '../profile/Crest';
import { useClubColor } from '../profile/club';
import { frameClass, ShowcaseRow } from '../profile/Medals';
import { lineupAverage } from '../rating';
import { reduceMotionOn } from '../settings-sync';
import { natalOn } from '../tema';
import { Fala } from './Fala';
import { cardSprite } from './PokeCard';

const AUTO_START_MS = 4500;
/** Fim da animação de entrada (times, VS, fala do líder: versus.css); antes disso o Começar não aparece. */
const INTRO_MS = 1650;
/** A quadra não ficou pronta nesse tempo: aviso e "Tentar de novo" (rede lenta ou carregamento travado). */
export const SLOW_MS = 15000;
/** Quando o VS bate na tela (casa com o atraso + 60% de `vsp-slam` no versus.css). */
const SLAM_MS = 1000;
/** Entre o grito do capitão rival e o do seu (o do rival acaba antes do seu começar, quase sempre). */
const CRY_GAP_MS = 900;
const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
/** Tamanho natural moderado: o Pikachu fica um pouco menor que o Dragonite, sem sumir. */
const sizeOf = (heightm: number) => Math.min(1.1, Math.max(0.86, 0.94 + 0.1 * Math.log2(Math.max(0.1, heightm))));
/** Faixa da média igual à das cartas: bronze ≤64, prata 65–74, ouro 75+. */
const tierOf = (n: number) => (n >= 75 ? 'gold' : n >= 65 ? 'silver' : 'bronze');

/**
 * Foto do time: o capitão na frente e no meio, os outros dois a dois atrás dele, cada fileira um pouco
 * mais alta e menor. dx/dy/h em unidades da altura do capitão (`--u` no CSS).
 */
const SLOTS = [
    { dx: 0, dy: 0, h: 1 },
    { dx: -0.62, dy: 0.14, h: 0.72 },
    { dx: 0.62, dy: 0.14, h: 0.72 },
    { dx: -1.08, dy: 0.3, h: 0.56 },
    { dx: 1.08, dy: 0.3, h: 0.56 },
];

function Squad({ team, trainer }: { team: TeamSetup; trainer?: TrainerId }) {
    const order = team.lineup
        .map((p) => ({ p, ovr: viewInstance(p).overall }))
        .sort((a, b) => Number(b.p.uid === team.captainUid) - Number(a.p.uid === team.captainUid) || b.ovr - a.ovr)
        .map(({ p }) => p);
    return (
        <div className={`vsp-squad${trainer ? ' has-trainer' : ''}`}>
            {/* o treinador fica na ponta de fora da foto, atrás dos Pokémon */}
            {trainer && (
                <img
                    className={`vsp-trainer${trainerFx(trainer)}`}
                    src={trainerSrc(trainer)}
                    alt=""
                    draggable={false}
                />
            )}
            {order.map((p, i) => {
                const s = SLOTS[Math.min(i, SLOTS.length - 1)];
                const style = {
                    '--dx': s.dx,
                    '--dy': s.dy,
                    '--h': s.h * sizeOf(species(p.speciesId).heightm),
                    // os de trás chegam primeiro, o capitão por último
                    '--d': `${0.3 + (order.length - 1 - i) * 0.08}s`,
                    zIndex: 10 - i,
                } as CSSProperties;
                return (
                    <img
                        key={p.uid}
                        className={`vsp-mon pixel row-${Math.ceil(i / 2)}`}
                        style={style}
                        src={cardSprite(p)}
                        alt={viewInstance(p).displayName}
                        draggable={false}
                        data-px="tight"
                    />
                );
            })}
        </div>
    );
}

/**
 * Botão de baixo do VERSUS. Carregando: desligado de verdade (disabled + aria-busy), sem ação no toque/Enter; só
 * vira "Começar" com a quadra pronta. Demorou demais (`slow`): aviso e "Tentar de novo". No Duelo (`startsIn`) o
 * apito é da sala: contagem sem botão.
 */
export function VsStartButton({
    ready,
    slow,
    startsIn,
    onStart,
    onRetry,
}: {
    ready: boolean;
    slow?: boolean;
    startsIn?: number;
    onStart: () => void;
    onRetry?: () => void;
}) {
    const { t } = useT();
    if (!ready && slow && onRetry)
        return (
            <button type="button" className="btn outline vs-start vs-slow" onClick={onRetry}>
                {t('match.vs.retry')}
                <small role="alert">{t('match.vs.slow')}</small>
            </button>
        );
    if (startsIn !== undefined)
        return (
            <div
                className={`btn primary big vs-start vs-countdown${ready ? '' : ' loading'}`}
                role="status"
                aria-busy={!ready}
            >
                {ready ? t('match.vs.startsIn', { s: startsIn }) : t('match.vs.loading')}
            </div>
        );
    return (
        <button
            type="button"
            className={`btn primary big vs-start${ready ? '' : ' loading'}`}
            disabled={!ready}
            aria-busy={!ready}
            onClick={ready ? onStart : undefined}
        >
            {ready ? t('match.vs.start') : t('match.vs.loading')}
        </button>
    );
}

/** Treinador de verdade do lado (duelo): avatar e título embaixo do nome do clube. */
export interface VsCoach {
    name: string;
    title?: string;
    /** Visual do título especial (classe title-shine/title-holo). */
    titleLook?: string;
    avatar?: string;
    avatarGoogle?: boolean;
    /** Vitrine de 3 destaques e a moldura do avatar (o melhor degrau dela). */
    showcase?: ShowItem[];
    frame?: Tier;
    /** Tocar no treinador abre o cartão dele (as cartas da vitrine ficam lá, grandes). */
    onOpen?: () => void;
}

/** Treinador no VERSUS: com o cartão, vira botão (abre o perfil dele por cima; a partida segue o relógio). */
function CoachTag({ onOpen, name, children }: { onOpen?: () => void; name: string; children: ReactNode }) {
    const { t } = useT();
    return onOpen ? (
        <button
            type="button"
            className="vsp-coach is-btn"
            onClick={onOpen}
            aria-label={t('profile.card.openAria', { name })}
        >
            {children}
        </button>
    ) : (
        <div className="vsp-coach">{children}</div>
    );
}

function Side({
    team,
    side,
    name,
    tag,
    label,
    trainer,
    coach,
    look,
    quote,
    quoteWho,
}: {
    team: TeamSetup;
    side: 'home' | 'away';
    look: ClubLook;
    name: string;
    tag: string;
    label: string;
    trainer?: TrainerId;
    coach?: VsCoach;
    /** Fala do treinador antes do jogo (líder do clube na Copa). */
    quote?: string;
    quoteWho?: string;
}) {
    const { t, d } = useT();
    const avg = lineupAverage(team.lineup, team.formation);
    return (
        <div className={`vsp-side is-${side}`}>
            <div className="vsp-half" />
            <div className="vsp-team">
                <div className="vsp-head">
                    <Crest look={look} className="crest vsp-crest" title={tag} />
                    <div className="vsp-info">
                        <div className="vsp-who">{label}</div>
                        <div className="vsp-name">{name}</div>
                        <div className="vsp-meta">
                            {/* a formação inteira numa linha ("Losango (1-2-1)" não quebra no hífen); o ponto vai com ela */}
                            <span className="vsp-form">{formationText(formationOf(team.formation).id).name} ·</span>{' '}
                            {d.common.tactic[team.tactic]}
                        </div>
                        {/* treinador e vitrine: soltos na grade (deitado e PC), numa linha só no celular em pé */}
                        <div className="vsp-coachrow">
                            {coach && (
                                <CoachTag onOpen={coach.onOpen} name={coach.name}>
                                    {coach.avatar && (
                                        <img
                                            className={`${coach.avatarGoogle ? '' : 'pixel'}${frameClass(coach.frame ?? 0)}`}
                                            src={coach.avatar}
                                            alt=""
                                            referrerPolicy="no-referrer"
                                        />
                                    )}
                                    <span>
                                        <b>{coach.name}</b>
                                        {coach.title && (
                                            <small>
                                                <span className={coach.titleLook || undefined}>{coach.title}</span>
                                            </small>
                                        )}
                                    </span>
                                </CoachTag>
                            )}
                            {/* vitrine de medalhas embaixo do treinador (as cartas ficam no cartão dele) */}
                            {!!coach?.showcase?.length && (
                                <div className="vsp-shows">
                                    <ShowcaseRow items={coach.showcase} className="vsp-showcase" />
                                </div>
                            )}
                        </div>
                    </div>
                    <div className={`vsp-avg ${tierOf(avg)}`}>
                        <b>{avg}</b>
                        <small>{t('match.vs.avgShort')}</small>
                    </div>
                </div>
                {/* sem rosto: o treinador já está de corpo inteiro logo embaixo */}
                {quote && (
                    <Fala className="vsp-quote" who={quoteWho}>
                        {quote}
                    </Fala>
                )}
                <Squad team={team} trainer={trainer} />
            </div>
        </div>
    );
}

/**
 * Tela de VERSUS antes de cada partida, estilo jogo de luta: a tela partida ao meio por uma linha de luz
 * (lado a lado deitado, em cima e embaixo em pé), cada lado na cor do clube com escudo, média e os cinco
 * titulares, e o VS batendo bem no centro (escala, tremor curto, clarão e som). A final contra a Liga
 * Índigo ganha VS dourado e raios. Tudo anima uma vez só. Começa sozinha ou ao tocar.
 */
export function VersusIntro({
    home,
    away,
    stage,
    ready,
    onDone,
    awayTrainer,
    awayLabel,
    awayTag,
    homeCoach,
    awayCoach,
    homeLook,
    awayLook,
    startsIn,
    onRetry,
    natalCup,
}: {
    home: TeamSetup;
    away: TeamSetup;
    stage: string;
    /** Duelo: treinador, rótulo e sigla do rival (na copa saem do ginásio). */
    awayTrainer?: TrainerId;
    awayLabel?: string;
    awayTag?: string;
    /** Duelo: os dois treinadores (nome, avatar e título). */
    homeCoach?: VsCoach;
    awayCoach?: VsCoach;
    /** Duelo: escudo e uniforme dos dois (o rival já no reserva, se bater). Na copa: o seu perfil e o do ginásio. */
    homeLook?: ClubLook;
    awayLook?: ClubLook;
    /** Duelo: o apito é marcado pela sala (segundos que faltam); sem botão de começar. */
    startsIn?: number;
    /** A quadra terminou de carregar: só então começa a contagem para iniciar sozinho. */
    ready: boolean;
    onDone: () => void;
    /** Recarrega a quadra (remonta o Phaser) quando ela passa de `SLOW_MS` sem ficar pronta. */
    onRetry?: () => void;
    /** Copa de Natal: rivais de Gelo, o treinador troca a fala de sempre pela de Natal. */
    natalCup?: boolean;
}) {
    // a função pode mudar a cada render da tela; o timer não pode reiniciar por isso
    const done = useRef(onDone);
    done.current = onDone;
    // o Começar só vale depois da introdução (antes dava pra pular a cena no PC clicando/teclando cedo)
    const [introDone, setIntroDone] = useState(() => reduceMotionOn());
    useEffect(() => {
        if (introDone) return;
        const id = window.setTimeout(() => setIntroDone(true), INTRO_MS);
        return () => window.clearTimeout(id);
    }, [introDone]);
    const canStart = ready && introDone;

    const club = CLUBS.find((c) => c.name === away.name);
    const final = club?.city === 'Indigo Plateau';

    // som do VS batendo e, logo depois, o grito dos dois capitães (o rival, depois o seu); com "reduzir movimento" o VS
    // já aparece no lugar, então o som vem junto
    const captainOf = (t: TeamSetup) => (t.lineup.find((p) => p.uid === t.captainUid) ?? t.lineup[0])?.speciesId;
    const cryIds = useRef([captainOf(away), captainOf(home)]);
    useEffect(() => {
        const timers: number[] = [];
        const slam = () => {
            playSfx('shot', final ? 0.5 : 0.7);
            if (final) playSfx('post', 0.6);
            const cries = useGame.getState().settings.cries;
            cryIds.current.forEach((id, i) => {
                if (id) timers.push(window.setTimeout(() => playCry(id, cries, 0.8), 250 + i * CRY_GAP_MS));
            });
        };
        if (reduceMotionOn()) slam();
        else timers.push(window.setTimeout(slam, SLAM_MS));
        return () => {
            for (const id of timers) clearTimeout(id);
        };
    }, [final]);

    // quadra demorando: depois de SLOW_MS sem ficar pronta, troca o botão pelo aviso (cada tentativa zera a conta)
    const [slow, setSlow] = useState(false);
    useEffect(() => {
        if (ready || slow) return;
        const timer = window.setTimeout(() => setSlow(true), SLOW_MS);
        return () => clearTimeout(timer);
    }, [ready, slow]);
    const retry = onRetry
        ? () => {
              setSlow(false);
              onRetry();
          }
        : undefined;

    const timed = startsIn !== undefined;
    useEffect(() => {
        if (!canStart || timed) return;
        const timer = window.setTimeout(() => done.current(), AUTO_START_MS);
        const onKey = (e: KeyboardEvent) => {
            if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') done.current();
        };
        window.addEventListener('keydown', onKey);
        return () => {
            clearTimeout(timer);
            window.removeEventListener('keydown', onKey);
        };
    }, [canStart, timed]);

    // seu time sempre na cor do clube (Perfil); o rival no uniforme reserva se as cores baterem
    const homeColor = useClubColor();
    const profile = useGame((s) => s.profile);
    const { t, d } = useT();
    const awayName = clubName(away.name);
    const leader = GYM_TM[away.name]?.leader;
    const [home0, away0] = matchLooks(
        homeLook ?? { ...lookOfProfile(profile), color: homeColor },
        awayLook ?? lookOfCupClub(away.name, away.color),
    );
    const looks = { home: homeLook ?? home0, away: awayLook ?? away0 };
    // Copa: o treinador do clube fala antes do jogo (no Duelo o rival é gente: sem fala)
    // o treinador do rival: o líder do ginásio ou, nos times da Rota, a classe de treinador (Caçador de Insetos…)
    const host = awayTrainer || awayCoach ? undefined : rivalTrainer(away.name);
    const hostText = host ? d.match.leaders[host as keyof typeof d.match.leaders] : undefined;
    // rival de monotipo (raro): o treinador avisa no lugar da fala de sempre
    const mono = host ? computeSynergies(away.lineup, away.bench).find((s) => s.mono) : undefined;
    // Copa de Natal: os rivais são de Gelo, e a fala de sempre ("encare os dragões") não servia
    const quote =
        natalCup && host
            ? t('match.vs.natal')
            : mono
              ? t('match.vs.mono', { type: typeName(mono.type) })
              : hostText?.pre;
    // GIF em pixel exato no tamanho pensado (pixelFit)
    const scene = useRef<HTMLDivElement>(null);
    usePixelFit(scene);
    const style = {
        '--home': hex(looks.home.color),
        '--away': hex(looks.away.color),
    } as CSSProperties;

    return (
        <div
            className={`vs-overlay vsp${final ? ' is-final' : ''}`}
            style={style}
            // ao sair, as duas metades abrem pros lados como cortina e revelam a quadra (versus.css, exit-motion.ts)
            data-exit
            role="dialog"
            aria-modal="true"
            aria-label={t('match.vs.aria', { home: home.name, away: awayName })}
        >
            <div className="vsp-scene" ref={scene}>
                <Side
                    team={away}
                    side="away"
                    trainer={awayTrainer ?? (rivalTrainer(away.name) as TrainerId | undefined)}
                    name={awayName}
                    coach={awayCoach}
                    look={looks.away}
                    tag={awayTag ?? tagFromName(awayName)}
                    label={
                        awayLabel ??
                        (final
                            ? t('match.vs.elite')
                            : leader && club
                              ? t('match.vs.leader', { leader, city: club.city })
                              : hostText && club
                                ? t('match.vs.host', { leader: hostText.name, city: club.city })
                                : (hostText?.name ?? t('match.vs.rival')))
                    }
                    quote={quote}
                    quoteWho={hostText?.name}
                />
                <Side
                    team={home}
                    side="home"
                    trainer={activeTrainer(profile)}
                    name={home.name}
                    coach={homeCoach}
                    look={looks.home}
                    tag={home.name === profile.clubName ? profile.clubTag : tagFromName(home.name)}
                    label={t('match.vs.yourTeam')}
                />
                {/* a linha de luz: traços sobrepostos do largo/transparente ao fino/branco (brilho sem filtro) */}
                <svg className="vsp-beam" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
                    {(
                        [
                            ['land', 54, -2, 46, 102],
                            ['port', -2, 53, 102, 47],
                        ] as const
                    ).map(([cls, x1, y1, x2, y2]) => (
                        <g key={cls} className={cls}>
                            {['glow-2', 'glow-1', 'core'].map((c) => (
                                <line key={c} className={c} x1={x1} y1={y1} x2={x2} y2={y2} />
                            ))}
                        </g>
                    ))}
                </svg>
                <div className="vsp-burst" aria-hidden />
                <div className="vsp-vs" aria-hidden>
                    VS
                </div>
                <div className="vs-stage vsp-stage">{final ? t('match.vs.final') : stage}</div>
            </div>
            {natalOn && <NatalCapa />}
            <div className="vsp-flash" />
            <VsStartButton ready={canStart} slow={slow} startsIn={startsIn} onStart={onDone} onRetry={retry} />
            {ready && startsIn === undefined && (
                <div className="vs-progress" style={{ animationDuration: `${AUTO_START_MS}ms` }} />
            )}
        </div>
    );
}
