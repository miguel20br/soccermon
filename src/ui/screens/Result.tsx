import { type ReactNode, useEffect, useState } from 'react';
import { track } from '../../analytics/track';
import type { Position } from '../../engine/attributes';
import { relampagoBracket } from '../../engine/bracket';
import { species } from '../../engine/data';
import {
    dangerByPeriod,
    leaders,
    playerLines,
    possessionByPeriod,
    shotMap,
    teamTotals,
} from '../../engine/match-stats';
import { matchMvp } from '../../engine/mvp';
import type { MatchResult } from '../../engine/runners/batch-runner';
import { specialBonus } from '../../engine/specials';
import { clubName, secretText } from '../../i18n';
import { useT } from '../../i18n/react';
import { dailyNumber } from '../../store/daily';
import { lineupPosition, useGame } from '../../store/game-store';
import { cupLength, foulOf, isLong, nextCupMode, rematchFirst } from '../../store/long-cup';
import { rivalColor } from '../../store/profile';
import { lineupFact } from '../coach-tips';
import { Bracket, bracketRivals, bracketYou } from '../components/Bracket';
import { ChampionView } from '../components/ChampionView';
import { CupGains } from '../components/CupGains';
import { foldOpenByDefault } from '../components/Fold';
import { FoulCard } from '../components/FoulCard';
import { FutCard } from '../components/FutCard';
import { LeaderQuote } from '../components/LeaderQuote';
import { HudIcon, type HudIconKind } from '../components/MatchHud';
import { CupGoalCard, MomentsButton } from '../components/Moments';
import { cardSprite } from '../components/PokeCard';
import { type HeroStat, ResultHero } from '../components/ResultHero';
import { feedback } from '../feedback';
import { Tip, tipSeq } from '../help/Tip';
import { Sheet } from '../kit/Sheet';
import { Stage } from '../kit/Stage';
import { Toast } from '../kit/Toast';
import { FEEDBACK_URL } from '../links';
import { useClubColor } from '../profile/club';
import { editionLabel } from '../rarity';
import { shareDaily, shareRun } from '../share';
import { type CardFormat, downloadBlob, shareCardBlob } from '../share-card';
import { CupStats } from '../stats/CupStats';
import { PlayerTable } from '../stats/PlayerTable';
import {
    awayC,
    CompareRows,
    DangerChart,
    homeC,
    leaderTitle,
    leaderValue,
    PossessionChart,
    ShotMapChart,
    TeamLegend,
} from '../stats/StatsCharts';
import { useHeldPair } from '../use-held';

type Tab = 'times' | 'jogadores' | 'graficos' | 'copa';
/** Abas (o rótulo vem do dicionário: result.tabs). */
const TABS: Tab[] = ['times', 'jogadores', 'graficos', 'copa'];
const TAB_ICON: Record<Tab, HudIconKind> = { times: 'team', jogadores: 'players', graficos: 'chart', copa: 'cup' };
type Part = 'destaques' | 'stats';
const PARTS: Part[] = ['destaques', 'stats'];
const PART_ICON: Record<Part, HudIconKind> = { destaques: 'max', stats: 'chart' };
const pctOf = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);

/** "Sinergia descoberta: X": as secretas que apareceram pela 1ª vez na partida que acabou (secret-links.ts). */
export function SecretFound() {
    const fresh = useGame((s) => s.combosFresh);
    const { t, lang } = useT();
    if (!fresh.length) return null;
    return (
        <div className="res-secret" role="status">
            {fresh.map((id) => (
                <span key={id} className="link-chip secret-chip known" data-secret={id}>
                    <HudIcon kind="max" /> {t('common.secretUi.found', { name: secretText(id, lang).name })}
                </span>
            ))}
        </div>
    );
}

/** Copa em que o som de eliminado já tocou (voltar pro resultado não toca de novo). */
let sadSeed: string | null = null;

export function Result() {
    const { run: liveRun, match: liveMatch, advance, newRun, go } = useGame();
    const held = useHeldPair(liveRun, liveMatch);
    const run = held?.run;
    const match = held?.match;
    const { t } = useT();
    const [shared, setShared] = useState<{ text: string; ok: boolean } | null>(null);
    // o que sai da tela pra uma sheet: a chave
    const [sheet, setSheet] = useState<'bracket' | null>(null);
    const clubColor = useClubColor();
    // card do título pronto antes do toque: o menu de compartilhar exige o gesto recente do jogador
    const [card, setCard] = useState<Blob | null>(null);
    useEffect(() => {
        setCard(null);
        if (run?.status !== 'champion') return;
        let live = true;
        shareCardBlob(run, 'story', clubColor).then(
            (b) => live && setCard(b),
            () => {}, // sem imagem, o Compartilhar segue só com o texto
        );
        return () => {
            live = false;
        };
    }, [run, clubColor]);
    // caiu: o som de perder (o mesmo de abandonar e sair), uma vez por copa
    useEffect(() => {
        if (run?.status !== 'eliminated' || sadSeed === run.seed) return;
        sadSeed = run.seed;
        feedback('leave');
    }, [run?.status, run?.seed]);
    if (!run || !match) return null;
    // fim da copa: abre direto no resumo da copa
    const tab: Tab = ['eliminated', 'champion'].includes(run.status) ? 'copa' : 'times';
    const opponent = run.opponents[run.stage];
    const names: [string, string] = [run.teamName, clubName(opponent.name)];

    // o craque do seu time é o mesmo critério da carta Destaque (matchMvp), não só a maior nota
    const ourStar = matchMvp(match, 0);
    const stageResult = run.results.find((r) => r.stage === run.stage);
    const destaque = stageResult?.destaqueUid ? run.picks.find((p) => p.uid === stageResult.destaqueUid) : null;
    // quem evoluiu no meio da partida (o run já guarda a forma nova)
    const evolutions = match.events.flatMap((e) => {
        if (e.type !== 'evolve' || e.team !== 0) return [];
        const inst = run.picks.find((p) => p.uid === e.uid);
        return inst ? [{ inst, from: e.from }] : [];
    });

    const champion = run.status === 'champion';
    const eliminated = run.status === 'eliminated';
    // os detalhes da partida (destaques, carta Destaque, gols, estatísticas): embaixo do palco, rolando (sem botão)
    const details = (
        <MatchDetails
            match={match}
            names={names}
            initialTab={tab}
            cupTab={<CupStats results={run.results} mode={run.mode} />}
            goalsExtra={<GoalsExtra run={run} evolutions={evolutions} destaque={destaque} />}
            openPart
        />
    );
    const share = async () => {
        const res = await shareRun(run, card);
        track('share', { kind: card ? 'image' : 'text', result: res, champion });
        setShared({
            text:
                res === 'copied' ? t('result.copied') : res === 'shared' ? t('result.shared') : t('result.shareFailed'),
            ok: res === 'copied' || res === 'shared',
        });
        // aviso em pílula que some sozinho (antes ficava como texto cinza para sempre)
        window.setTimeout(() => setShared(null), 2200);
    };
    // Copa do Dia: o Compartilhar estilo Wordle (número do dia, quadradinhos e link) é a ação gorda do fim
    const dailyEnd = !!run.daily && (eliminated || champion);
    // caiu perto: "Revanche" é a ação gorda e "Nova copa" vira o link do lado (o mesmo arranjo da Copa do Dia)
    const revenge = eliminated && rematchFirst(run);
    const shareDay = async () => {
        const g = useGame.getState();
        const entry = g.daily.find((e) => e.day === run.daily);
        if (!entry) return;
        const res = await shareDaily(entry, g.daily, 'resultado');
        setShared({
            text:
                res === 'copied' ? t('result.copied') : res === 'shared' ? t('result.shared') : t('result.shareFailed'),
            ok: res !== 'failed',
        });
        window.setTimeout(() => setShared(null), 2200);
    };
    const download = async (format: CardFormat) => {
        const blob = await shareCardBlob(run, format, clubColor);
        downloadBlob(blob, `soccermon-${format === 'story' ? '9x16' : '1x1'}.png`);
        track('share', { kind: `download-${format}`, result: 'shared', champion });
    };

    const foul = foulOf(run);

    // fim da copa: Melhores momentos e Compartilhar (ou o ranking da Copa do Dia) lado a lado
    const icons = (
        <>
            <MomentsButton run={run} match={match} />
            {(eliminated || champion) &&
                (run.daily ? (
                    // Copa do Dia: o ranking e o compartilhar (estilo Wordle) ficam na tela do dia
                    <button type="button" className="btn outline" onClick={() => go('daily')}>
                        {t('liga.daily.rankingTitle')}
                    </button>
                ) : (
                    <button type="button" className="btn outline" onClick={share}>
                        <HudIcon kind="upload" /> {t('result.share')}
                    </button>
                ))}
        </>
    );
    const thumb = (
        // fim da copa: "Nova copa" em 1 toque na barra do polegar, "Voltar ao início" fantasma do lado (o mesmo nome da partida e do Duelo)
        <div className={`bc-thumbbar${dailyEnd || revenge ? ' res-daily-bar' : ''}`}>
            {revenge ? (
                <>
                    <button type="button" className="btn ghost res-home" onClick={advance}>
                        {t('common.ui.backHome')}
                    </button>
                    <button
                        type="button"
                        className="btn primary big"
                        data-testid="rematch"
                        onClick={() => useGame.getState().rematch()}
                    >
                        {t('result.rematchBig')}
                        <HudIcon kind="next" />
                    </button>
                    <button
                        type="button"
                        className="link-btn res-newcup"
                        onClick={() => newRun(run.teamName, undefined, undefined, nextCupMode(run))}
                    >
                        {t('result.newCup')}
                        <HudIcon kind="next" />
                    </button>
                </>
            ) : dailyEnd ? (
                <>
                    <button type="button" className="btn ghost res-home" onClick={advance}>
                        {t('common.ui.backHome')}
                    </button>
                    <button
                        type="button"
                        className="btn primary big daily-share-btn"
                        data-testid="daily-share"
                        onClick={shareDay}
                    >
                        <HudIcon kind="upload" />
                        {t('liga.daily.shareN', { n: dailyNumber(run.daily!) })}
                    </button>
                    {/* "Nova copa" continua a 1 toque, como link: o gordo da barra é o Compartilhar */}
                    <button
                        type="button"
                        className="link-btn res-newcup"
                        data-testid="daily-new-cup"
                        onClick={() => newRun(run.teamName, undefined, undefined, nextCupMode(run))}
                    >
                        {t('result.newCup')}
                        <HudIcon kind="next" />
                    </button>
                </>
            ) : eliminated || champion ? (
                <>
                    <button type="button" className="btn ghost res-home" onClick={advance}>
                        {t('common.ui.backHome')}
                    </button>
                    <button
                        type="button"
                        className="btn primary big"
                        onClick={() => newRun(run.teamName, undefined, undefined, nextCupMode(run))}
                    >
                        {t('result.newCup')}
                        <HudIcon kind="next" />
                    </button>
                </>
            ) : (
                <button type="button" className="btn confirm big" onClick={advance}>
                    {run.status === 'map'
                        ? t('longCup.backToMap')
                        : run.status === 'group'
                          ? t('longCup.backToGroup')
                          : t('result.chooseReward')}
                    <HudIcon kind="next" />
                </button>
            )}
        </div>
    );
    // o resto do fim da copa: baixar o card do título e dar feedback (embaixo dos detalhes)
    const extra = (
        <>
            {champion && (
                <div className="row" style={{ justifyContent: 'center', alignItems: 'center' }}>
                    <span className="muted">{t('result.card.download')}</span>
                    <button type="button" className="btn ghost small" onClick={() => download('story')}>
                        {t('result.card.story')}
                    </button>
                    <button type="button" className="btn ghost small" onClick={() => download('square')}>
                        {t('result.card.square')}
                    </button>
                </div>
            )}
            {(eliminated || champion) && (
                <div className="row" style={{ justifyContent: 'center' }}>
                    <a
                        className="btn ghost small"
                        href={FEEDBACK_URL}
                        target="_blank"
                        rel="noopener"
                        style={{ color: 'inherit', textDecoration: 'none' }}
                    >
                        {t('result.feedback')}
                    </a>
                </div>
            )}
        </>
    );
    const bracket = run.status === 'reward' && !isLong(run);
    // o palco do resultado (cara-de-jogo.md): placar, fala e a ação gorda no polegar; Melhores momentos e Ver a chave
    // viram links pequenos colados no placar. O resto (destaques, carta Destaque, evoluções, gols) vem rolando
    const links = (
        <div className="res-icons rh-links">
            {icons}
            {bracket && (
                <button type="button" className="btn ghost" aria-haspopup="dialog" onClick={() => setSheet('bracket')}>
                    <HudIcon kind="cup" /> {t('bracket.show')}
                </button>
            )}
        </div>
    );
    const actions = (
        <>
            <SecretFound />
            {eliminated && <NearMiss run={run} />}
            {thumb}
        </>
    );
    const toast = shared && <Toast tone={shared.ok ? 'ok' : 'bad'}>{shared.text}</Toast>;

    if (champion)
        return (
            <>
                <ChampionView
                    run={run}
                    icons={icons}
                    thumb={thumb}
                    goal={<CupGoalCard run={run} match={match} />}
                    extra={
                        <>
                            <SecretFound />
                            {run.champ?.utBridge && (
                                <p className="res-ut-bridge">
                                    <HudIcon kind="bag" />
                                    {t('result.utBridge')}
                                </p>
                            )}
                            <LeaderQuote
                                club={opponent.name}
                                won
                                color={`#${rivalColor(clubColor, opponent.color).toString(16).padStart(6, '0')}`}
                            />
                            <h2 className="champ-h champ-final-h">{t('result.finalDetails')}</h2>
                            {details}
                            {extra}
                        </>
                    }
                />
                {toast}
            </>
        );

    return (
        <>
            {toast}
            <Stage className="result-stage k-stage-rola">
                <ResultHero
                    run={run}
                    match={match}
                    opponent={opponent}
                    names={names}
                    mvpUid={ourStar?.uid ?? null}
                    foul={foul && <FoulCard kind={foul} remaining={cupLength(run) - run.results.length} />}
                    actions={actions}
                    links={links}
                />
            </Stage>
            <section className="res-more" aria-label={t('result.champ.statsBtn')}>
                {eliminated && <CupGains run={run} />}
                {/* o gol da copa saiu da fileira de botões (pesava mais que o Nova copa) e fica no relato, rolando */}
                {eliminated && <CupGoalCard run={run} match={match} />}
                {details}
                {extra}
                {/* a dica no fim da página, não entre o placar e o botão; na 1ª vitória quem fala é a da Recompensa
                    (uma dica por sequência Resultado → Recompensa → Mercado) */}
                {(run.results.length > 1 || run.status !== 'reward') && (
                    <Tip id="result-dex" seq={tipSeq(run)}>
                        {t('result.dexTip')}
                    </Tip>
                )}
            </section>
            {/* Copa Relâmpago: venceu, você sobe na chave (a fase nova entra com brilho) */}
            <Sheet open={sheet === 'bracket'} onClose={() => setSheet(null)} title={t('bracket.show')}>
                {bracket && (
                    <Bracket
                        rounds={relampagoBracket(
                            run.seed,
                            bracketYou(run.teamName, clubColor, run.picks, run.captainUid),
                            bracketRivals(run.opponents),
                            run.results,
                        )}
                        current={run.stage + 1}
                        fresh
                    />
                )}
            </Sheet>
        </>
    );
}

/** Evoluções e a carta Destaque da partida (embaixo dos gols, nos detalhes). */
function GoalsExtra({
    run,
    evolutions,
    destaque,
}: {
    run: NonNullable<ReturnType<typeof useGame.getState>['run']>;
    evolutions: { inst: NonNullable<ReturnType<typeof useGame.getState>['run']>['picks'][number]; from: number }[];
    destaque: NonNullable<ReturnType<typeof useGame.getState>['run']>['picks'][number] | null | undefined;
}) {
    const { t } = useT();
    // quem evoluiu e virou Destaque aparece uma vez só: na caixa do Destaque, com a linha da evolução
    const destaqueEvo = destaque ? evolutions.find((e) => e.inst.uid === destaque.uid) : undefined;
    const evolved = destaqueEvo ? evolutions.filter((e) => e !== destaqueEvo) : evolutions;
    return (
        <>
            {evolved.length > 0 && (
                <div className="destaque-box">
                    <h2>{evolved.length > 1 ? t('result.evolvedMany') : t('result.evolvedOne')}</h2>
                    <p className="tactic-desc">{t('result.evolvedNote')}</p>
                    <div className="row" style={{ flexWrap: 'wrap', justifyContent: 'center' }}>
                        {evolved.map(({ inst, from }) => (
                            <div key={inst.uid} className="evolved-card">
                                <span className="muted">
                                    {species(from).name} → {species(inst.speciesId).name}
                                </span>
                                <FutCard inst={inst} size="sm" position={lineupPosition(run, inst.uid)} />
                            </div>
                        ))}
                    </div>
                </div>
            )}
            {destaque && (
                <div className="destaque-box">
                    <h2>
                        {destaque.special?.kind === 'icone' || destaque.special?.kind === 'evento'
                            ? t('result.mvpTitle', {
                                  ed: editionLabel(destaque.special.kind),
                                  n: destaque.special.level ?? 1,
                              })
                            : (destaque.special?.level ?? 1) > 1
                              ? t('result.destaqueLevelTitle', { n: destaque.special?.level ?? 1 })
                              : t('result.destaqueTitle')}
                    </h2>
                    <p className="tactic-desc">
                        {destaque.special?.kind === 'icone' || destaque.special?.kind === 'evento'
                            ? t('result.mvpText', {
                                  name: destaque.nickname ?? species(destaque.speciesId).name,
                                  bonus: specialBonus(destaque),
                              })
                            : (destaque.special?.level ?? 1) > 1
                              ? t('result.destaqueLevelText', {
                                    name: destaque.nickname ?? species(destaque.speciesId).name,
                                    bonus: specialBonus(destaque),
                                })
                              : t('result.destaqueText', {
                                    name: destaque.nickname ?? species(destaque.speciesId).name,
                                    bonus: specialBonus(destaque),
                                })}
                    </p>
                    {destaqueEvo && (
                        <span className="muted">
                            {species(destaqueEvo.from).name} → {species(destaque.speciesId).name} ·{' '}
                            {t('result.evolvedNote')}
                        </span>
                    )}
                    <FutCard inst={destaque} size="sm" position={lineupPosition(run, destaque.uid)} />
                </div>
            )}
        </>
    );
}

/** Eliminado: uma linha do quanto faltou (pênaltis, 1 gol, mais), antes do "Nova copa". */
function NearMiss({ run }: { run: NonNullable<ReturnType<typeof useGame.getState>['run']> }) {
    const { t, d } = useT();
    const rematch = useGame((g) => g.rematch);
    const last = run.results.at(-1);
    if (!last || last.won) return null;
    const n = last.score[1] - last.score[0];
    const byId = new Map(run.picks.map((p) => [p.uid, p]));
    const squad = (uids: string[]) => uids.flatMap((u) => byId.get(u) ?? []);
    const f = lineupFact(squad(run.lineup), squad(run.bench), run.formation);
    const pos = (r: Position) => d.common.pos[r];
    return (
        <>
            <p className="near-miss">
                {last.shootout
                    ? t('result.nearMiss.pens')
                    : n <= 1
                      ? t('result.nearMiss.one')
                      : t('result.nearMiss.more', { n })}
            </p>
            {f && (
                <p className="near-miss lineup-fact" data-testid="lineup-fact">
                    {f.kind === 'bench'
                        ? t('result.lineupFact.bench', {
                              role: pos(f.role),
                              rating: f.rating,
                              bench: f.bench,
                              benchRating: f.benchRating,
                          })
                        : t('result.lineupFact.off', {
                              name: f.name,
                              role: pos(f.role),
                              rating: f.rating,
                              best: pos(f.best),
                              bestRating: f.bestRating,
                          })}
                </p>
            )}
            {/* revanche: botão secundário, só na Copa normal (Copa do Dia e Rota não têm); caiu perto, ela já é o
                botão gordo da barra (rematchFirst) */}
            {!run.daily && !run.mode && !rematchFirst(run) && (
                <div className="near-miss-actions">
                    <button type="button" className="link-btn" data-testid="rematch" onClick={() => rematch()}>
                        {t('result.rematch')}
                    </button>
                </div>
            )}
        </>
    );
}

/** As 3 linhas do topo do resultado (posse, chutes e golpes), copa e duelo. */
export function heroStats(match: MatchResult, t: ReturnType<typeof useT>['t']): HeroStat[] {
    const lines = playerLines(match);
    const totals = [teamTotals(lines, 0), teamTotals(lines, 1)] as const;
    return [
        {
            label: t('result.rows.possession'),
            home: Math.round(match.possession[0] * 100),
            away: Math.round(match.possession[1] * 100),
            fmt: (v) => `${v}%`,
        },
        { label: t('result.rows.shots'), home: totals[0].shots, away: totals[1].shots },
        { label: t('result.rows.moves'), home: totals[0].movesUsed, away: totals[1].movesUsed },
    ];
}

/**
 * Detalhes da partida (destaques, gols, craque e as abas de estatística): os mesmos na copa e no duelo. O que é só
 * da copa (evoluções, carta Destaque, aba da copa) entra por `goalsExtra` e `cupTab`.
 */
export function MatchDetails({
    match,
    names,
    goalsExtra,
    cupTab,
    initialTab = 'times',
    side = 0,
    openPart = false,
}: {
    /** Já abre na pasta Destaques (no Resultado: quem virou Destaque aparece rolando, sem tocar). */
    openPart?: boolean;
    match: MatchResult;
    names: [string, string];
    /** Seu lado (no duelo o convidado é o 1): a lista "O rival evoluiu" é do outro. */
    side?: 0 | 1;
    goalsExtra?: ReactNode;
    cupTab?: ReactNode;
    initialTab?: Tab;
}) {
    const { t, tn, d } = useT();
    const [tab, setTab] = useState<Tab>(initialTab);
    // as duas pastas (destaques, estatísticas): no PC abre a 1ª; no celular em pé começa fechada (tocar na aberta fecha)
    const [part, setPart] = useState<Part | null>(() => (openPart || foldOpenByDefault() ? 'destaques' : null));
    const mvp = matchMvp(match);
    const goals = match.events.filter((e) => e.type === 'goal');
    // evoluções do rival: lembrete pra quem não viu na quadra
    const rivalEvos = match.events.flatMap((e) => (e.type === 'evolve' && e.team !== side ? [e] : []));
    const nameAt = (idx: number, tick: number) => {
        // a vaga pode ter tido mais de uma troca: vale a última antes do lance
        const sub = match.events.filter((e) => e.type === 'sub' && e.outIdx === idx && e.tick <= tick).at(-1);
        return sub && sub.type === 'sub' ? sub.in : match.roster[idx].name;
    };

    // estatísticas detalhadas (src/ui/stats/match-stats.ts)
    const lines = playerLines(match);
    const totals = [teamTotals(lines, 0), teamTotals(lines, 1)] as const;
    const danger = dangerByPeriod(match);
    const leaderList = leaders(lines);

    return (
        <div className="res-folder">
            <div className="k-tabs res-parts" role="tablist">
                {PARTS.map((id) => (
                    <button
                        key={id}
                        type="button"
                        role="tab"
                        id={`res-part-${id}`}
                        aria-selected={part === id}
                        aria-controls={`res-pane-${id}`}
                        onClick={() => setPart(part === id ? null : id)}
                    >
                        <HudIcon kind={PART_ICON[id]} />
                        <span>{t(id === 'destaques' ? 'result.foldHighlights' : 'result.foldStats')}</span>
                    </button>
                ))}
            </div>
            {part === 'destaques' && (
                <div
                    className="two-col k-pane"
                    role="tabpanel"
                    id="res-pane-destaques"
                    aria-labelledby="res-part-destaques"
                >
                    <div className="panel">
                        <h2>{t('result.highlights')}</h2>
                        <div className="st-leaders">
                            {/* o craque da partida numa linha só, no lugar da "Melhor nota" (antes eram duas e mais um
                                bloco embaixo dos gols) */}
                            {mvp && (
                                <div className="st-leader st-leader-mvp">
                                    <img className="pixel" src={cardSprite(mvp)} alt="" />
                                    <div>
                                        <span className="muted">{t('result.mvp')}</span>
                                        <b>{mvp.name}</b>
                                        <small>
                                            <i style={{ background: mvp.team === 0 ? homeC() : awayC() }} />
                                            {names[mvp.team]} · {tn('common.count.goals', mvp.stats.goals)} ·{' '}
                                            {tn('common.count.assists', mvp.stats.assists)}
                                            {mvp.stats.saves > 0 && <> · {tn('common.count.saves', mvp.stats.saves)}</>}
                                        </small>
                                    </div>
                                </div>
                            )}
                            {leaderList
                                .filter((l) => !mvp || l.id !== 'rating')
                                .map((l) => (
                                    <div key={l.id} className="st-leader">
                                        <img
                                            className="pixel"
                                            src={cardSprite({ speciesId: l.line.speciesId, shiny: l.line.shiny })}
                                            alt=""
                                        />
                                        <div>
                                            <span className="muted">{leaderTitle(l)}</span>
                                            <b>{l.line.name}</b>
                                            <small>
                                                <i style={{ background: l.line.team === 0 ? homeC() : awayC() }} />
                                                {names[l.line.team]} · {leaderValue(l)}
                                            </small>
                                        </div>
                                    </div>
                                ))}
                        </div>
                    </div>
                    <div className="panel">
                        <h2>{t('result.goals')}</h2>
                        <div className="scorers">
                            {goals.length === 0 && <span className="muted">{t('result.noGoals')}</span>}
                            {goals.map(
                                (g) =>
                                    g.type === 'goal' && (
                                        <div key={g.tick}>
                                            <span className="muted">{Math.floor(g.minute)}'</span>{' '}
                                            {nameAt(g.by, g.tick)}
                                            {g.ownGoal ? t('result.ownGoal') : ''} — {names[g.team]}
                                            {g.assist !== null && (
                                                <span className="muted">
                                                    {t('result.assist', { name: nameAt(g.assist, g.tick) })}
                                                </span>
                                            )}
                                        </div>
                                    ),
                            )}
                        </div>
                        {goalsExtra}
                        {rivalEvos.length > 0 && (
                            <>
                                <h2 style={{ marginTop: 16 }}>{t('result.rivalEvolved')}</h2>
                                {rivalEvos.map((e) => (
                                    <div key={`${e.tick}-${e.uid}`} className="mini rival-evo">
                                        <img
                                            className="pixel"
                                            src={cardSprite({
                                                speciesId: e.into,
                                                shiny: !!lines.find((x) => x.uid === e.uid)?.shiny,
                                            })}
                                            alt=""
                                        />
                                        <div>
                                            <b>
                                                {species(e.from).name} → {species(e.into).name}
                                            </b>{' '}
                                            <span className="muted">
                                                ({names[e.team]}, {Math.floor(e.minute)}')
                                            </span>
                                        </div>
                                    </div>
                                ))}
                            </>
                        )}
                    </div>
                </div>
            )}

            {part === 'stats' && (
                <div
                    className="panel st-panel k-pane"
                    role="tabpanel"
                    id="res-pane-stats"
                    aria-labelledby="res-part-stats"
                >
                    <div className="st-tabs bc-tabs" role="tablist">
                        {TABS.filter((id) => id !== 'copa' || cupTab).map((id) => (
                            <button
                                key={id}
                                type="button"
                                role="tab"
                                aria-selected={tab === id}
                                onClick={() => setTab(id)}
                            >
                                <HudIcon kind={TAB_ICON[id]} />
                                <span>{d.result.tabs[id]}</span>
                            </button>
                        ))}
                    </div>
                    {tab !== 'copa' && <TeamLegend names={names} />}
                    {tab === 'copa' && cupTab}
                    {tab === 'times' && (
                        <CompareRows
                            rows={[
                                {
                                    label: t('result.rows.possession'),
                                    home: Math.round(match.possession[0] * 100),
                                    away: Math.round(match.possession[1] * 100),
                                    fmt: (v) => `${v}%`,
                                },
                                { label: t('result.rows.shots'), home: totals[0].shots, away: totals[1].shots },
                                {
                                    label: t('result.rows.onTarget'),
                                    home: totals[0].shotsOnTarget,
                                    away: totals[1].shotsOnTarget,
                                },
                                {
                                    label: t('result.rows.danger'),
                                    home: Math.round(danger.reduce((s, d) => s + d.home, 0) * 100) / 100,
                                    away: Math.round(danger.reduce((s, d) => s + d.away, 0) * 100) / 100,
                                    fmt: (v) => v.toFixed(2),
                                },
                                {
                                    label: t('result.rows.passesCompleted'),
                                    home: totals[0].passesCompleted,
                                    away: totals[1].passesCompleted,
                                },
                                {
                                    label: t('result.rows.passAccuracy'),
                                    home: pctOf(totals[0].passesCompleted, totals[0].passes),
                                    away: pctOf(totals[1].passesCompleted, totals[1].passes),
                                    fmt: (v) => `${v}%`,
                                },
                                {
                                    label: t('result.rows.tackles'),
                                    home: totals[0].tacklesWon,
                                    away: totals[1].tacklesWon,
                                },
                                {
                                    label: t('result.rows.interceptions'),
                                    home: totals[0].interceptions,
                                    away: totals[1].interceptions,
                                },
                                { label: t('result.rows.saves'), home: totals[0].saves, away: totals[1].saves },
                                {
                                    label: t('result.rows.corners'),
                                    home: match.events.filter((e) => e.type === 'corner' && e.team === 0).length,
                                    away: match.events.filter((e) => e.type === 'corner' && e.team === 1).length,
                                },
                                { label: t('result.rows.moves'), home: totals[0].movesUsed, away: totals[1].movesUsed },
                                {
                                    label: t('result.rows.distance'),
                                    home: totals[0].distance,
                                    away: totals[1].distance,
                                    fmt: (v) => `${(v / 1000).toFixed(1)} km`,
                                },
                            ]}
                        />
                    )}
                    {tab === 'jogadores' && <PlayerTable lines={lines} names={names} />}
                    {tab === 'graficos' && (
                        <div className="st-charts">
                            <div>
                                <h3>{t('result.dangerTitle')}</h3>
                                <p className="muted st-sub">
                                    {t('result.dangerSub', { home: names[0], away: names[1] })}
                                </p>
                                <DangerChart data={danger} names={names} />
                            </div>
                            <div>
                                <h3>{t('result.possessionTitle')}</h3>
                                <PossessionChart data={possessionByPeriod(match)} names={names} />
                            </div>
                            <div>
                                <h3>{t('result.shotMapTitle')}</h3>
                                <p className="muted st-sub">
                                    {t('result.shotMapSub', { home: names[0], away: names[1] })}
                                </p>
                                <ShotMapChart shots={shotMap(match, nameAt)} />
                            </div>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
}
