import { type CSSProperties, type ReactNode, useEffect, useState } from 'react';
import { useT } from '../../i18n/react';
import { dailyDay } from '../../store/daily';
import { useGame } from '../../store/game-store';
import { heldFichas, heldPacks, useReveal } from '../../store/reveal';
import { utNow } from '../../store/ultimate/clock';
import { evoReady } from '../../store/ultimate/evolutions';
import { eventAhead } from '../../store/ultimate/objectives';
import { BIG_FLOOR_N, FLOOR_METAL, PACK_MAX } from '../../store/ultimate/rules';
import { lastDayPrizes, seasonN } from '../../store/ultimate/season';
import {
    nextPackIn,
    type PackKind,
    packsReady,
    pendingFull,
    stackCount,
    type UtPick,
} from '../../store/ultimate/ultimate';
import { backTarget } from '../back-nav';
import { CountUp } from '../components/CountUp';
import { EvolutionOverlay } from '../components/EvolutionOverlay';
import { HudIcon, type HudIconKind } from '../components/MatchHud';
import { MenuHead } from '../components/MenuHead';
import { flyInto } from '../exit-motion';
import { ConfirmSheet } from '../kit/Sheet';
import { preloadWalkout } from '../kit/WalkoutStage';
import { metalLabel } from '../rarity';
import { Club, type ClubSeg } from './Club';
import { hms, useNow } from './clock';
import { draftBack } from './DraftMode';
import { ULTIMATE_OPENS_AT } from './flag';
import { FirstSteps, Goals } from './Goals';
import { Home, type UtTab } from './Home';
import { type UtOpened, UtPackMoment } from './PackMoment';
import { UtPickMoment, usePickName } from './PickMoment';
import { Play } from './Play';
import { PACK_NAME_KEY, PackImg, packArt } from './pack-art';
import { SeasonBar } from './Season';
import { Shop } from './Shop';

const TABS: UtTab[] = ['home', 'play', 'club', 'shop', 'goals'];
/**
 * O segmento do Clube (Elenco, Cartas, Pendentes) lembrado enquanto o jogo está aberto, como os filtros das Cartas: a
 * volta da partida monta o Time Ultimate de novo e o Clube reabria no Elenco.
 */
let lastSeg: ClubSeg = 'squad';

const TAB_ICON: Record<UtTab, HudIconKind> = {
    home: 'stadium',
    play: 'play',
    club: 'team',
    shop: 'bag',
    goals: 'medal',
};

/**
 * Time Ultimate (atrás de `?lab=ultimate`), no esqueleto do UT do FC (ut-menus-e-pendentes.md, opção B; ultimate-fc.md,
 * retorno de 09/11): Início (o hub em blocos), Jogar (os modos), Clube (Elenco, cartas e Pendentes), Loja e Metas, na
 * barra embaixo.
 */
export function Ultimate() {
    const { t, d } = useT();
    const go = useGame((s) => s.go);
    const u = useGame((s) => s.ultimate);
    const now = useNow();
    // entra sempre no Início (o destaque e o número na aba já avisam dos pacotes; retorno de 09/11)
    // (a volta da partida do Draft abre na aba Jogar, no Draft)
    const [tab, setTab] = useState<UtTab>(() => (draftBack.on ? 'play' : 'home'));
    const [seg, setSegNow] = useState<ClubSeg>(lastSeg);
    const setSeg = (s: ClubSeg) => {
        lastSeg = s;
        setSegNow(s);
    };
    // virou a temporada (ou a partida aberta acabou): zera o modo e guarda o legado
    const roll = useGame((s) => s.ultimateSeason);
    const n = seasonN(now);
    const live = !!u.live;
    // biome-ignore lint/correctness/useExhaustiveDependencies: `n` e `live` são o gatilho da virada
    useEffect(() => roll(), [n, live, roll]);
    // presente de Natal: não chega mais sozinho; abre no toque no presente do Ditto (DittoGift, no Início e nos Objetivos)
    // troca de aba volta pro topo (a barra embaixo é fixa; a página nova nasce do começo)
    // biome-ignore lint/correctness/useExhaustiveDependencies: `tab` é o gatilho
    useEffect(() => {
        window.scrollTo({ top: 0 });
    }, [tab]);
    // Loja: os pacotes têm walkout (Phaser). O Phaser e a cena rodam aqui, num momento ocioso, e não no toque do pacote
    // (era ~0,5 s de travada no 1º walkout). Rodar de novo é de graça (o navegador guarda o módulo)
    useEffect(() => {
        if (tab !== 'shop') return;
        (window.requestIdleCallback ?? ((cb: () => void) => window.setTimeout(cb, 300)))(() => {
            preloadWalkout().catch(() => undefined);
        });
    }, [tab]);
    // o pacote aberto (tela cheia por cima de tudo): da Loja ou do "Abrir agora" do pós-jogo
    const openMany = useGame((s) => s.ultimateOpenMany);
    const [pack, setPack] = useState<UtOpened | null>(null);
    const [pick, setPick] = useState<UtPick | null>(null);
    const [full, setFull] = useState(false);
    /** Abre `n` pacotes do tipo (sem `n` = todos dele); sem tipo = Abrir todos (os Grandes e depois os Mini). */
    const openKind = (kind?: PackKind, n?: number) => {
        if (pendingFull(useGame.getState().ultimate)) {
            setFull(true);
            return;
        }
        if (kind) {
            const r = openMany(kind, n);
            setPack(r && { ...r, kind });
            return;
        }
        // cada pacote leva o seu tipo: o PackMoment abre um de cada vez com a arte e o nome dele
        const packs = (['evbig', 'big', 'evmini', 'mini'] as const).flatMap((k) =>
            (openMany(k)?.packs ?? []).map((p) => ({ ...p, kind: k })),
        );
        const after = useGame.getState().ultimate;
        const left = packsReady(after, utNow()) + after.bigPacks + after.evMini + after.evBig;
        setPack(packs.length ? { packs, kind: 'mini', full: left > 0 && pendingFull(after) } : null);
    };
    /**
     * O verdão do Início sem time ("ABRA O 1º PACOTE"): abre os pacotes guardados ali mesmo e, ao fechar, emenda no
     * Pick guardado (o Seu primeiro craque); no fim o time já está nas vagas e o Início mostra o JOGAR. Sem pacote nem
     * Pick, vai pra Loja (comprar). Jornadas da 0.10.1: antes o verdão levava pra Loja, com 3 caminhos de uma vez.
     */
    const [chain, setChain] = useState(false);
    const nextPick = () => {
        const p = useGame.getState().ultimate.picks[0];
        setChain(false);
        if (p) setPick(p);
    };
    const openFirst = () => {
        const s = useGame.getState().ultimate;
        if (packsReady(s, utNow()) + s.bigPacks + s.evMini + s.evBig > 0) {
            setChain(!pendingFull(s));
            openKind();
        } else if (s.picks.length) setPick(s.picks[0]);
        else setTab('shop');
    };
    const toClub = (s: ClubSeg) => {
        setSeg(s);
        setTab('club');
    };
    const toPending = () => toClub('pending');
    // último dia da temporada com prêmio pendente: aviso uma vez por dia (Brasília), com atalho pros Pendentes
    const lastDay = lastDayPrizes(now, u.pending);
    const [warn, setWarn] = useState(false);
    const today = dailyDay(new Date(now));
    const warned = lastDay > 0;
    useEffect(() => {
        if (!warned) return;
        const key = 'soccermon-ut-lastday';
        try {
            if (localStorage.getItem(key) === today) return;
            localStorage.setItem(key, today);
        } catch {
            // sem storage: avisa a cada entrada
        }
        setWarn(true);
    }, [warned, today]);
    // a tela de prêmio (RewardReveal) leva o prêmio voando até as Fichas e a Loja: o número de lá muda quando ele chega
    const heldF = useReveal((s) => heldFichas(s.queue));
    const heldP = useReveal((s) => heldPacks(s.queue));
    const fichas = Math.max(0, u.fichas - heldF);
    // o número em cima da aba: o que espera você ali (como no FC)
    // guardar o pacote: as cartas voam até a aba Clube (onde elas ficam) e ela pula; o momento sai com fade por baixo
    const flyToClub = () =>
        flyInto(
            [...document.querySelectorAll('.ut-pack-moment .fut-card2')],
            document.querySelector('#ut-tab-club .ut-tab-ic'),
        );
    const count: Partial<Record<UtTab, number>> = {
        club: u.pending.length,
        home: lastDay,
        shop: Math.max(0, stackCount(u, now) - heldP),
        goals: u.evos.filter(evoReady).length,
    };
    const at = TABS.indexOf(tab);
    return (
        <div className="menu-screen ut ut-hub">
            <MenuHead
                // o nome no adesivo do cartão do menu de modos (ultimate.css), sem o ícone
                title={t('ultimate.title')}
                onBack={() => go(backTarget('ultimate') ?? 'home')}
                // "Prévia" só antes da estreia (dev e prévias); depois de 27/11 o modo é de verdade
                tag={utNow() < ULTIMATE_OPENS_AT ? t('ultimate.preview') : undefined}
                side={
                    // a carteira no canto de cima, em toda aba (como as moedas do FC)
                    <span className="ut-wallet" aria-live="polite">
                        <span className="k-res" role="img" aria-label={`${fichas} ${t('ultimate.fichas')}`}>
                            <HudIcon kind="coin" />
                            <b className="cb-num">
                                <CountUp to={fichas} />
                            </b>
                        </span>
                    </span>
                }
            />
            <div
                key={tab}
                className="ut-panel"
                role="tabpanel"
                id={`ut-panel-${tab}`}
                aria-labelledby={`ut-tab-${tab}`}
            >
                {tab === 'home' ? (
                    <Home
                        onTab={setTab}
                        onPending={toPending}
                        onSquad={() => toClub('squad')}
                        onOpenPacks={openFirst}
                        busy={!!pack || !!pick}
                    />
                ) : tab === 'play' ? (
                    <Play onPacks={() => setTab('shop')} />
                ) : tab === 'club' ? (
                    <Club seg={seg} onSeg={setSeg} onPacks={() => setTab('shop')} />
                ) : tab === 'shop' ? (
                    <Packs onOpen={openKind} onPick={setPick} />
                ) : (
                    <>
                        <SeasonBar />
                        <Goals />
                    </>
                )}
            </div>
            <nav className="ut-nav" aria-label={t('ultimate.title')}>
                <div className="ut-tabs" role="tablist" style={{ '--n': TABS.length, '--pos': at } as CSSProperties}>
                    <i className="ut-ind" aria-hidden />
                    {TABS.map((id) => (
                        <button
                            type="button"
                            role="tab"
                            key={id}
                            id={`ut-tab-${id}`}
                            aria-selected={tab === id}
                            aria-controls={`ut-panel-${id}`}
                            className={`ut-tab${tab === id ? ' on' : ''}`}
                            onClick={() => setTab(id)}
                        >
                            <span className="ut-tab-ic">
                                <HudIcon kind={TAB_ICON[id]} />
                                {/* o número rola (CountUp) e a bolinha sai encolhendo quando zera (exit-motion.ts) */}
                                {!!count[id] && (
                                    <i className="ut-dot ut-count" aria-hidden data-exit="shrink">
                                        <CountUp to={Math.min(99, count[id])} />
                                    </i>
                                )}
                            </span>
                            <span className="ut-tab-lbl">{d.ultimate.tabs[id]}</span>
                        </button>
                    ))}
                </div>
            </nav>
            {pack && (
                <UtPackMoment
                    key={pack.packs.map((p) => p.cards[0]?.uid).join()}
                    open={pack}
                    onClose={() => {
                        flyToClub();
                        setPack(null);
                        if (chain) nextPick();
                    }}
                    onPending={() => {
                        flyToClub();
                        setPack(null);
                        setChain(false);
                        toPending();
                    }}
                />
            )}
            {pick && <UtPickMoment key={pick.uid} pick={pick} onClose={() => setPick(null)} />}
            <ConfirmSheet
                open={full}
                onClose={() => setFull(false)}
                title={t('ultimate.pending.fullTitle')}
                text={t('ultimate.pending.fullText', { n: u.pending.length })}
                confirm={t('ultimate.pending.fullGo')}
                calm
                onConfirm={toPending}
            />
            <ConfirmSheet
                open={warn}
                onClose={() => setWarn(false)}
                title={t('ultimate.pending.lastDayTitle')}
                text={t('ultimate.pending.lastDayText', { n: lastDay })}
                confirm={t('ultimate.pending.lastDayGo')}
                calm
                onConfirm={toPending}
            />
            <EvolutionOverlay />
        </div>
    );
}

// --------------------------------------------------------------------------------------------------- pacotes

export type ShopSeg = 'mine' | 'buy';

/**
 * Loja (ultimate-fc.md, decidido em 09/11): abre em **Meus pacotes · N** (a pilha guardada, um tipo por linha com "x2",
 * Abrir 1 / Abrir todos, o relógio do grátis) e o outro segmento é **Comprar** (Mini, Pick e escolher carta, tudo com
 * Fichas, as chances). Nada abre sozinho: o pacote ganho espera aqui até a temporada virar.
 */
function Packs({ onOpen, onPick }: { onOpen: (kind?: PackKind, n?: number) => void; onPick: (p: UtPick) => void }) {
    const { t, d, lang } = useT();
    const u = useGame((s) => s.ultimate);
    const now = useNow();
    const [seg, setSeg] = useState<ShopSeg>('mine');
    const n = stackCount(u, now);
    const next = nextPackIn(u, now);
    const mini = packsReady(u, now);
    const packN = mini + u.bigPacks + u.evMini + u.evBig;
    const ahead = eventAhead(now);
    return (
        <>
            <div className="bc-seg ut-shop-seg" role="tablist">
                {(['mine', 'buy'] as const).map((id) => (
                    <button
                        type="button"
                        role="tab"
                        key={id}
                        aria-selected={seg === id}
                        className={seg === id ? 'on' : undefined}
                        onClick={() => setSeg(id)}
                    >
                        {id === 'mine' ? t('ultimate.stack.mine', { n }) : t('ultimate.stack.buy')}
                    </button>
                ))}
            </div>
            <div key={seg} className="ut-seg-panel">
                {seg === 'mine' ? (
                    <>
                        {n === 0 ? (
                            <section className="panel bc-surface ut-empty ut-stack-empty">
                                <b>{t('ultimate.stack.empty')}</b>
                                {next !== null && (
                                    <small className="ut-timer">
                                        <HudIcon kind="stopwatch" />
                                        {t('ultimate.packs.next', { time: hms(next) })}
                                    </small>
                                )}
                                <button type="button" className="btn" onClick={() => setSeg('buy')}>
                                    {t('ultimate.stack.toBuy')}
                                </button>
                            </section>
                        ) : (
                            <>
                                {/* o botão principal: todos os pacotes, um de cada vez com o resumo de cada (os Picks
                                são escolha, ficam na linha deles) */}
                                {packN > 1 && (
                                    <button
                                        type="button"
                                        className="btn confirm big ut-open-all"
                                        // abriu: sai encolhendo e a lista desliza pro lugar (exit-motion.ts)
                                        data-exit="shrink"
                                        onClick={() => onOpen()}
                                    >
                                        {t('ultimate.stack.openAll', { n: packN })}
                                    </button>
                                )}
                                <ul className="panel bc-surface ut-stack">
                                    {/* os Picks primeiro (é o mais gostoso), o mesmo tipo junto com "x2" */}
                                    {pickGroups(u.picks).map((g) => (
                                        <PickRow key={g[0].uid} picks={g} onPick={onPick} />
                                    ))}
                                    {mini > 0 && (
                                        <StackRow
                                            kind="mini"
                                            n={mini}
                                            title={t('ultimate.packs.mini')}
                                            hint={t('ultimate.stack.miniHint', { metal: metalLabel(FLOOR_METAL) })}
                                            onOpen={onOpen}
                                        >
                                            <small className="ut-timer">
                                                <HudIcon kind="stopwatch" />
                                                {next === null
                                                    ? t('ultimate.packs.full', { max: PACK_MAX })
                                                    : t('ultimate.stack.next', { time: hms(next), max: PACK_MAX })}
                                            </small>
                                        </StackRow>
                                    )}
                                    {/* os de Evento do Desafio de Natal: toda carta sai Evento */}
                                    {(['evbig', 'evmini'] as const).map(
                                        (k) =>
                                            u[k === 'evbig' ? 'evBig' : 'evMini'] > 0 && (
                                                <StackRow
                                                    key={k}
                                                    kind={k}
                                                    n={u[k === 'evbig' ? 'evBig' : 'evMini']}
                                                    title={t(PACK_NAME_KEY[k])}
                                                    hint={t('ultimate.stack.evHint')}
                                                    onOpen={onOpen}
                                                />
                                            ),
                                    )}
                                    {u.bigPacks > 0 && (
                                        <StackRow
                                            kind="big"
                                            n={u.bigPacks}
                                            title={t('ultimate.packs.big')}
                                            hint={t('ultimate.stack.bigHint', {
                                                n: BIG_FLOOR_N,
                                                metal: metalLabel(FLOOR_METAL),
                                            })}
                                            onOpen={onOpen}
                                        />
                                    )}
                                </ul>
                            </>
                        )}
                        {ahead && (
                            <p className="ut-rule ut-rule-event ut-stack-event">
                                <HudIcon kind="sparkle" />
                                {t('ultimate.stack.event', {
                                    name: d.ultimate.events[ahead.id] ?? ahead.id,
                                    from: dayMonth(ahead.start, lang),
                                    to: dayMonth(ahead.end - 1, lang),
                                })}
                            </p>
                        )}
                        <FirstSteps compact />
                        {n > 0 && mini === 0 && next !== null && (
                            <small className="ut-timer ut-stack-clock">
                                <HudIcon kind="stopwatch" />
                                {t('ultimate.packs.next', { time: hms(next) })}
                            </small>
                        )}
                    </>
                ) : (
                    <Shop />
                )}
            </div>
        </>
    );
}

/** Uma linha de Meus pacotes: a arte (a pilha, se tiver mais de um), o nome com "x2", o que vem dentro e Abrir. */
function StackRow({
    kind,
    n,
    title,
    hint,
    onOpen,
    children,
}: {
    kind: PackKind;
    n: number;
    title: string;
    hint: string;
    onOpen: (kind: PackKind, n?: number) => void;
    children?: ReactNode;
}) {
    const { t } = useT();
    return (
        <li className={`ut-stack-row is-${kind}`}>
            <StackArt art={packArt(kind)} n={n} />
            <span className="ut-stack-info">
                <b>
                    {title} {n > 1 && <span className="ut-stack-x cb-num">x{n}</span>}
                </b>
                <small>{hint}</small>
                {children}
            </span>
            <span className="ut-stack-acts">
                <button type="button" className="btn confirm" onClick={() => onOpen(kind, 1)}>
                    {t('ultimate.stack.open')}
                </button>
            </span>
        </li>
    );
}

/** A arte do pacote; com mais de um, o de trás aparece torto atrás do da frente. */
function StackArt({ art, n }: { art: string; n: number }) {
    return (
        <span className="ut-stack-art">
            <PackImg art={art} />
            {n > 1 && <PackImg art={art} />}
        </span>
    );
}

/** Picks iguais (mesma origem e regra) numa linha só. */
const pickGroups = (picks: readonly UtPick[]) => {
    const by = new Map<string, UtPick[]>();
    for (const p of picks) {
        const k = [p.from, p.ref, p.n, p.min, p.exact, p.type, p.event].join('|');
        by.set(k, [...(by.get(k) ?? []), p]);
    }
    return [...by.values()];
};

/** Uma linha de Pick em Meus pacotes: o pacote do Pick, o nome, a regra e Escolher. */
function PickRow({ picks, onPick }: { picks: UtPick[]; onPick: (p: UtPick) => void }) {
    const { t } = useT();
    const name = usePickName()(picks[0]);
    const p = picks[0];
    return (
        <li className={`ut-stack-row is-pick from-${p.from}`}>
            <StackArt art={packArt(p)} n={picks.length} />
            <span className="ut-stack-info">
                <b>
                    {name.title} {picks.length > 1 && <span className="ut-stack-x cb-num">x{picks.length}</span>}
                </b>
                <small>{name.hint}</small>
            </span>
            <span className="ut-stack-acts">
                <button type="button" className="btn confirm" onClick={() => onPick(p)}>
                    {t('ultimate.pick.open')}
                </button>
            </span>
        </li>
    );
}

/** "15/12" (Brasília); em inglês, "12/15". */
const dayMonth = (at: number, lang: string) => {
    const d = new Date(at - 3 * 3600e3);
    const [dd, mm] = [d.getUTCDate(), d.getUTCMonth() + 1].map((x) => String(x).padStart(2, '0'));
    return lang === 'en' ? `${mm}/${dd}` : `${dd}/${mm}`;
};
