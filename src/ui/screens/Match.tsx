import { type ComponentProps, useEffect, useMemo, useRef, useState } from 'react';
import { track } from '../../analytics/track';
import { FUTSAL_5 } from '../../engine/config';
import { clubLeader, cupRival } from '../../engine/cup';
import { species } from '../../engine/data';
import { viewInstance } from '../../engine/instance';
import { LIGA_PEN_TICK, LIGA_SEGMENTS, ligaLockTick, ligaOrderTick, ligaSegmentDue } from '../../engine/league';
import { cardAttributes } from '../../engine/modifiers';
import type { MatchResult } from '../../engine/runners/batch-runner';
import {
    type CornerPlan,
    isCornerOrder,
    isLineupOrder,
    isSubOrder,
    isTacticOrder,
    type MatchEvent,
    type MatchOrder,
    type MaxGrade,
    SNAP_STRIDE,
    type Tactic,
    type TeamSetup,
} from '../../engine/state';
import { setVolume } from '../../game/audio';
import { EventBus } from '../../game/EventBus';
import type { MatchSceneData } from '../../game/scenes/MatchScene';
import { skinOf } from '../../game/skin';
import { clubName, cupStageName, cupStageShort, formationText } from '../../i18n';
import { rich, useT } from '../../i18n/react';
import { ligaRun, useLiga } from '../../league/liga-store';
import { PhaserGame } from '../../PhaserGame';
import { lookOfCupClub, lookOfProfile, matchLooks } from '../../store/club-kit';
import { coachSeen, relampagoJogoDue } from '../../store/coach';
import { liveOf, type PlaybackSpeed, playerTeam, useGame } from '../../store/game-store';
import { isFinalStage, isLong, titleCeremony } from '../../store/long-cup';
import { isNatalCup } from '../../store/natal-cup';
import { rivalColor, tagFromName } from '../../store/profile';
import { matchSecrets } from '../../store/secret-links';
import { utNow } from '../../store/ultimate/clock';
import { ordersLocked, ultimateRun } from '../../store/ultimate/ultimate';
import { Coach } from '../coach/Coach';
import { countStrongFixos, pickHalftimeCoach } from '../coach-tips';
import { Commentator, type CommentLine } from '../commentary';
import { BattleText } from '../components/BattleText';
import { EvolutionOverlay } from '../components/EvolutionOverlay';
import { FinalCard } from '../components/FinalCard';
import { FinalCountdownCourt } from '../components/FinalCountdown';
import { GoalCue } from '../components/GoalCue';
import { GoalReplay } from '../components/GoalReplay';
import { HalftimePanel, htNameAt, rivalHtSubs } from '../components/HalftimePanel';
import { MatchHighlight } from '../components/MatchHighlight';
import {
    type Clock,
    type CoachTab,
    CoachTabs,
    CornerControls,
    HudIcon,
    hex,
    MatchFeed,
    PressureBar,
    Scoreboard,
    subSuggestion,
    TacticControls,
    TIRED_HINT,
    Ticker,
    useClockParts,
    useCoachFold,
    useCoachTab,
    useFinalHold,
    WantedStars,
} from '../components/MatchHud';
import { captainPlan, MaxLegend, MaxLevelCue } from '../components/MaxSpecial';
import { PlayerInspect } from '../components/PlayerInspect';
import { cardSprite } from '../components/PokeCard';
import { type BoardPlan, Prancheta, useMedia, WIDE } from '../components/Prancheta';
import { ShowdownOverlay } from '../components/ShowdownOverlay';
import {
    agencyView,
    CharangaCue,
    capFxType,
    capIsGk,
    capTypeAt,
    FlyGkControl,
    MaxBars,
    MaxCueButton,
    MaxThumb,
    maxCueAt,
    maxLit,
    PenaltyOrderPanel,
    type PenaltyTaker,
    SidelineControls,
    SidelineOverlay,
    TimeoutPanel,
} from '../components/Sideline';
import { sponsorBoards } from '../components/SponsorCard';
import { TeamPanel } from '../components/TeamPanel';
import { VersusIntro } from '../components/VersusIntro';
import { countdownAt, finalClock, finalSpeed, leftAt, slowNow } from '../contagem-final';
import { useCourtFollow } from '../court-follow';
import { RivalEmotes } from '../duel/Emotes';
import { rivalEmotes } from '../duel/emote-faces';
import { utGoalTracks } from '../goal-cue';
import { GoalReplayOffer } from '../goal-replay';
import { readHud } from '../hud-lab';
import { CourtStands } from '../kit/backdrop';
import { playMoment } from '../kit/MomentWipe';
import { Sheet } from '../kit/Sheet';
import { LeaveConfirm } from '../leave-guard';
import {
    captainAt,
    clockExtrasAt,
    type MaxWait,
    maxOrderTick,
    maxWaitNext,
    orderLead,
    roleAt,
    snapAt,
    tacticInForce,
    whoAt,
} from '../match-view';
import { maxTap } from '../max-beat';
import { matchMusic, penaltyMusic } from '../music-sync';
import { bannerText, useClubColor } from '../profile/club';
import { useMyInfo } from '../profile/PlayerCard';
import { reduceMotionOn } from '../settings-sync';
import { simulateMatch } from '../sim-client';
import { neonOn } from '../tema';
import { slowmoExit } from '../tv';

/** Velocidades (o rótulo de 'highlights' vem do dicionário: "Lances"). */
const SPEEDS: { value: PlaybackSpeed; label: string }[] = [
    { value: 1, label: '1x' },
    { value: 2, label: '2x' },
    { value: 4, label: '4x' },
    { value: 8, label: '8x' },
    { value: 'highlights', label: '' },
];

/** A mudança vale ~2 s de jogo à frente (dá tempo de resimular sem pular nada). */
const CHANGE_LEAD_TICKS = 40;
/** No modo "Lances" o ritmo varia (1x perto dos lances, 16x no resto): na média fica perto de 4x. */
const HIGHLIGHTS_MULT = 4;

/** De quanto em quanto tempo (real) o ponto da partida é salvo para poder retomar. */
const SAVE_EVERY_MS = 1500;

/** `liga`: partida contra um time fantasma (src/league): a mesma tela, com a partida da Liga no lugar da copa. */
/** Sheets da partida no ?lab=hud: Tática, Trocar (Posições), Tempo e Lances. */
type HudSheet = 'tactic' | 'board' | 'time' | 'feed';

/**
 * VERSUS da Copa, da Liga e do Time Ultimate com o seu treinador (avatar, nome, título com o look e a vitrine), como no
 * Duelo. Fica num componente à parte: o `useMyInfo` assina o perfil, e a partida não redesenha por isso.
 */
function MyVersus(props: ComponentProps<typeof VersusIntro>) {
    const me = useMyInfo();
    return (
        <VersusIntro
            {...props}
            homeCoach={{
                name: me.name,
                title: me.title.name,
                titleLook: me.title.look,
                avatar: me.avatar.src,
                avatarGoogle: me.avatar.google,
                showcase: me.showcase,
                frame: me.frame,
            }}
        />
    );
}

/** `ultimate`: partida do Time Ultimate contra a IA (src/store/ultimate): a mesma tela, como a da Liga. */
export function Match({ liga = false, ultimate = false }: { liga?: boolean; ultimate?: boolean }) {
    /** Partida de uma fase só, fora da copa (Liga ou Time Ultimate). */
    const solo = liga || ultimate;
    // seletores, não a loja inteira: qualquer mudança da loja fora da partida (perfil, missões, nuvem) redesenhava a tela
    const match = useGame((s) => s.match);
    const settings = useGame((s) => s.settings);
    const updateSettings = useGame((s) => s.updateSettings);
    const setMatch = useGame((s) => s.setMatch);
    const go = useGame((s) => s.go);
    const cupRun = useGame((s) => s.run);
    const cupSaveLive = useGame((s) => s.saveLive);
    const cupRecordResult = useGame((s) => s.recordResult);
    const ligaOpen = useLiga((s) => s.open);
    // a partida da Liga vira uma copa de 1 fase (montada uma vez: as ordens vêm do estado da tela)
    const ligaRunRef = useRef(liga && ligaOpen ? ligaRun(ligaOpen, useLiga.getState().live) : null);
    const ultimateRunRef = useRef(ultimate ? ultimateRun(useGame.getState()) : null);
    // metas de gol do UT como estavam no apito inicial (o save só conta no fim): o aviso do canto soma a partida
    const [goalTracks] = useState(() => (ultimate ? utGoalTracks(useGame.getState().ultimate, utNow()) : []));
    const run = liga ? ligaRunRef.current : ultimate ? ultimateRunRef.current : cupRun;
    const saveLive = liga ? useLiga.getState().saveLive : ultimate ? useGame.getState().ultimateSaveLive : cupSaveLive;
    // na Liga quem grava é o servidor: o apito final manda as ordens e ele refaz a partida
    const recordResult = liga
        ? useLiga.getState().finish
        : ultimate
          ? useGame.getState().ultimateFinish
          : cupRecordResult;
    const saveLiveRef = useRef(saveLive);
    saveLiveRef.current = saveLive;
    const { t, d } = useT();
    // retomando uma partida que ficou no meio: mesmo ponto e mesmas ordens
    const resume = useRef(liveOf(run)).current;
    // Time Ultimate retomado no meio: só assistir ou Pular (sem trocar tática nem escalação)
    const locked = ultimate && ordersLocked(resume);
    const [fontsReady, setFontsReady] = useState(false);
    const [lines, setLines] = useState<(CommentLine & { id: number })[]>([]);
    const lineId = useRef(0);
    const [clock, setClock] = useState<Clock>({ tick: 0, minute: 0, half: 1, score: [0, 0], phase: 'kickoff' });
    const [shootout, setShootout] = useState<[number, number] | null>(null);
    const [ended, setEnded] = useState(false);
    /** Cerimônia do título na quadra (taça ou invasão): o FinalCard espera ela acabar (ou o Pular). */
    const [ceremony, setCeremony] = useState(false);
    const [orders, setOrders] = useState<MatchOrder[]>(() => resume?.orders ?? []);
    /** Substituições que já aconteceram em campo (uid de quem entrou). */
    const [subsDone, setSubsDone] = useState<string[]>([]);
    /** A partida está parada no intervalo esperando o técnico. */
    const [halftime, setHalftime] = useState(false);
    const halftimeRef = useRef<HTMLDivElement>(null);
    const [subOut, setSubOut] = useState<{ uid: string } | null>(null);
    const [pending, setPending] = useState(false);
    /** "Esperar" no golpe máximo (`maxWaitNext`): apaga o aviso; a quadra sai da câmera lenta (`match:max-wait`). */
    const [maxWait, setMaxWait] = useState<MaxWait | null>(null);
    useEffect(() => {
        EventBus.emit('match:max-wait', maxWait !== null);
    }, [maxWait]);
    /** A cena Phaser só escuta comandos depois de carregar; até lá os controles ficam travados. */
    const [sceneReady, setSceneReady] = useState(false);
    /** Se a quadra demorar demais (celular fraco, aba em segundo plano), oferece recarregar. */
    const [sceneSlow, setSceneSlow] = useState(false);
    /** Tela de VERSUS antes do apito inicial; a cena espera parada até ela sair. */
    const [introDone, setIntroDone] = useState(!!resume?.tick);
    const introDoneRef = useRef(!!resume?.tick);
    const [sceneKey, setSceneKey] = useState(0);
    const [fulltime, setFulltime] = useState(false);
    const [tacticError, setTacticError] = useState<string | null>(locked ? t('ultimate.match.locked') : null);
    /** Tick do pedido de tempo em que a quadra está parada (null = jogando). */
    const [timeoutAt, setTimeoutAt] = useState<number | null>(null);
    /** Tick do apito final, parado pra escolher a ordem dos pênaltis. */
    const [penPick, setPenPick] = useState<number | null>(null);
    /** O balão da 1ª partida aberto: o do golpe especial espera ele fechar (um balão por vez). */
    const [jogoOn, setJogoOn] = useState(false);
    const [golpeOn, setGolpeOn] = useState(false);
    const alive = useRef(true);
    // painel do técnico: no desktop a Tática fica embaixo da quadra e as abas abrem na Prancheta
    const wide = useMedia(WIDE);
    // ?lab=hud (revamp-ui §3.5, variante A): no celular em pé, quadra grande seguindo a bola e o painel vira 4 botões
    const [hudLab] = useState(readHud);
    const portrait = useMedia('(orientation: portrait)');
    const hud = hudLab && !wide && portrait;
    const [hudSheet, setHudSheet] = useState<HudSheet | null>(null);
    const [hudFeedTab, setHudFeedTab] = useState<CoachTab>('feed');
    const pitchRef = useRef<HTMLDivElement>(null);
    // até a velocidade escolhida em Configurações (padrão 2x) a câmera segue o lance; acima, a quadra inteira
    const camFollow = settings.camFollow ?? 2;
    useCourtFollow(hud, pitchRef, typeof settings.speed === 'number' && settings.speed <= camFollow);
    const tabs: CoachTab[] = wide ? ['board', 'team', 'feed'] : ['tactic', 'board', 'team', 'feed'];
    const [tab, setTab] = useCoachTab(tabs, wide ? 'feed' : 'tactic');
    const { open, showTab, pickTab } = useCoachFold(wide, tab, setTab);
    const latest = useRef<MatchResult | null>(match);
    // a tela está em 1x por causa da contagem final (mais embaixo)
    const fcSlowed = useRef(false);
    const recorded = useRef(false);
    /** Replay do gol (GoalReplay): enquanto ele toca, a partida ignora o que a cena do replay fala no EventBus. */
    const [goalReplay] = useState(() => new GoalReplayOffer());
    const tickRef = useRef(0);
    const scoreboardRef = useRef<HTMLDivElement>(null);
    const coachRef = useRef<HTMLDivElement>(null);
    // celular deitado: placar no topo da tela pra quadra caber inteira (depois do scrollTo(0) do App)
    useEffect(() => {
        if (!window.matchMedia('(orientation: landscape) and (max-height: 520px)').matches) return;
        const id = requestAnimationFrame(() => scoreboardRef.current?.scrollIntoView({ block: 'start' }));
        return () => cancelAnimationFrame(id);
    }, []);
    useEffect(() => {
        if (halftime) halftimeRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }, [halftime]);

    const opponent = run?.opponents[run.stage];
    // cor do seu clube (Perfil); o rival troca para o uniforme reserva se a cor dele for parecida
    const clubColor = useClubColor();
    const colors: [number, number] = [clubColor, rivalColor(clubColor, opponent?.color ?? 0x3a7bd5)];
    const teamNames: [string, string] = [
        run?.teamName ?? t('match.home'),
        opponent ? clubName(opponent.name) : t('match.away'),
    ];
    // sigla no placar do celular: a do perfil se a copa tem o nome do clube, senão a tirada do nome
    const profileClub = useGame((s) => s.profile);
    const homeTag = teamNames[0] === profileClub.clubName ? profileClub.clubTag : tagFromName(teamNames[0]);
    // escudo e uniforme: o seu (Perfil) e o do ginásio (no reserva, se bater)
    const looks = matchLooks(
        { ...lookOfProfile(profileClub), color: clubColor },
        lookOfCupClub(opponent?.name ?? '', opponent?.color ?? 0x3a7bd5),
    );
    const tacticOrders = orders.filter(isTacticOrder);
    const subOrders = orders.filter(isSubOrder);
    const currentTactic: Tactic = tacticOrders.at(-1)?.tactic ?? run?.tactic ?? 'balanced';

    latest.current = match;

    // biome-ignore lint/correctness/useExhaustiveDependencies: a cena só lê os dados na montagem; trocas vêm por 'match:replace'
    const sceneData = useMemo<MatchSceneData | null>(
        () =>
            match
                ? {
                      result: match,
                      combosFound: useGame.getState().profile.combosFound,
                      colors,
                      cries: settings.cries,
                      speed: settings.speed,
                      cinematic: settings.cinematic,
                      namesOnField: settings.namesOnField,
                      arrowSize: settings.arrowSize,
                      chanceSpeed: settings.chanceSpeed,
                      reduceMotion: reduceMotionOn(settings.reduceMotion),
                      extraSpecies: [...(run?.picks ?? []), ...(opponent?.bench ?? [])].map((p) =>
                          skinOf(p.speciesId, p.shiny),
                      ),
                      startPaused: true,
                      startTick: resume?.tick || undefined,
                      final: !solo && !!run && isFinalStage(run),
                      // título: a taça na quadra (na Rota, a invasão da torcida antes)
                      ceremony: solo ? undefined : titleCeremony(run),
                      teamName: run?.teamName,
                      agency: true,
                      quietBox: true,
                      // o rival joga em casa: a quadra do ginásio dele
                      court: opponent ? clubLeader(opponent.name) : undefined,
                      noNeon: ultimate || undefined,
                      // a faixa da torcida é só a sua (o rival da copa não tem torcida organizada)
                      banners: [bannerText(profileClub.banner, run?.teamName || profileClub.clubName), null],
                      boards: solo ? undefined : sponsorBoards(run?.sponsors),
                      // a carta de quem dribla dá nome ao drible (os mesmos times do painel, `lockedSetup` abaixo)
                      setups:
                          run && opponent
                              ? [run.lockedTeam ? { ...run.lockedTeam, manualSubs: true } : playerTeam(run), opponent]
                              : undefined,
                  }
                : null,
        [match?.seed],
    );

    useEffect(() => {
        setVolume(settings.volume);
    }, [settings.volume]);

    // biome-ignore lint/correctness/useExhaustiveDependencies: sceneKey reinicia a contagem ao recarregar a quadra
    useEffect(() => {
        if (sceneReady || !fontsReady) return;
        setSceneSlow(false);
        const timer = window.setTimeout(() => setSceneSlow(true), 8000);
        return () => clearTimeout(timer);
    }, [sceneReady, fontsReady, sceneKey]);

    useEffect(() => {
        alive.current = true;
        return () => {
            alive.current = false;
        };
    }, []);

    // o resultado só vale no apito final (pode mudar com a tática ao vivo). Sair antes não grava nada:
    // a fase continua aberta e, com a mesma seed, a partida se repete igual.
    useEffect(() => {
        const record = () => {
            if (!recorded.current && latest.current && !goalReplay.watching) {
                recorded.current = true;
                recordResult(latest.current);
                // sinergias secretas: as que aconteceram nesta partida (a tela de resultado mostra as novas)
                useGame.getState().discoverCombos(matchSecrets(latest.current).map((h) => h.id));
            }
        };
        EventBus.on('match:ended', record);
        return () => {
            EventBus.off('match:ended', record);
        };
    }, [recordResult, goalReplay]);

    useEffect(() => {
        let alive = true;
        Promise.all([document.fonts.load('10px Galmuri11'), document.fonts.load('bold 10px Galmuri11')])
            .catch(() => {})
            .finally(() => alive && setFontsReady(true));
        return () => {
            alive = false;
        };
    }, []);

    // biome-ignore lint/correctness/useExhaustiveDependencies: a narração é criada uma vez por partida
    useEffect(() => {
        if (!match) return;
        const commentator = new Commentator(match, teamNames);
        // depois do apito final (pênaltis) o ponto de retomada não anda: voltar no meio da disputa
        // faria todas as cobranças passarem de uma vez
        let afterFulltime = false;
        const onEvent = (e: MatchEvent) => {
            if (goalReplay.watching) return;
            if (e.type === 'sub' && e.team === 0) setSubsDone((prev) => [...prev, e.inUid]);
            // gol: salva o ponto na hora (não dá para sair e voltar antes dele)
            if (e.type === 'goal') saveLiveRef.current({ tick: e.tick });
            const line = commentator.lineFor(e);
            if (line) setLines((prev) => [{ ...line, id: lineId.current++ }, ...prev].slice(0, 200));
            if (e.type === 'penalty') setShootout(e.shootout);
            if (e.type === 'fulltime') {
                afterFulltime = true;
                setFulltime(true);
            }
        };
        let lastSave = 0;
        const onTick = (t: Clock) => {
            if (goalReplay.watching) return;
            tickRef.current = t.tick;
            setClock(t);
            const now = performance.now();
            if (!afterFulltime && now - lastSave > SAVE_EVERY_MS) {
                lastSave = now;
                saveLiveRef.current({ tick: Math.floor(t.tick) });
            }
        };
        const onEnded = () => {
            if (goalReplay.watching) return;
            setEnded(true);
            setHalftime(false);
        };
        const onCeremony = () => setCeremony(true);
        const onCeremonyEnd = () => setCeremony(false);
        EventBus.on('match:ceremony', onCeremony);
        EventBus.on('match:ceremony-end', onCeremonyEnd);
        const onHalftime = () => setHalftime(true);
        const onTimeout = (tick: number) => setTimeoutAt(tick);
        const onPenaltyPick = (tick: number) => setPenPick(tick);
        EventBus.on('match:timeout', onTimeout);
        EventBus.on('match:penalty-pick', onPenaltyPick);
        const onReady = () => {
            if (goalReplay.watching) return;
            setSceneReady(true);
            // VERSUS já foi embora antes de a quadra carregar: começa direto
            if (introDoneRef.current) EventBus.emit('match:resume');
            // velocidade escolhida antes da cena carregar (1x se já abriu na contagem final)
            EventBus.emit('match:set-speed', fcSlowed.current ? 1 : useGame.getState().settings.speed);
        };
        EventBus.on('current-scene-ready', onReady);
        EventBus.on('match:event', onEvent);
        EventBus.on('match:replace', commentator.replace);
        EventBus.on('match:tick', onTick);
        EventBus.on('match:ended', onEnded);
        EventBus.on('match:halftime', onHalftime);
        return () => {
            EventBus.off('match:timeout', onTimeout);
            EventBus.off('match:penalty-pick', onPenaltyPick);
            EventBus.off('match:halftime', onHalftime);
            EventBus.off('match:ceremony', onCeremony);
            EventBus.off('match:ceremony-end', onCeremonyEnd);
            EventBus.off('match:event', onEvent);
            EventBus.off('match:replace', commentator.replace);
            EventBus.off('match:tick', onTick);
            EventBus.off('match:ended', onEnded);
            EventBus.off('current-scene-ready', onReady);
        };
    }, [match?.seed]);

    // acréscimos ("+2'") e Pressão final do tick da tela (eventos do motor)
    const extras = clockExtrasAt(match?.events ?? [], clock.tick, clock.half);
    const clockParts = useClockParts({ ...clock, added: extras.added }, fulltime || ended, shootout, halftime);
    const pressureNow = halftime || fulltime || ended ? null : extras.pressure;
    // música da partida: faixa do tempo e trecho pela intensidade (troca na linha do compasso)
    const pressing = pressureNow !== null;
    // partida retomada: espera o 1º tick (senão buscaria a faixa do 1º tempo à toa)
    const musicOn = clock.tick > 0 || !resume?.tick;
    // disputa de pênaltis: espera entre as cobranças, e o fim na cobrança decisiva
    const penaltis = fulltime || ended ? penaltyMusic(match?.events ?? [], clock.tick) : null;
    useEffect(() => {
        if (musicOn)
            matchMusic({
                half: clock.half,
                minute: clock.minute,
                pressure: pressing,
                opponent: opponent?.name,
                intro: !introDone,
                ended: ended || fulltime,
                penaltis,
            });
    }, [musicOn, clock.half, clock.minute, pressing, opponent?.name, introDone, ended, fulltime, penaltis]);
    // o capitão do líder rival reage aos gols (emote do Duelo, só na tela)
    const rivalPlan = useMemo(() => (match ? rivalEmotes(match.events, 1) : []), [match]);
    // contagem final (contagem-final.ts): nos últimos 5 s de jogo apertado a tela desce pra 1x e volta no apito; tocou
    // numa velocidade nesse meio tempo, vale a dele até o fim
    const fcClock = useMemo(
        () => (match ? finalClock(match.snapshots, match.events, FUTSAL_5.tickRate) : null),
        [match],
    );
    const fcLeft = fcClock ? leftAt(fcClock, clock.tick) : Number.POSITIVE_INFINITY;
    const [fcHeld, setFcHeld] = useState(false);
    const fcSlow = !!fcClock && !ended && slowNow(fcLeft, clock.half, clock.score, fcHeld);
    if (fcSlow !== fcHeld) setFcHeld(fcSlow);
    const [fcTouched, setFcTouched] = useState(false);
    if (fcTouched && !fcSlow) setFcTouched(false);
    const speedNow = finalSpeed(fcSlow, settings.speed, fcTouched);
    const fcOn = !!fcClock && countdownAt(fcLeft, clock) !== null && !ended && !halftime;
    const fcProps = fcClock &&
        match && {
            fc: fcClock,
            events: match.events,
            tick: clock.tick,
            half: ended || halftime ? 0 : clock.half,
            phase: clock.phase,
            score: clock.score,
            speed: speedNow,
        };
    useEffect(() => {
        const slowed = speedNow !== settings.speed;
        if (slowed) EventBus.emit('match:set-speed', speedNow);
        else if (fcSlowed.current) EventBus.emit('match:set-speed', settings.speed);
        fcSlowed.current = slowed;
    }, [speedNow, settings.speed]);
    // fim de jogo: vai sozinho pro resultado; um toque na quadra ou no painel segura
    const auto = useFinalHold(ended);
    // fim de jogo: a quadra volta pra tela (no celular a página pode ter ficado rolada desde o intervalo)
    useEffect(() => {
        if (ended)
            scoreboardRef.current?.scrollIntoView({ block: 'nearest', behavior: reduceMotionOn() ? 'auto' : 'smooth' });
    }, [ended]);
    // atalho do teclado: M dispara o golpe máximo na hora certa (o botão grande só aparece por ~1 s); E/W, "Esperar"
    const maxKey = useRef<(key: string) => void>(() => {});
    useEffect(() => {
        const onKey = (e: KeyboardEvent) => {
            if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
            if (e.target instanceof HTMLElement && e.target.matches('input, textarea, select, [contenteditable]'))
                return;
            maxKey.current(e.key.toLowerCase());
        };
        window.addEventListener('keydown', onKey);
        return () => window.removeEventListener('keydown', onKey);
    }, []);
    // Liga, seed por trecho (achado M-01): o servidor abre o trecho k quando a tela chega no minuto 2k − 1, e a quadra
    // para no fim do último trecho que a partida na tela já simulou com a seed dele
    const ligaSeeds = useLiga((s) => s.open?.seeds.length ?? 0);
    const [ligaSim, setLigaSim] = useState(() => (liga ? (useLiga.getState().open?.seeds.length ?? 0) : 0));
    const [ligaRetry, setLigaRetry] = useState(0);
    /** "Pular" na Liga: abre todos os trechos e pula quando a partida com todos chegar; nenhuma ordem nova depois. */
    const [ligaSkip, setLigaSkip] = useState(false);
    /** Pedido de trecho no ar: ordem nova espera (a trava dela muda quando ele volta). */
    const [ligaAsk, setLigaAsk] = useState(false);
    /** Painel da ordem dos pênaltis resolvido: a tela pede a seed da disputa (trecho 21). */
    const [penDone, setPenDone] = useState(false);
    const ligaHook = useRef({ ask: () => {}, resim: () => {} });
    useEffect(() => {
        if (!liga || !sceneReady || !match) return;
        const n = Math.min(ligaSeeds, ligaSim);
        // tempo normal todo aberto e empate: para no apito final (o painel da ordem dos pênaltis) até a seed da disputa
        const ft = match.events.find((e) => e.type === 'fulltime')?.tick;
        const hold =
            n === LIGA_SEGMENTS - 1
                ? match.shootout && ft !== undefined
                    ? ft + 1
                    : Number.POSITIVE_INFINITY
                : ligaLockTick(match.snapshots, n);
        EventBus.emit('match:seg-hold', hold);
    }, [liga, sceneReady, match, ligaSeeds, ligaSim]);
    useEffect(() => {
        if (liga && sceneReady && !pending && ligaSeeds > ligaSim) ligaHook.current.resim();
    }, [liga, sceneReady, pending, ligaSeeds, ligaSim]);
    // biome-ignore lint/correctness/useExhaustiveDependencies: confere a cada tick da tela (e de novo depois de uma falha)
    useEffect(() => {
        if (liga && sceneReady && !pending && !ligaSkip) ligaHook.current.ask();
    }, [liga, sceneReady, pending, ligaSkip, clock.tick, ligaRetry, penDone]);
    useEffect(() => {
        if (ligaSkip && ligaSim >= LIGA_SEGMENTS) EventBus.emit('match:skip');
    }, [ligaSkip, ligaSim]);
    const ligaAsking = useRef(false);
    if (!run || !match || !sceneData || !opponent) return null;

    const lockedSetup = run.lockedTeam ? { ...run.lockedTeam, manualSubs: true } : playerTeam(run);
    // instrução de escanteio: trocável como a tática, sem limite
    const cornerOrders = orders.filter(isCornerOrder);
    const currentCorner = cornerOrders.at(-1)?.corner ?? lockedSetup.corner ?? 'mixed';
    // a troca vale um pouco à frente do que está na tela (mais à frente em velocidades altas)
    const speedMult = typeof speedNow === 'number' ? speedNow : HIGHLIGHTS_MULT;
    const leadTicks = CHANGE_LEAD_TICKS * speedMult;
    // ordens com folga antes do apito final da partida que está valendo (com os acréscimos): a ordem tem que cair
    // antes dele, senão nunca entraria no motor (e gastaria uma troca à toa). Antes era "minuto + folga < 39'": em 8x a
    // folga dá ~1,8 min e tudo travava a partir do 37', e nos acréscimos (Pressão final) nada funcionava (Miguel, 04/12)
    // Liga (Opção 1, 05/12/2026): a ordem só vale do começo do 1º trecho ainda fechado, cuja seed ninguém sabe (a
    // partida da tela já tem todos os abertos; sem pedido no ar; com o tempo normal todo aberto, só a dos pênaltis)
    const ligaLock = liga ? ligaLockTick(match.snapshots, ligaSeeds) : 0;
    const ligaReady = !liga || (!ligaAsk && ligaSim >= ligaSeeds && ligaSeeds < LIGA_SEGMENTS - 1);
    const canChangeTactic =
        ligaReady &&
        !locked &&
        sceneReady &&
        !pending &&
        !ended &&
        !fulltime &&
        orderLead(clock.tick, leadTicks, match.events) !== null;
    // o golpe máximo vale no quadro da tela (`maxOrderTick`, sem folga): vale até o apito, acréscimos incluídos. Na
    // Liga ele arma no próximo trecho, como as outras ordens
    const canMax = liga ? canChangeTactic : !locked && sceneReady && !pending && !ended && !fulltime;

    const setSpeed = (speed: PlaybackSpeed) => {
        if (fcSlow) setFcTouched(true);
        updateSettings({ speed });
        EventBus.emit('match:set-speed', speed);
    };

    /**
     * Ordem do técnico ao vivo (tática ou substituição): agenda um pouco à frente do que está na tela e
     * resimula a partida com a agenda inteira. As ordens ficam salvas para retomar a partida igual.
     */
    const htTick = match.events.find((e) => e.type === 'halftime')?.tick;
    const sendOrder = async (make: (tick: number) => MatchOrder, at?: number) => {
        // Liga: com um pedido de trecho no ar, a trava ainda é a de antes dele (a ordem cairia num trecho aberto)
        if (locked || ligaSkip || ligaAsking.current) return;
        // sempre depois da ordem anterior, para a ordem do motor bater com a da tela; no intervalo (e no pedido de
        // tempo) a partida está parada, então vale já no tick seguinte. `at`: tick fixo (ordem dos pênaltis, que
        // entra antes do apito final e não muda nada do jogo)
        const base =
            halftime && htTick !== undefined
                ? htTick + 1
                : timeoutAt !== null
                  ? timeoutAt + 1
                  : Math.ceil(tickRef.current + (orderLead(tickRef.current, leadTicks, match.events) ?? leadTicks));
        const tick = at ?? Math.max(base, ligaLock, (orders.at(-1)?.tick ?? 0) + 1);
        if (!Number.isFinite(tick)) return;
        // depois do apito a ordem nunca entraria no motor: não resimula nem guarda (a Liga tem a trava dela)
        const end = match.events.find((e) => e.type === 'fulltime')?.tick;
        if (!liga && at === undefined && end !== undefined && tick >= end) return;
        await resim([...orders, make(tick)], tick);
    };

    /** Resimula com a agenda inteira (ordem nova ou troca desfeita) e segura a tela até a partida nova chegar. */
    const resim = async (schedule: MatchOrder[], tick: number) => {
        const seed = match.seed;
        setPending(true);
        setTacticError(null);
        EventBus.emit('match:hold', tick);
        // Liga: só os trechos que o servidor já abriu (a tela para no fim do último)
        const segmentSeeds = liga ? useLiga.getState().open?.seeds : undefined;
        try {
            const result = await simulateMatch(
                lockedSetup,
                // o Time Ultimate já entrega o rival como entra em campo (`matchRival`)
                ultimate ? opponent : cupRival(opponent, true),
                `${run.seed}-stage-${run.stage}`,
                schedule,
                segmentSeeds,
            );
            if (!alive.current || useGame.getState().match?.seed !== seed) return;
            if (liga) setLigaSim(segmentSeeds?.length ?? 0);
            setOrders(schedule);
            saveLive({ orders: schedule });
            latest.current = result;
            setMatch(result);
            EventBus.emit('match:replace', result);
        } catch {
            // libera o playback com a partida que já estava valendo
            if (alive.current && latest.current) EventBus.emit('match:replace', latest.current);
            if (alive.current) setTacticError(t('match.orderFailed'));
        } finally {
            if (alive.current) setPending(false);
        }
    };

    /** Pede o trecho k mandando as ordens até agora e a trava delas (`ligaLock`); a partida da tela tem que estar em dia. */
    const askLiga = async (k: number) => {
        if (ligaAsking.current || ligaSim < ligaSeeds) return null;
        ligaAsking.current = true;
        setLigaAsk(true);
        const ok = await useLiga.getState().openSegment(k, ligaLock);
        ligaAsking.current = false;
        if (alive.current) setLigaAsk(false);
        return ok;
    };
    ligaHook.current = {
        ask: () => {
            // os pênaltis (21) só depois do painel da ordem deles; os outros, meio trecho antes de começarem
            const k = ligaSeeds === LIGA_SEGMENTS - 1 ? (penDone ? ligaSeeds : -1) : ligaSegmentDue(clock.minute);
            if (k < ligaSeeds) return;
            void askLiga(k).then((ok) => {
                if (ok === false && alive.current) window.setTimeout(() => setLigaRetry((n) => n + 1), 2000);
            });
        },
        resim: () => void resim(useLiga.getState().live?.orders ?? orders, Math.ceil(tickRef.current)),
    };
    const skipLiga = async () => {
        const ok = await askLiga(LIGA_SEGMENTS - 1);
        if (!alive.current || ok === null) return;
        if (ok) setLigaSkip(true);
        else setTacticError(t('match.orderFailed'));
    };
    // ordens dadas que ainda não foram com um pedido de trecho: valem no próximo e dá pra desfazer até ele abrir
    const ligaPending =
        liga && !ended && !fulltime
            ? orders.filter((o) => ligaOrderTick(o) >= ligaLock && ligaOrderTick(o) < LIGA_PEN_TICK)
            : [];
    // o selo fica até a ordem entrar na quadra (já mandada, sem o Desfazer); o minuto é o da última que vai entrar
    const ligaWaiting =
        liga && !ended && !fulltime
            ? orders.filter((o) => ligaOrderTick(o) > clock.tick && ligaOrderTick(o) < LIGA_PEN_TICK)
            : [];
    const ligaAtTick = ligaWaiting.at(-1)?.tick ?? 0;
    // a tática em campo agora: a escolhida só vale quando a ordem dela entra (antes o "Valendo" pulava na hora)
    const ligaInForce = liga ? tacticInForce(tacticOrders, clock.tick, run.tactic ?? 'balanced') : currentTactic;
    const ligaAt = Math.floor(match.snapshots.find((x) => x.tick >= ligaAtTick)?.minute ?? 0);
    const undoLiga = () => {
        const last = ligaPending.at(-1);
        if (last && ligaReady && !pending && !ligaAsking.current)
            resim(
                orders.filter((o) => o !== last),
                last.tick,
            );
    };

    const changeCorner = (corner: CornerPlan) => {
        if (!canChangeTactic || corner === currentCorner) return;
        sendOrder((tick) => ({ tick, team: 0, kind: 'corner', corner }));
    };

    // beira da quadra: tempo, goleiro-linha e golpe máximo, pelo mesmo caminho das ordens
    const setups: [TeamSetup, TeamSetup] = [lockedSetup, opponent];
    const uidAt = (idx: number, tick: number) => whoAt(match, setups, idx, tick).inst?.uid;
    // só com o chute certo (`maxCueAt` com `certain`): sem o botão firme do Duelo, que ficava aceso sem a bola no pé
    const cue = maxCueAt(match, setups, 0, clock.tick, true);
    const agency = agencyView(match.events, orders, 0, clock.tick, cue);
    const wait = maxWaitNext(maxWait, agency.max.level, !!cue);
    // o botão aceso, o toque armado ou o golpe máximo (de qualquer time) no ar: a hora é dele, sem balão por cima
    const maxBusy =
        !!cue ||
        agency.maxPending ||
        match.events.some(
            (e) =>
                e.type === 'max' &&
                e.phase === 'hit' &&
                e.tick <= clock.tick &&
                clock.tick < e.tick + 3 * FUTSAL_5.tickRate,
        );
    if (wait !== maxWait) setMaxWait(wait);
    const sideline = {
        ...agency,
        fxType: capFxType(match, setups, 0, clock.tick),
        capType: capTypeAt(match, setups, 0, clock.tick),
        bicuda: capIsGk(match, setups, 0, clock.tick),
        maxWaiting: wait !== null,
    };
    const canAgency = canChangeTactic && penPick === null;
    // golpe máximo: vale no snapshot do quadro da tela (`maxOrderTick`), antes da decisão do capitão (com +1 a IA
    // chutava antes e o lance passava; a quadra espera a partida nova; é um lance, não um plano). O toque que chega com
    // a hora já passada (o capitão chutou ou perdeu a bola entre o quadro e o dedo) não manda nada
    const sendMax = (q: MaxGrade) => {
        // Liga: o golpe arma no começo do próximo trecho (a hora do toque de agora já tem seed aberta)
        if (liga) return void sendOrder((tick) => ({ tick, team: 0, kind: 'max', q }));
        const at = maxOrderTick(tickRef.current);
        if (maxCueAt(match, setups, 0, at, true)) sendOrder((tick) => ({ tick, team: 0, kind: 'max', q }), at);
    };
    const lit = canMax && penPick === null && maxLit(sideline);
    const waitMax = () => setMaxWait({ level: sideline.max.level });
    maxKey.current = (key) => {
        if (!lit) return;
        if (key === 'm') sendMax(maxTap());
        else if (key === d.match.agency.maxWaitKey.toLowerCase()) waitMax();
    };
    const sidelineButtons = (
        <SidelineControls
            view={sideline}
            canAct={canAgency}
            canMax={canMax && penPick === null}
            onTimeout={
                timeoutAt === null && !halftime
                    ? () => sendOrder((tick) => ({ tick, team: 0, kind: 'timeout' }))
                    : undefined
            }
            onFlyGk={(on) => sendOrder((tick) => ({ tick, team: 0, kind: 'flyGk', on }))}
            onMax={sendMax}
            hideFly
        />
    );
    const capPlan = captainPlan(match, setups, 0, clock.tick);
    const sidelineControls = (
        <>
            {sidelineButtons}
            <MaxLegend plan={capPlan} level={agency.max.level} />
        </>
    );

    const changeTactic = (tactic: Tactic) => {
        if (!canChangeTactic || tactic === currentTactic) return;
        sendOrder((tick) => ({ tick, team: 0, tactic }));
    };

    // quem está em campo e no banco agora (escalação + trocas que já aconteceram)
    const byUid = new Map([...lockedSetup.lineup, ...lockedSetup.bench].map((p) => [p.uid, p]));
    const onField = lockedSetup.lineup.map((p) => p.uid);
    const benchNow = lockedSetup.bench.map((p) => p.uid);
    for (const o of subOrders) {
        if (!subsDone.includes(o.inUid)) continue;
        const i = onField.indexOf(o.outUid);
        if (i >= 0) onField[i] = o.inUid;
        const j = benchNow.indexOf(o.inUid);
        if (j >= 0) benchNow.splice(j, 1);
    }
    /** Fôlego (0..1) agora de quem está na vaga `i` do seu time. */
    const energyAt = (i: number, tick = tickRef.current) => snapAt(match.snapshots, tick).p[i * SNAP_STRIDE + 6] ?? 1;
    const pendingSub = subOrders.find((o) => !subsDone.includes(o.inUid)) ?? null;
    // vestiário: várias trocas no mesmo intervalo (no jogo, uma por bola parada); quem já vai entrar ou sair fica fora
    const htSubs = halftime && htTick !== undefined ? subOrders.filter((o) => o.tick > htTick) : [];
    const benchFree = benchNow.filter((u) => !subOrders.some((o) => o.inUid === u));
    const leaving = new Set(htSubs.map((o) => o.outUid));
    const canSub =
        canChangeTactic &&
        (halftime ? onField.some((u) => !leaving.has(u)) : !pendingSub) &&
        subOrders.length < lockedSetup.bench.length &&
        benchFree.length > 0;
    const undoSub = (o: MatchOrder) => {
        if (!canChangeTactic || htTick === undefined) return;
        resim(
            orders.filter((x) => x !== o),
            htTick + 1,
        );
    };
    const orderSub = (outUid: string, inUid: string) => {
        setSubOut(null);
        if (!canSub) return;
        sendOrder((tick) => ({ tick, team: 0, kind: 'sub', outUid, inUid }));
    };
    // Substituir (botão, intervalo, pedido de tempo, sugestão): abre a prancheta, já com quem sai marcado se tiver
    const openBoard = (uid?: string) => {
        if (hud) {
            setSubOut(uid ? { uid } : null);
            setHudSheet('board');
            return;
        }
        showTab('board');
        setSubOut(uid ? { uid } : null);
        requestAnimationFrame(() => coachRef.current?.scrollIntoView({ block: 'nearest', behavior: 'smooth' }));
    };
    // prancheta: sem limite, a última mandada vale na hora (pendente até o evento passar na tela)
    const lastBoard = orders.filter(isLineupOrder).at(-1);
    const boardEv =
        lastBoard && match.events.find((e) => e.type === 'lineup' && e.team === 0 && e.tick >= lastBoard.tick);
    const pendingBoard: BoardPlan | null =
        lastBoard && boardEv && boardEv.tick > clock.tick
            ? { formation: lastBoard.formation, order: lastBoard.order }
            : null;
    const orderBoard = ({ formation, order }: BoardPlan) => {
        if (!canChangeTactic) return;
        sendOrder((tick) => ({ tick, team: 0, kind: 'lineup', formation, order }));
    };
    const nameOf = (uid: string) => {
        const p = byUid.get(uid);
        if (!p) return '?';
        const name = viewInstance(p).displayName;
        // quem já evoluiu nesta partida aparece com o nome novo (Graveler → Golem), como na quadra
        const evo = match.events.find((e) => e.type === 'evolve' && e.uid === uid && e.tick <= tickRef.current);
        return evo?.type === 'evolve' && name === species(evo.from).name ? species(evo.into).name : name;
    };

    const spriteOf = (uid: string) => {
        const p = byUid.get(uid);
        return p ? cardSprite(p) : '';
    };

    const stage = liga
        ? t('liga.stage')
        : ultimate
          ? t('ultimate.match.stage')
          : cupStageName(run, run.stage) || t('match.cup');

    const finishIntro = () => {
        if (introDoneRef.current) return;
        introDoneRef.current = true;
        setIntroDone(true);
        EventBus.emit('match:resume');
    };
    // fôlego que vale na tela: no intervalo, o com que cada um começaria o 2º tempo (o mesmo número no "Mais
    // cansado" do painel, na sugestão de troca e no aviso e na lista do Substituir)
    const ko2 = match.events.find((e) => e.type === 'kickoff' && e.half === 2)?.tick;
    const energyNow = (i: number) => energyAt(i, halftime ? ko2 : undefined);
    // quem está mais cansado em quadra: o botão Substituir avisa (só avisa; a troca é sempre do técnico)
    const tiredSlot = onField.map((uid, i) => ({ uid, energy: energyNow(i) })).sort((a, b) => a.energy - b.energy)[0];
    // intervalo: sugere trocar o mais cansado (só abre o Substituir com ele marcado)
    // dica de formação e tática (uma por intervalo, nenhuma repete na copa; só na Copa, e só texto)
    const htCoach = (() => {
        if (!halftime || ultimate || !cupRun) return null;
        const ht = match.events.find((e) => e.type === 'halftime');
        if (ht?.type !== 'halftime') return null;
        const id = pickHalftimeCoach(cupRun.seed, String(cupRun.stage), {
            formation: lockedSetup.formation,
            tactic: currentTactic,
            diff: ht.score[0] - ht.score[1],
            strongFixos: countStrongFixos([...lockedSetup.lineup, ...lockedSetup.bench]),
        });
        return id && t(`match.ht.coach.${id}`);
    })();
    const htSuggest = halftime
        ? subSuggestion(
              onField.map((uid, i) => ({ uid, energy: energyNow(i) })),
              canSub,
          )
        : null;
    const pendingSubText = pendingSub
        ? rich(t(halftime ? 'match.subPendingHt' : 'match.subPending'), {
              out: <b>{nameOf(pendingSub.outUid)}</b>,
              in: <b>{nameOf(pendingSub.inUid)}</b>,
          })
        : null;
    const tiredInst = tiredSlot && byUid.get(tiredSlot.uid);
    const tired =
        canSub && tiredSlot && tiredInst && tiredSlot.energy < TIRED_HINT
            ? { name: nameOf(tiredSlot.uid), energy: tiredSlot.energy, sprite: cardSprite(tiredInst) }
            : null;

    const over = fulltime || ended;
    const tacticControls = (
        <TacticControls
            tactic={currentTactic}
            corner={currentCorner}
            canChange={canChangeTactic}
            pending={pending}
            error={tacticError}
            onTactic={changeTactic}
            canSub={canSub}
            // no intervalo o Substituir mora no painel do intervalo (antes aparecia duas vezes); no ?lab=hud, no Trocar
            onSub={halftime || hud ? undefined : () => openBoard(tired ? tiredSlot.uid : undefined)}
            tired={tired}
            delayed={liga}
            inForce={ligaInForce}
        />
    );
    const tactics = (
        <>
            {tacticControls}
            {sidelineControls}
        </>
    );
    // ordem dos pênaltis: quem está em quadra no apito final, na ordem do motor (pelo chute); o goleiro no fim
    const penaltyTakers = (): PenaltyTaker[] => {
        const ft = penPick ?? 0;
        const field = onField.map((uid, i) => ({ uid, i, role: roleAt(match, [lockedSetup, opponent], i, ft) }));
        const shooting = (uid: string) => {
            const inst = byUid.get(uid);
            return inst ? viewInstance(inst).attributes.shooting : 0;
        };
        return field
            .sort((a, b) => Number(a.role === 'GK') - Number(b.role === 'GK') || shooting(b.uid) - shooting(a.uid))
            .map(({ uid, role }) => {
                const inst = byUid.get(uid);
                return {
                    uid,
                    name: nameOf(uid),
                    sprite: inst ? cardSprite(inst) : '',
                    gk: role === 'GK',
                    shot: inst ? cardAttributes(inst).field.shooting : 0,
                };
            });
    };
    const resumeFromPens = () => {
        setPenPick(null);
        // Liga: a ordem dos pênaltis está decidida; agora sai a seed da disputa
        if (liga) setPenDone(true);
        // no celular, o "Manter ordem" fica embaixo da dobra: a quadra volta pra tela antes da disputa
        scoreboardRef.current?.scrollIntoView({ block: 'nearest', behavior: reduceMotionOn() ? 'auto' : 'smooth' });
        EventBus.emit('match:resume');
    };

    // 1ª partida da Relâmpago (fora da Liga e do Time Ultimate): o balão dela vem antes do balão do golpe (um balão por vez)
    const jogoFirst = !solo && !!run && !run.daily && !isLong(run) && run.results.length === 0;
    const jogoCoach = (
        <Coach
            id="relampagoJogo"
            targets={[hud ? '.bc-hudbar' : '.bc-coach .bc-tabs']}
            // celular em pé: a linha cobre a barra da velocidade, nunca a cabine da narração nem a quadra
            dock={hud ? '.bc-thumb' : undefined}
            when={
                jogoFirst &&
                // não abre por cima do botão do golpe máximo aceso nem do lance dele
                !maxBusy &&
                !golpeOn &&
                // celular em pé: o intervalo esconde a barra dos 4 botões (Tática e Substituir moram no painel), então
                // sem gol no 1º tempo a dica espera a bola rolar no 2º
                (hud
                    ? !halftime &&
                      relampagoJogoDue(
                          clock.score,
                          match.events.some((e) => e.type === 'halftime' && e.tick <= clock.tick),
                      )
                    : relampagoJogoDue(clock.score, halftime))
            }
            // e, já aberto, some enquanto o botão acende (golpe máximo ou bicuda) ou o golpe sai, e volta depois
            pause={maxBusy}
            onActive={setJogoOn}
        />
    );
    // golpe universal: a 1ª vez que a barra chega no N1, com o botão apagado (não por cima da hora de tocar)
    const golpeCoach = (
        <Coach
            id="golpe"
            // celular: o botão da barra de baixo; desktop: as barrinhas embaixo do placar
            targets={wide ? ['.sl-maxbars', '.sl-maxbars'] : ['.bc-maxthumb', '.bc-maxthumb']}
            // celular em pé: a linha cobre a barra dos 4 botões, logo acima da estrela
            dock={hud ? '.bc-hudbar' : undefined}
            when={
                !liga &&
                agency.max.level >= 1 &&
                !maxBusy &&
                !jogoOn &&
                // no intervalo não dá pra usar o golpe: a dica espera a bola rolar (A-03 da revisão geral)
                !halftime &&
                (!jogoFirst || coachSeen(profileClub.coach, 'relampagoJogo'))
            }
            pause={maxBusy || !!halftime}
            onActive={setGolpeOn}
        />
    );
    /** O conteúdo de cada aba do técnico (no painel ou na sheet do ?lab=hud). */
    const pane = (k: CoachTab) =>
        k === 'board' ? (
            <>
                {/* partida do UT retomada: a prancheta abre pra ver, mas avisa que as ordens estão travadas */}
                {locked && <span className="error-text">{t('ultimate.match.locked')}</span>}
                <Prancheta
                    match={match}
                    setups={[lockedSetup, opponent]}
                    side={0}
                    tick={clock.tick}
                    names={teamNames}
                    selectedUid={subOut}
                    onMine={(_, idx) => idx !== null && EventBus.emit('match:inspect-request', idx)}
                    onSub={canSub ? orderSub : undefined}
                    subs={subOrders.filter((o) => !subsDone.includes(o.inUid))}
                    edit={{ enabled: canChangeTactic, pending: pendingBoard, onConfirm: orderBoard, over }}
                />
            </>
        ) : k === 'team' ? (
            <>
                <div className="bc-teamctl">
                    <CornerControls corner={currentCorner} canChange={canChangeTactic} onCorner={changeCorner} />
                    <FlyGkControl
                        view={sideline}
                        canAct={canAgency}
                        onFlyGk={(on) => sendOrder((tick) => ({ tick, team: 0, kind: 'flyGk', on }))}
                    />
                </div>
                <TeamPanel
                    match={match}
                    setups={[lockedSetup, opponent]}
                    tick={clock.tick}
                    teamNames={teamNames}
                    interactive={sceneReady && !ended}
                />
            </>
        ) : k === 'feed' ? (
            <MatchFeed lines={lines} colors={colors} />
        ) : (
            tactics
        );

    const emotes = (
        <RivalEmotes
            plan={rivalPlan}
            tick={clock.tick}
            side={1}
            speciesId={captainAt(match, [lockedSetup, opponent], 1, clock.tick).speciesId}
            color={hex(colors[1])}
            onPose={() => {
                const idx = captainAt(match, [lockedSetup, opponent], 1, tickRef.current).idx;
                if (idx !== null) EventBus.emit('match:captain-pose', idx);
            }}
        />
    );

    return (
        <>
            {!introDone && (
                <MyVersus
                    home={lockedSetup}
                    away={opponent}
                    stage={stage}
                    ready={sceneReady}
                    onDone={() => playMoment('bola', finishIntro)}
                    onRetry={() => setSceneKey((k) => k + 1)}
                    natalCup={!solo && !!cupRun?.daily && isNatalCup(cupRun.daily)}
                />
            )}
            <div className={`bc bc-cabine${hud ? ' bc-hud' : ''}`}>
                <div className="bc-head" ref={scoreboardRef}>
                    <Scoreboard
                        names={teamNames}
                        tags={[homeTag, tagFromName(teamNames[1])]}
                        colors={colors}
                        looks={looks}
                        score={clock.score}
                        clock={clockParts}
                        pressure={pressureNow}
                        className={fcOn ? ' fc5-on' : ''}
                        stage={
                            liga
                                ? t('liga.stageShort')
                                : ultimate
                                  ? t('ultimate.match.stageShort')
                                  : cupStageShort(run, run.stage, d.match.stageShort) || stage
                        }
                    >
                        {!hud && emotes}
                    </Scoreboard>
                    <PressureBar match={match} tick={clock.tick} minute={clock.minute} colors={colors} over={over} />
                    <MaxBars
                        events={match.events}
                        tick={clock.tick}
                        types={[sideline.capType, capTypeAt(match, setups, 1, clock.tick)]}
                    />
                </div>

                <div className="bc-stage" onPointerDownCapture={auto.hold}>
                    <div className={`pitch-wrap${hud ? ' hud-follow' : ''}`} ref={pitchRef}>
                        {/* quadra inteira no celular em pé (4x, 8x): a torcida nas bandas em cima e embaixo */}
                        {hud && <CourtStands names={teamNames} colors={colors} />}
                        {/* Noite Neon: estrelas de procurado no canto, uma por gol de vantagem (fora do Time Ultimate) */}
                        {neonOn && !ultimate && (
                            <WantedStars
                                n={Math.max(0, Math.min(5, clock.score[0] - clock.score[1]))}
                                className="wanted-hud"
                            />
                        )}
                        {fontsReady ? (
                            <PhaserGame key={`${match.seed}-${sceneKey}`} data={sceneData} />
                        ) : (
                            <div className="phaser-container" />
                        )}
                        {/* partida nova: a caixa de texto da batalha no lugar da faixa da narração */}
                        {hud ? (
                            <BattleText
                                lines={lines}
                                colors={colors}
                                speed={settings.speed}
                                idle={`${stage} · ${teamNames[0]} x ${teamNames[1]}`}
                            />
                        ) : wide ? null : (
                            <Ticker lines={lines} colors={colors} />
                        )}
                        {/* a reação do rival desce pra cabine da narração (uma voz só, longe do placar) */}
                        {hud && <div className="bt-voice">{emotes}</div>}
                        <SidelineOverlay events={match.events} tick={clock.tick} colors={colors} names={teamNames} />
                        <CharangaCue events={match.events} tick={clock.tick} setups={setups} colors={colors} />
                        {goalTracks.length > 0 && (
                            <GoalCue match={match} tick={clock.tick} tracks={goalTracks} uidAt={uidAt} />
                        )}
                        {fcProps && <FinalCountdownCourt {...fcProps} />}
                        {/* Liga: a ordem dada só vale no próximo trecho; o selo fica na quadra (no celular a folha da
                            Tática cobre o painel) com o minuto em que ela entra, e o Desfazer até o trecho dela abrir */}
                        {ligaWaiting.length > 0 && (
                            <div className="liga-pending" data-exit="shrink">
                                <span>{t('liga.pending', { min: ligaAt })}</span>
                                {ligaPending.length > 0 && (
                                    <button
                                        type="button"
                                        onClick={undoLiga}
                                        disabled={!ligaReady || pending}
                                        data-exit="shrink"
                                    >
                                        {t('liga.undo')}
                                    </button>
                                )}
                            </div>
                        )}
                        <MaxLevelCue
                            events={match.events}
                            tick={clock.tick}
                            side={0}
                            plan={capPlan}
                            color={hex(colors[0])}
                        />
                        <MaxCueButton
                            view={sideline}
                            canAct={canMax && penPick === null}
                            onMax={sendMax}
                            onWait={waitMax}
                        />
                        <MatchHighlight teamNames={teamNames} colors={[hex(colors[0]), hex(colors[1])]} />
                        {/* replay do gol (Copa, Rota, Time Ultimate; a Liga e o Duelo seguem sem) */}
                        {!liga && <GoalReplay match={match} scene={sceneData} offers={goalReplay} />}
                        <EvolutionOverlay />
                        <ShowdownOverlay firstTime />
                        <LeaveConfirm />
                        <PlayerInspect
                            match={match}
                            setups={[lockedSetup, opponent]}
                            tactics={[currentTactic, opponent.tactic]}
                            onSub={hud && canSub ? (uid) => openBoard(uid) : undefined}
                        />
                    </div>
                    {sceneSlow && !sceneReady && (
                        <button type="button" className="btn outline" onClick={() => setSceneKey((k) => k + 1)}>
                            {t('match.reload')}
                        </button>
                    )}
                    {halftime && (
                        <div className="ht-wrap" ref={halftimeRef} data-exit>
                            <HalftimePanel
                                match={match}
                                names={teamNames}
                                nameOf={(idx) => htNameAt(match, idx)}
                                coachTip={htCoach}
                                liga={liga}
                                canSub={canSub}
                                onSub={() => openBoard()}
                                onTactic={hud ? () => setHudSheet('tactic') : undefined}
                                suggest={
                                    htSuggest && {
                                        text: t('match.ht.suggest', {
                                            name: nameOf(htSuggest.uid),
                                            p: Math.round(htSuggest.energy * 100),
                                        }),
                                        onPick: () => openBoard(htSuggest.uid),
                                    }
                                }
                                mySubs={htSubs.map((o) => ({
                                    key: o.inUid,
                                    inName: nameOf(o.inUid),
                                    outName: nameOf(o.outUid),
                                    sprite: spriteOf(o.inUid),
                                    outSprite: spriteOf(o.outUid),
                                    onUndo: canChangeTactic ? () => undoSub(o) : undefined,
                                }))}
                                rivalSubs={rivalHtSubs(match, 1)}
                                colors={[hex(colors[0]), hex(colors[1])]}
                                onContinue={() => {
                                    setHalftime(false);
                                    EventBus.emit('match:resume');
                                }}
                            />
                        </div>
                    )}
                    {timeoutAt !== null && (
                        <div className="ht-wrap" data-exit>
                            <TimeoutPanel
                                canSub={canSub}
                                onSub={() => openBoard()}
                                onBack={() => {
                                    setTimeoutAt(null);
                                    EventBus.emit('match:resume');
                                }}
                            />
                        </div>
                    )}
                    {penPick !== null && (
                        <div className="ht-wrap" data-exit>
                            <PenaltyOrderPanel
                                takers={penaltyTakers()}
                                busy={pending}
                                onKeep={resumeFromPens}
                                onConfirm={async (order) => {
                                    // entra antes do apito final: o jogo é o mesmo, só a disputa muda
                                    await sendOrder(
                                        (tick) => ({ tick, team: 0, kind: 'penalties', order }),
                                        penPick - 1,
                                    );
                                    resumeFromPens();
                                }}
                            />
                        </div>
                    )}
                    {pendingSub && !halftime && <div className="sub-pending">{pendingSubText}</div>}
                    {pendingBoard && (
                        <div className="sub-pending">
                            {t('match.boardPending', { formation: formationText(pendingBoard.formation).name })}
                        </div>
                    )}
                </div>

                {hud ? (
                    <>
                        {jogoCoach}
                        {golpeCoach}
                        {/* ?lab=hud: 4 botões no lugar das abas; cada um abre a sua sheet (o estado fica à vista) */}
                        {/* no intervalo a barra sai (partida-cabine.css): Tática e Substituir moram no painel */}
                        <nav className="bc-hudbar" aria-label={t('match.coach.title')} inert={halftime}>
                            {(
                                [
                                    ['tactic', currentTactic, t('match.coach.tactic'), d.common.tactic[currentTactic]],
                                    ['board', 'sub', t('match.coach.hudSwap'), t('match.coach.board')],
                                    [
                                        'time',
                                        'timeout',
                                        t('match.coach.hudTime'),
                                        sideline.timeoutPending
                                            ? d.match.agency.timeoutPending
                                            : sideline.timeoutUsed
                                              ? d.match.agency.timeoutUsed
                                              : d.match.agency.timeoutPerHalf,
                                    ],
                                    [
                                        'feed',
                                        'feed',
                                        t('match.coach.feed'),
                                        lines[0] ? `${Math.floor(lines[0].minute)}'` : '',
                                    ],
                                ] as const
                            ).map(([k, icon, label, sub]) => (
                                <button
                                    key={k}
                                    type="button"
                                    className={`bc-hudbtn${hudSheet === k ? ' on' : ''}`}
                                    aria-haspopup="dialog"
                                    onClick={() => setHudSheet(k)}
                                >
                                    <HudIcon kind={icon} />
                                    <b>{label}</b>
                                    <small>{sub}</small>
                                </button>
                            ))}
                        </nav>
                        <Sheet
                            open={hudSheet !== null}
                            onClose={() => setHudSheet(null)}
                            title={
                                hudSheet === 'board'
                                    ? t('match.coach.hudSwap')
                                    : hudSheet === 'time'
                                      ? t('match.coach.hudTime')
                                      : hudSheet === 'feed'
                                        ? t('match.coach.feed')
                                        : t('match.coach.tactic')
                            }
                            className={`hud-sheet hud-${hudSheet ?? 'tactic'}`}
                        >
                            {hudSheet === 'tactic' && tacticControls}
                            {hudSheet === 'board' && pane('board')}
                            {hudSheet === 'time' && sidelineControls}
                            {hudSheet === 'feed' && (
                                <>
                                    <CoachTabs tabs={['feed', 'team']} active={hudFeedTab} onPick={setHudFeedTab} />
                                    {pane(hudFeedTab)}
                                </>
                            )}
                        </Sheet>
                    </>
                ) : (
                    <div
                        className={`panel bc-coach${open ? '' : ' closed'}`}
                        ref={coachRef}
                        onPointerDownCapture={auto.hold}
                    >
                        {jogoCoach}
                        {golpeCoach}
                        <CoachTabs tabs={tabs} active={open ? tab : null} onPick={pickTab} />
                        <div className="bc-fold" inert={!open}>
                            <div>
                                <div className={`bc-pane pane-${tab}`} role="tabpanel">
                                    {tab === 'tactic' ? tactics : pane(tab)}
                                </div>
                            </div>
                        </div>
                        {wide && tab !== 'feed' && lines.length > 0 && (
                            <div className="bc-recent">
                                <MatchFeed lines={lines.slice(0, 3)} colors={colors} />
                            </div>
                        )}
                    </div>
                )}

                <div className="bc-thumb" inert={hud && halftime}>
                    {!ended ? (
                        <>
                            {/* no apito a fileira inteira sai junta (velocidade, golpe máximo, pular): cada uma com a
                                sua cópia apagando no lugar (exit-motion.ts); sozinha, a do pular caía no lugar errado */}
                            <fieldset className="bc-seg speed-seg" aria-label={t('match.coach.speed')} data-exit>
                                {/* "Lances" (a velocidade) só aparece se for a escolhida nas Configurações: o nome é o da aba */}
                                {SPEEDS.filter((s) => s.value !== 'highlights' || settings.speed === 'highlights').map(
                                    (s) => (
                                        <button
                                            key={String(s.value)}
                                            type="button"
                                            className={speedNow === s.value ? 'on' : undefined}
                                            aria-pressed={speedNow === s.value}
                                            disabled={!sceneReady}
                                            onClick={() => setSpeed(s.value)}
                                            title={s.value === 'highlights' ? t('match.highlightsHint') : undefined}
                                        >
                                            {s.label || t('match.highlights')}
                                        </button>
                                    ),
                                )}
                            </fieldset>
                            {/* celular: o golpe máximo sempre à vista na barra fixa (na aba Tática ficava abaixo da quadra) */}
                            {!wide && <MaxThumb view={sideline} canAct={canMax && penPick === null} onMax={sendMax} />}
                            {/* Time Ultimate sem Pular: entrar e pular em série farmava Evolução (Miguel, 04/12/2026) */}
                            {!ultimate && (
                                <button
                                    type="button"
                                    className="bc-skip"
                                    // no apito some junto da fileira (exit-motion.ts), não seco
                                    data-exit="shrink"
                                    disabled={pending || !sceneReady || ligaSkip}
                                    aria-label={t('match.skip')}
                                    title={t('match.skip')}
                                    onClick={() => {
                                        // quem pula a partida e em qual (1ª copa?): base pra decidir o ritmo da 1ª partida
                                        track('match_skip', {
                                            stage: run.stage,
                                            mode: run.mode ?? null,
                                            liga,
                                            speed: String(settings.speed),
                                            first_cup: useGame.getState().records.cups === 0,
                                        });
                                        if (liga && ligaSeeds < LIGA_SEGMENTS) void skipLiga();
                                        else EventBus.emit('match:skip');
                                    }}
                                >
                                    <HudIcon kind="skip" />
                                    <span>{t('match.skip')}</span>
                                </button>
                            )}
                        </>
                    ) : ceremony ? (
                        <button
                            type="button"
                            className="btn ghost wide cer-skip"
                            onClick={() => EventBus.emit('match:ceremony-skip')}
                        >
                            {t('common.ui.skip')}
                            <HudIcon kind="skip" />
                        </button>
                    ) : (
                        <FinalCard
                            score={clock.score}
                            shootout={shootout}
                            names={teamNames}
                            colors={colors}
                            liga={liga}
                            heading={solo}
                            onGo={() =>
                                // título: o troféu cobre a quadra e a festa aparece embaixo
                                !solo && useGame.getState().run?.status === 'champion'
                                    ? playMoment('trofeu', () => go('result'))
                                    : ultimate
                                      ? go('ultimate')
                                      : // Semana Fora da Lei: câmera lenta e a cor some antes do MISSÃO CUMPRIDA / PERDEU (copa e Liga)
                                        slowmoExit(() => go(liga ? 'liga' : 'result'))
                            }
                        />
                    )}
                </div>
                {/* desktop: velocidade logo embaixo da narração e a tática por último (em 1280x720 a barra caía da tela) */}
                {wide && (
                    <div className="bc-deskbar compact" onPointerDownCapture={auto.hold}>
                        {tactics}
                    </div>
                )}
            </div>
        </>
    );
}
