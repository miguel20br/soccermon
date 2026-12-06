import { type CSSProperties, Fragment, type ReactNode } from 'react';
import { CUP_STAGES } from '../../engine/cup';
import { viewInstance } from '../../engine/instance';
import type { MatchResult } from '../../engine/runners/batch-runner';
import type { TeamSetup } from '../../engine/state';
import { clubName, cupStageName } from '../../i18n';
import { useT } from '../../i18n/react';
import type { RunState } from '../../store/game-store';
import { cupLength, groupTable, isFinalStage, isGroupStage, isLong, jogoPays, longWinGain } from '../../store/long-cup';
import { rivalColor } from '../../store/profile';
import { useCascade } from '../kit/Cascade';
import { portraitSrc } from '../portrait';
import { useClubColor } from '../profile/club';
import { neonOn } from '../tema';
import { CountUp } from './CountUp';
import { LeaderQuote } from './LeaderQuote';
import { HudIcon, WantedStars } from './MatchHud';
import { PmdSprite, useRowScale } from './PmdSprite';
import { cardSprite } from './PokeCard';

/** Linha de número do topo do resultado (seu time x rival). */
export interface HeroStat {
    label: string;
    home: number;
    away: number;
    fmt?: (v: number) => string;
}

/** Espera do placar rolar antes da 1ª linha, e o intervalo entre as linhas seguintes (ms). */
const FIRST_LINE_MS = 450;
const LINE_MS = 150;

const hex = (n: number) => `#${n.toString(16).padStart(6, '0')}`;
const CONFETTI_COLORS = ['#ffd447', '#e8423f', '#3a8ee6', '#7dff8a', '#ff8fc8', '#ffffff'];

/** Confete caindo uma vez (vitória e título). Posições fixas por índice: nada de aleatório a cada render. */
export function Confetti({ count }: { count: number }) {
    return (
        <div className="rh-confetti" aria-hidden>
            {Array.from({ length: count }, (_, i) => {
                const style = {
                    '--x': `${(i * 37) % 100}%`,
                    '--d': `${(i % 9) * 0.12}s`,
                    '--t': `${2.4 + (i % 5) * 0.35}s`,
                    '--r': `${(i * 53) % 360}deg`,
                    '--c': CONFETTI_COLORS[i % CONFETTI_COLORS.length],
                } as CSSProperties;
                // biome-ignore lint/suspicious/noArrayIndexKey: confete fixo, sem identidade
                return <i key={i} style={style} />;
            })}
        </div>
    );
}

/**
 * Topo da tela de resultado: título grande (VITÓRIA / CAMPEÕES / FIM DA LINHA), placar com os dois times,
 * o seu time comemorando (o craque com estrela), o caminho da copa e quem vem pela frente.
 */
/** Rota: o ₽ que a vitória acabou de render (fora da Rota, no título ou fora no grupo: null). */
export function rotaGain(run: RunState, match: Pick<MatchResult, 'score' | 'winner'>) {
    const groupOut = isLong(run) && run.status === 'eliminated' && isGroupStage(run.stage);
    return isLong(run) && match.winner === 0 && run.status !== 'champion' && !groupOut
        ? longWinGain(match.score, run.sponsors, jogoPays(run), run.results.at(-1)?.bonus)
        : null;
}

/** As partes do ₽ da vitória ("Vitória +5 · Gols +3"). */
export const gainParts = (gain: NonNullable<ReturnType<typeof rotaGain>>, t: ReturnType<typeof useT>['t']) =>
    (['win', 'goals', 'clean', 'bonus', 'prize', 'rocket'] as const).flatMap((k) =>
        gain[k] > 0 ? [`${t(`shop.earned.${k}`)} +${gain[k]}`] : [],
    );

/** Eliminado: o time desmaia (PMD Faint; quem não tem, deita pra dormir). */
const FAINT: ('Faint' | 'Sleep')[] = ['Faint', 'Sleep'];

export function ResultHero({
    run,
    match,
    opponent,
    names,
    mvpUid,
    stats = [],
    actions,
    links,
    foul,
    duel,
    gainCounted = false,
}: {
    /** O ₽ da vitória da Rota já passou na contagem do fim (MatchCount): aqui não repete (ADR 0010). */
    gainCounted?: boolean;
    /** Duelo: sem copa (nem caminho, nem próximo rival); o título, o lado e as cores vêm daqui. */
    duel?: { side: 0 | 1; stage: string; title: string; sub: string; colors: [number, number] };
    run?: RunState;
    match: MatchResult;
    opponent: TeamSetup;
    names: [string, string];
    /** Craque do seu time na partida. */
    mvpUid: string | null;
    /** Números que entram linha a linha depois do placar. */
    stats?: HeroStat[];
    actions: ReactNode;
    /** Secundários pequenos colados no placar (Melhores momentos, Ver a chave): o gordo fica sozinho no polegar. */
    links?: ReactNode;
    /** Cartão da Rota (amarelo/vermelho): a notícia da derrota fica logo abaixo do placar, antes da fala e das estatísticas. */
    foul?: ReactNode;
}) {
    // a cascata do kit (cara-de-jogo.md, peça 3): placar rola, as linhas entram a cada 150 ms (o tom subindo) e o
    // craque vem por último, com batida. Um toque em qualquer lugar do bloco mostra tudo na hora.
    const lines = stats.length + 1;
    const c = useCascade([FIRST_LINE_MS, ...Array.from({ length: lines - 1 }, () => LINE_MS)]);
    const step = c.step;
    const done = c.skipped;
    const finish = c.skip;
    const mvpOn = step >= lines;
    const side = duel?.side ?? 0;
    const won = match.winner === side;
    const { t, tn, d } = useT();
    const champion = run?.status === 'champion';
    // Rota Índigo: acabou o grupo fora dos 2 primeiros (ganhando ou perdendo a última rodada): a Final não vem
    const groupOut = !!run && isLong(run) && run.status === 'eliminated' && isGroupStage(run.stage);
    const mood = champion ? 'champ' : won && !groupOut ? 'win' : 'loss';
    // Rota Índigo: perder com o cartão amarelo (volta pro mapa) ou no grupo não é o fim da linha
    const alive = !won && (run?.status === 'map' || run?.status === 'group');
    // Noite Neon (ui/tema.ts): o fim de jogo vira tela de missão (MISSÃO CUMPRIDA / PERDEU); o título da copa sai.
    // Empate (Duelo) e vitória que não leva à Final (fora no grupo da Rota) ficam com o título de sempre
    const gta = neonOn && mood !== 'champ' && match.winner !== null && !(groupOut && won);
    const title = gta
        ? t(mood === 'win' ? 'result.hero.gtaWin' : 'result.hero.gtaLoss')
        : (duel?.title ??
          (champion
              ? t('result.hero.champions')
              : groupOut
                ? t('longCup.groupOut')
                : won
                  ? t('result.hero.win')
                  : alive
                    ? t('result.hero.lossAlive')
                    : run && isLong(run) && run.status === 'eliminated'
                      ? // Rota: a Final perdida é VICE; o segundo amarelo é o vermelho (não "fim da linha" nos dois)
                        t(isFinalStage(run) ? 'longCup.runnerUpTitle' : 'longCup.redCardTitle')
                      : t('result.hero.loss')));
    const sub =
        duel?.sub ??
        (!run
            ? ''
            : champion
              ? t(isLong(run) ? 'result.hero.cupWonRota' : 'result.hero.cupWon')
              : isLong(run)
                ? // Copa longa: "Partida 3 de 8", o cartão amarelo ou o fim
                  // amarelo: a regra fica no cartão que cai logo embaixo
                  groupOut
                    ? t('longCup.groupOutLine', { n: groupTable(run, 0).findIndex((r) => r.you) + 1 })
                    : won || run.status === 'map'
                      ? cupStageName(run, run.stage)
                      : run.status === 'group'
                        ? t('longCup.groupLossLine')
                        : isFinalStage(run)
                          ? t('longCup.runnerUpLine')
                          : t('longCup.outHero', { n: run.stage + 1, total: cupLength(run) })
                : won
                  ? d.common.stageWon[run.stage]
                  : run.stage === CUP_STAGES.length - 1
                    ? t('result.hero.runnerUp')
                    : t('result.hero.eliminated', { stage: d.common.stageIn[run.stage] ?? '' }));
    // a copa segue (a barra da copa está em cima com a fase): "Oitavas de final vencidas" / "Partida 3 de 8" repetiam
    const barShown = !!run && !duel && run.status !== 'eliminated' && run.status !== 'champion';
    const subRepeats =
        sub === (duel ? duel.stage : run && champion ? cupStageName(run, run.stage) : null) ||
        (barShown && !!run && (sub === cupStageName(run, run.stage) || sub === d.common.stageWon[run.stage]));
    // Rota: o ₽ que a vitória acabou de render (o mapa só mostra o total); contado no fim (MatchCount), não repete
    const gain = run && !duel && !gainCounted ? rotaGain(run, match) : null;
    const parts = gain ? gainParts(gain, t) : [];
    // Noite Neon: como no placar da partida, uma estrela por gol de vantagem, até 5
    const margin = match.score[side] - match.score[1 - side];
    const stars = neonOn ? Math.max(0, Math.min(5, margin)) : 0;
    const squad = match.finalRoster.filter((p) => p.team === side);
    // eliminado: o capitão aparece com lágrima (retrato PMD Teary-Eyed; sem ele, triste ou chorando)
    const sadCaptain =
        run?.status === 'eliminated' ? run.picks.find((p) => p.uid === run.captainUid)?.speciesId : undefined;
    // o time desmaiado numa escala só (a maior até 2x em que todos cabem nos 72 px da fileira)
    const faintK = useRowScale(sadCaptain ? squad.map((p) => p.speciesId) : [], FAINT, 72, 2);
    const next = run && won && !champion && !groupOut ? run.opponents[run.stage + 1] : null;
    // seu time na cor do clube (Perfil); o rival no uniforme reserva se as cores baterem
    const homeColor = useClubColor();
    const style = (
        duel
            ? { '--home': hex(duel.colors[0]), '--away': hex(duel.colors[1]) }
            : { '--home': hex(homeColor), '--away': hex(rivalColor(homeColor, opponent.color)) }
    ) as CSSProperties;

    return (
        // biome-ignore lint/a11y/useKeyWithClickEvents: toque pra pular a contagem; o teclado chega aos botões, que também completam
        <section
            className={`panel rh rh-${mood}${gta ? ' rh-gta' : ''}`}
            style={style}
            aria-label={t('result.hero.aria')}
            onClick={finish}
        >
            {mood !== 'loss' && <Confetti count={mood === 'champ' ? 60 : 36} />}
            {/* copa: a fase está na barra da copa (e no Eliminado, na linha de baixo); a etiqueta fica no Duelo e no título */}
            {(duel || champion) && (
                <div className="rh-stage bc-tag">{duel ? duel.stage : run ? cupStageName(run, run.stage) : ''}</div>
            )}
            {sadCaptain && (
                <img
                    className="rh-sad pixel"
                    src={portraitSrc(sadCaptain, ['teary', 'sad', 'crying'])}
                    alt=""
                    width="40"
                    height="40"
                />
            )}
            <h1 className="rh-title" aria-label={title}>
                {/* letra por letra (cada uma cai na sua vez), mas a linha só quebra entre palavras: "CARTÃO VERMELH / O" */}
                {title.split(' ').map((word, w, words) => {
                    const from = words.slice(0, w).join(' ').length + (w ? 1 : 0);
                    return (
                        // biome-ignore lint/suspicious/noArrayIndexKey: palavras do título
                        <Fragment key={w}>
                            {w > 0 && ' '}
                            <span className="rh-word">
                                {[...word].map((ch, i) => (
                                    // biome-ignore lint/suspicious/noArrayIndexKey: letras do título
                                    <span key={i} style={{ '--i': from + i } as CSSProperties}>
                                        {ch}
                                    </span>
                                ))}
                            </span>
                        </Fragment>
                    );
                })}
            </h1>
            {gta && mood === 'win' && <div className="rh-respect">{t('result.hero.gtaRespect')}</div>}
            {/* não repete a fase que a etiqueta ou a barra da copa já dizem */}
            {!subRepeats && <div className="rh-sub">{sub}</div>}

            <div className="rh-score">
                <div className="rh-team home">
                    <i />
                    <span>{names[0]}</span>
                </div>
                <b className={match.score[0] > match.score[1] ? 'lead' : ''}>
                    <CountUp from={0} to={match.score[0]} skip={done} />
                </b>
                <span className="rh-x">x</span>
                <b className={match.score[1] > match.score[0] ? 'lead' : ''}>
                    <CountUp from={0} to={match.score[1]} skip={done} />
                </b>
                <div className="rh-team away">
                    <span>{names[1]}</span>
                    <i />
                </div>
            </div>
            {match.shootout && (
                <div className="rh-pens">{t('result.hero.pens', { a: match.shootout[0], b: match.shootout[1] })}</div>
            )}
            {stars > 0 && <WantedStars n={stars} className="rh-wanted" label={tn('result.hero.wanted', stars)} />}
            {links}

            {gain && (
                <div className="rh-gain">
                    <b>+{t('shop.money', { n: gain.total })}</b>
                    <small>{parts.join(' · ')}</small>
                </div>
            )}
            {foul}

            {run && !duel && (
                <LeaderQuote club={opponent.name} won={won} color={hex(rivalColor(homeColor, opponent.color))} />
            )}

            {stats.length > 0 && (
                <div className="rh-stats">
                    {stats.map((s, i) => {
                        const on = step > i;
                        const f = s.fmt ?? String;
                        return (
                            <div key={s.label} className={`rh-stat${on ? ' on' : ''}`}>
                                <b>{on ? <CountUp from={0} to={s.home} format={f} skip={done} /> : f(s.home)}</b>
                                <span>{s.label}</span>
                                <b>{on ? <CountUp from={0} to={s.away} format={f} skip={done} /> : f(s.away)}</b>
                            </div>
                        );
                    })}
                </div>
            )}

            <div className="rh-squad">
                {squad.map((p, i) => (
                    <div
                        key={p.uid}
                        className={`rh-mon${p.uid === mvpUid ? ` mvp${mvpOn ? ' mvp-on' : ''}` : ''}`}
                        style={{ '--i': i } as CSSProperties}
                    >
                        {p.uid === mvpUid && mvpOn && (
                            <span className="rh-star">
                                <HudIcon kind="max" />
                                {t('result.hero.star')}
                            </span>
                        )}
                        {sadCaptain ? (
                            // eliminado: o time desmaia (PMD Faint; quem não tem, deita pra dormir)
                            <span role="img" aria-label={p.name}>
                                {faintK !== undefined && (
                                    <PmdSprite
                                        id={p.speciesId}
                                        shiny={p.shiny}
                                        anim={FAINT}
                                        scale={faintK}
                                        fit={72}
                                        className="rh-faint"
                                        fallback={
                                            <img
                                                className="pixel"
                                                src={cardSprite({ speciesId: p.speciesId, shiny: p.shiny })}
                                                alt=""
                                            />
                                        }
                                    />
                                )}
                            </span>
                        ) : (
                            <img
                                className="pixel"
                                src={cardSprite({ speciesId: p.speciesId, shiny: p.shiny })}
                                alt={p.name}
                            />
                        )}
                    </div>
                ))}
            </div>

            {run && next && (
                <div className="rh-next">
                    <span className="muted">{t('result.hero.next', { stage: cupStageName(run, run.stage + 1) })}</span>
                    <b>{clubName(next.name)}</b>
                    <div className="rh-next-squad">
                        {next.lineup.map((p) => (
                            <img key={p.uid} className="pixel" src={cardSprite(p)} alt={viewInstance(p).displayName} />
                        ))}
                    </div>
                </div>
            )}

            <div className="rh-actions">{actions}</div>
        </section>
    );
}
