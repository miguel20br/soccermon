import { useCallback, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { FORMATIONS } from '../../engine/formations';
import { type PokemonInstance, viewInstance } from '../../engine/instance';
import { useT } from '../../i18n/react';
import type { SlotRef } from '../../store/game-store';
import { useGame } from '../../store/game-store';
import { chemistry, chemTotal, chemWhy, diamondsOf } from '../../store/ultimate/chemistry';
import { STARTERS, TEAM_SIZE } from '../../store/ultimate/rules';
import {
    fieldCaptain,
    homeTeam,
    orderIndex,
    teamAverage,
    teamStrength,
    type UltimateSave,
} from '../../store/ultimate/ultimate';
import { useCardModal } from '../card-modal';
import { Coach } from '../coach/Coach';
import { CountUp } from '../components/CountUp';
import { FutCard } from '../components/FutCard';
import { HudIcon } from '../components/MatchHud';
import { MonIcon } from '../components/MonIcon';
import { useMedia, WIDE } from '../components/Prancheta';
import { SheetRow } from '../kit/controls';
import { Sheet } from '../kit/Sheet';
import { ratingAt } from '../rating';
import { LineupEditor } from '../screens/Lineup';
import { CardMenu, type MenuAt, useCardMenuTrigger } from './CardMenu';
import { Chemistry, ChemWhyPanel, chemOf, Diamonds } from './Chemistry';
import { useCardActions } from './Club';
import { ClubStrip, flyFrom } from './ClubStrip';
import { type StripTap, stripTap } from './club-pick';

/** Cartão do time em cima da prancheta (como o do FC): a nota do time grande, a química e a força. */
function TeamCard({ u }: { u: UltimateSave }) {
    const { t } = useT();
    const home = homeTeam(u, '', 0);
    const avg = teamAverage(home);
    const chem = chemTotal(chemistry(home.lineup, FORMATIONS[u.team.formation].slots, [], home.bench));
    return (
        <section className="panel bc-surface bc-stripe ut-teamcard" aria-live="polite">
            {/* os números rolam até o novo depois de uma troca (pulavam direto, 85 → 82) */}
            <b className="ut-teamcard-ovr cb-num">
                <CountUp to={avg} />
            </b>
            <span>
                <span className="bc-lbl">{t('ultimate.teamcard.ovr')}</span>
                <b>
                    <CountUp to={chem} format={(n) => t('ultimate.home.chem', { n, max: STARTERS * 3 })} />
                </b>
            </span>
            <span className="ut-teamcard-str">
                <span className="bc-lbl">{t('ultimate.teamcard.str')}</span>
                <b className="cb-num">
                    <CountUp to={Math.round(teamStrength(home))} />
                </b>
            </span>
        </section>
    );
}

/**
 * Elenco: a prancheta da Copa com a química à vista (como no FC). Toque (ou clique) marca a carta pra troca, na quadra,
 * no banco e no Clube; o 2º toque noutra troca as duas, no mesmo desmarca. Embaixo da quadra, a faixa do Clube (e a
 * grade dele, em "Ver todas"): vaga marcada + carta (ou arrastar a carta até a vaga) e ela entra, sem lista nem folha.
 * Botão direito, Shift+F10 ou segurar o dedo numa carta abre o menu dela (Ver carta, Química, Evoluir…). O 1º toque
 * num titular destaca os parceiros dele; no PC o "por que" da química dele fica à direita. O plano (capitão, tática,
 * formação, bola parada) fica logo embaixo.
 */
export function Squad({ onPacks }: { onPacks: () => void }) {
    const { t, tn, d } = useT();
    const u = useGame((s) => s.ultimate);
    const setTeam = useGame((s) => s.ultimateTeam);
    const setMember = useGame((s) => s.ultimateSetMember);
    const clubName = useGame((s) => s.profile.clubName);
    const byUid = useMemo(() => new Map(u.cards.map((c) => [c.uid, c])), [u.cards]);
    // a vaga marcada pelo 1º toque (a troca é o 2º toque noutra, como na Copa), a carta do Clube marcada antes da vaga,
    // o titular da química (a folha no celular, a coluna da direita no PC), a grade do Clube aberta e o menu da carta
    const [sel, setSel] = useState<SlotRef | null>(null);
    const [held, setHeld] = useState<string | null>(null);
    const [why, setWhy] = useState<number | null>(null);
    const [all, setAll] = useState(false);
    const [menu, setMenu] = useState<MenuAt | null>(null);
    const wide = useMedia(WIDE);
    const openCard = useCardModal((s) => s.open);
    // o menu da carta tem as mesmas ações da grade de Cartas (Evoluir, Comparar, Trancar…)
    const card = useCardActions(() => {});
    const order = u.team.order;
    const capUid = fieldCaptain(u.team);
    const cap = capUid ? byUid.get(capUid) : undefined;
    // a troca com o Clube: guarda onde as duas cartas estavam e, já com o time novo na tela, elas deslizam; a grade fecha
    const fly = useRef<{ rects: Map<string, DOMRect>; show: string } | null>(null);
    const place = (i: number, uid: string, from?: DOMRect) => {
        const room = document.querySelector<HTMLElement>('.ut-panel .vt-room');
        const rects = new Map<string, DOMRect>();
        const a = from ?? room?.querySelector(`.ut-strip [data-uid="${CSS.escape(uid)}"]`)?.getBoundingClientRect();
        if (a) rects.set(uid, a);
        const out = order[i];
        const b = out && room?.querySelector(`.formation-board [data-uid="${CSS.escape(out)}"]`);
        if (b) rects.set(out, b.getBoundingClientRect());
        fly.current = { rects, show: uid };
        setHeld(null);
        setAll(false);
        setMember(i, uid);
    };
    const orderKey = order.join();
    // biome-ignore lint/correctness/useExhaustiveDependencies: o time novo na tela é o gatilho
    useLayoutEffect(() => {
        const f = fly.current;
        fly.current = null;
        const room = document.querySelector<HTMLElement>('.ut-panel .vt-room');
        if (f && room) flyFrom(room, f.rects, f.show);
    }, [orderKey]);
    const slotIdx = sel ? orderIndex(sel.zone, sel.index) : null;
    const tap = (x: StripTap) => {
        if (u.live) return;
        const r = stripTap(slotIdx, held, x);
        setHeld(r.held);
        if (r.place) place(...r.place);
    };
    useCardMenuTrigger((at) => setMenu((m) => (m?.uid === at.uid ? m : at)));
    const closeMenu = useCallback(() => setMenu(null), []);
    if (order.length < STARTERS)
        return (
            <section className="panel ut-empty">
                <b>{tn('ultimate.team.need', STARTERS - order.length)}</b>
                <p className="muted">{t('ultimate.team.needHint')}</p>
                <button type="button" className="btn" onClick={onPacks}>
                    {t('ultimate.play.toPacks')}
                </button>
            </section>
        );
    const name = (uid: string) => viewInstance(byUid.get(uid)!).displayName;
    const { lineup, roles, ch } = chemOf(u);
    const dia = new Map(ch.players.map((p) => [p.uid, diamondsOf(p.chem)]));
    // no PC a coluna da direita mostra sempre um titular (o capitão, até tocar noutro); só o toque apaga os outros
    const capIndex = Math.max(
        0,
        lineup.findIndex((p) => p.uid === capUid),
    );
    const focus = why ?? (sel?.zone === 'lineup' ? sel.index : null);
    const shown = focus ?? (wide && !sel ? capIndex : null);
    const focusUid = focus === null ? null : (lineup[focus]?.uid ?? null);
    // a vaga em destaque é a do titular do painel (no PC, o capitão até tocar noutro)
    const lit = new Set(focus === null || !lineup[focus] ? [] : [focusUid!, ...chemWhy(ch, lineup, focus).partners]);
    const see = (c: PokemonInstance) => {
        const i = lineup.findIndex((p) => p.uid === c.uid);
        openCard(c, { position: roles[i], captain: c.uid === capUid, actions: card.actions(c, true) });
    };
    // o menu da carta: Ver carta, a química (titular) e as ações da ficha (sem o Escalar: a troca é no toque)
    const menuOf = (uid: string) => {
        const c = byUid.get(uid);
        if (!c) return null;
        const i = lineup.findIndex((p) => p.uid === uid);
        return {
            title: viewInstance(c).displayName,
            items: [
                { label: t('ultimate.why.card'), icon: 'cards' as const, onClick: () => see(c) },
                ...(i >= 0 ? [{ label: t('ultimate.menu.chem'), icon: 'max' as const, onClick: () => setWhy(i) }] : []),
                ...card.actions(c, true),
            ],
        };
    };
    // o chip Carta (celular, com uma vaga marcada): o mesmo menu, pra quem não segura o dedo
    const menuAt = (ref: SlotRef) => {
        const uid = order[orderIndex(ref.zone, ref.index)] ?? '';
        const el = document.querySelector<HTMLElement>(`.ut-panel .formation-board [data-uid="${CSS.escape(uid)}"]`);
        if (el) setMenu({ uid, el });
    };
    // celular: Ver carta fecha a folha do titular antes de abrir a sua (nada de folha em cima de folha)
    const fromWhy = (go: () => void) => () => {
        if (!wide) setWhy(null);
        go();
    };
    const whyActions = (i: number) => {
        const p = lineup[i];
        return (
            <button type="button" className="btn small" onClick={fromWhy(() => see(p))}>
                <HudIcon kind="cards" />
                {t('ultimate.why.card')}
            </button>
        );
    };
    return (
        <>
            {!wide && <TeamCard u={u} />}
            <Coach id="utClube" targets={['.ut-panel .court .slot.filled:last-of-type', '.ut-teamcard']} />
            <LineupEditor
                title={t('team.lineup.title', { team: clubName || t('ultimate.title') })}
                formation={u.team.formation}
                lineup={order.slice(0, STARTERS)}
                bench={order.slice(STARTERS, TEAM_SIZE)}
                byUid={byUid}
                // a braçadeira só vale em quadra: capitão no banco não leva o "C" (nem o aviso; a linha pede outro)
                captainUid={capUid}
                tactic={u.team.tactic}
                cornerPlan={u.team.corner}
                cornerTakerUid={u.team.cornerTakerUid}
                locked={!!u.live}
                badgeOf={(inst) => dia.has(inst.uid) && <Diamonds n={dia.get(inst.uid)!} />}
                focusUid={shown === null ? null : (lineup[shown]?.uid ?? null)}
                dimOf={lit.size ? (inst) => !lit.has(inst.uid) : undefined}
                noSynergies
                quickPick
                quiet
                lying={wide}
                lead={
                    <>
                        {wide && <TeamCard u={u} />}
                        <Chemistry u={u} onCard={(c) => openCard(c, { actions: card.actions(c) })} />
                    </>
                }
                aside={
                    wide ? (
                        <section className="panel bc-surface ut-focus">
                            {shown !== null && lineup[shown] ? (
                                <ChemWhyPanel
                                    u={u}
                                    i={shown}
                                    head={
                                        <FutCard
                                            inst={lineup[shown]}
                                            size="sm"
                                            position={roles[shown]}
                                            captain={lineup[shown].uid === capUid}
                                            modalActions={card.actions(lineup[shown], true)}
                                        />
                                    }
                                    actions={whyActions(shown)}
                                />
                            ) : (
                                <small className="muted">{t('ultimate.why.hint')}</small>
                            )}
                        </section>
                    ) : null
                }
                onFormation={(formation) => setTeam({ formation })}
                onSwap={(a, b) => setMember(orderIndex(a.zone, a.index), order[orderIndex(b.zone, b.index)])}
                // com uma carta do Clube marcada, o toque na vaga já é a troca; outra vaga troca a química da direita
                onSelect={(ref) => {
                    setWhy(null);
                    if (ref && held) tap({ slot: orderIndex(ref.zone, ref.index) });
                    else setSel(ref);
                }}
                onMenu={menuAt}
                belowBoard={
                    <ClubStrip
                        u={u}
                        slot={slotIdx}
                        held={held}
                        locked={!!u.live}
                        open={all}
                        onAll={setAll}
                        onTap={(uid) => tap({ uid })}
                        onDrop={(i, uid, from) => {
                            if (!u.live) place(i, uid, from);
                        }}
                    />
                }
                onTactic={(tactic) => setTeam({ tactic })}
                onCorner={(p) =>
                    setTeam({
                        ...(p.cornerPlan && { corner: p.cornerPlan }),
                        ...(p.cornerTakerUid !== undefined && { cornerTakerUid: p.cornerTakerUid }),
                    })
                }
                side={null}
                planBelow
                // o capitão numa linha que abre a folha com os 5 titulares, como Tática e Formação logo abaixo
                plan={
                    <SheetRow
                        className="vt-row"
                        icon="armband"
                        label={cap ? `${t('ultimate.team.captain')}: ${name(cap.uid)}` : t('ultimate.team.captainNone')}
                        title={t('ultimate.team.captain')}
                    >
                        {(close) => (
                            <ul className="ut-slot-list">
                                {order.slice(0, STARTERS).map((uid, i) => {
                                    const c = byUid.get(uid)!;
                                    const on = uid === capUid;
                                    // a nota na vaga em que ele joga, a mesma da quadra ("32 · fora"), não a da carta
                                    const role = FORMATIONS[u.team.formation].slots[i];
                                    const r = ratingAt(c, role);
                                    return (
                                        <li key={uid}>
                                            <button
                                                type="button"
                                                className={`ut-slot-row ut-cap-pick fit-${r.fit}${on ? ' on' : ''}`}
                                                aria-pressed={on}
                                                disabled={!!u.live}
                                                onClick={() => {
                                                    setTeam({ captainUid: uid });
                                                    close();
                                                }}
                                            >
                                                <MonIcon id={c.speciesId} shiny={c.shiny} />
                                                <span>{name(uid)}</span>
                                                <small className="ut-slot-pos">
                                                    {d.common.posShort[role]}
                                                    {r.fit === 'off' && ` · ${t('ultimate.club.off')}`}
                                                </small>
                                                <b className="cb-num">{r.display}</b>
                                                {on ? <HudIcon kind="armband" /> : <i aria-hidden />}
                                            </button>
                                        </li>
                                    );
                                })}
                            </ul>
                        )}
                    </SheetRow>
                }
            />
            {!wide && (
                <Sheet
                    open={why !== null && !!lineup[why]}
                    onClose={() => setWhy(null)}
                    title={why !== null && lineup[why] ? name(lineup[why].uid) : ''}
                    className="ut-why-sheet"
                >
                    {why !== null && <ChemWhyPanel u={u} i={why} actions={whyActions(why)} />}
                </Sheet>
            )}
            <CardMenu at={menu} render={menuOf} onClose={closeMenu} />
            {card.sheets}
        </>
    );
}
