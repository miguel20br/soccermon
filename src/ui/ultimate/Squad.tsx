import { useMemo, useState } from 'react';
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
    setMember as teamWith,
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
import { Chemistry, ChemWhyPanel, chemOf, Diamonds } from './Chemistry';
import { clubPos, Diff, fitOf, ratingAtSlot, useCardActions } from './Club';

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
 * Elenco: a prancheta da Copa com a química à vista (como no FC), com o mesmo toque da Copa: toque em dois pra trocar de
 * vaga, até com o banco. O 1º toque num titular destaca os parceiros dele (os outros apagam); no PC o "por que" da
 * química dele (Trocar, Banco, Ver carta) fica à direita, no celular sobe numa folha ao tocar de novo nele. Tocar de
 * novo num do banco abre a troca dele. O plano (capitão, tática, formação, bola parada) fica logo embaixo da quadra.
 */
export function Squad({ onPacks, onClub }: { onPacks: () => void; onClub: () => void }) {
    const { t, tn, d } = useT();
    const u = useGame((s) => s.ultimate);
    const setTeam = useGame((s) => s.ultimateTeam);
    const setMember = useGame((s) => s.ultimateSetMember);
    const clubName = useGame((s) => s.profile.clubName);
    const byUid = useMemo(() => new Map(u.cards.map((c) => [c.uid, c])), [u.cards]);
    const [slot, setSlot] = useState<number | null>(null);
    // a vaga marcada pelo 1º toque (a troca é o 2º toque noutra, como na Copa), a folha do porquê aberta no celular
    // (toque de novo no mesmo) e o Banco do titular (a folha com os 2 do banco)
    const [sel, setSel] = useState<SlotRef | null>(null);
    const [why, setWhy] = useState<number | null>(null);
    const [benchFor, setBenchFor] = useState<number | null>(null);
    const wide = useMedia(WIDE);
    const openCard = useCardModal((s) => s.open);
    // a ficha aberta pela quadra tem as mesmas ações da grade de Cartas (Evoluir, Comparar, Trancar…)
    const card = useCardActions(() => {});
    const order = u.team.order;
    const capUid = fieldCaptain(u.team);
    const cap = capUid ? byUid.get(capUid) : undefined;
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
    // a ficha de um titular aberta pela quadra: Trocar no lugar do Escalar (ele já joga; 01/12)
    const actionsOf = (c: PokemonInstance) => {
        const i = lineup.findIndex((p) => p.uid === c.uid);
        return card.actions(c, i >= 0 ? () => setSlot(i) : undefined);
    };
    const focusUid = focus === null ? null : (lineup[focus]?.uid ?? null);
    // a vaga em destaque é a do titular do painel (no PC, o capitão até tocar noutro)
    const lit = new Set(focus === null || !lineup[focus] ? [] : [focusUid!, ...chemWhy(ch, lineup, focus).partners]);
    const open = (ref: SlotRef) => {
        if (ref.zone === 'bench') return setSlot(orderIndex(ref.zone, ref.index));
        if (wide) return; // no PC o porquê já está à direita
        setWhy(ref.index);
        // a folha sobe embaixo; a quadra vai pro topo da tela pra ver quem acende
        document.querySelector('.ut-panel .vt-board')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    };
    // celular: Trocar, Banco e Ver carta fecham a folha do titular antes de abrir a sua (folha em cima de folha
    // deixava a de baixo aberta, já com o Pokémon que entrou)
    const fromWhy = (go: () => void) => () => {
        if (!wide) setWhy(null);
        go();
    };
    const whyActions = (i: number) => {
        const p = lineup[i];
        return (
            <>
                <button type="button" className="btn small" disabled={!!u.live} onClick={fromWhy(() => setSlot(i))}>
                    <HudIcon kind="reroll" />
                    {t('ultimate.why.swap')}
                </button>
                <button
                    type="button"
                    className="btn small"
                    disabled={!!u.live || order.length <= STARTERS}
                    onClick={fromWhy(() => setBenchFor(i))}
                >
                    <HudIcon kind="prev" />
                    {t('ultimate.why.bench')}
                </button>
                <button
                    type="button"
                    className="btn small"
                    onClick={fromWhy(() =>
                        openCard(p, { position: roles[i], captain: p.uid === capUid, actions: actionsOf(p) }),
                    )}
                >
                    <HudIcon kind="cards" />
                    {t('ultimate.why.card')}
                </button>
            </>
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
                lying={wide}
                lead={
                    <>
                        {wide && <TeamCard u={u} />}
                        <Chemistry u={u} onCard={(c) => openCard(c, { actions: actionsOf(c) })} />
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
                                            modalActions={actionsOf(lineup[shown])}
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
                onSelect={setSel}
                onOpen={open}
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
            {card.sheets}
            <SlotSheet
                i={benchFor}
                benchOnly
                onClose={() => setBenchFor(null)}
                onClub={() => {}}
                pos={d.common.posShort}
            />
            <SlotSheet
                i={slot}
                onClose={() => setSlot(null)}
                onClub={(pos) => {
                    setSlot(null);
                    clubPos(pos);
                    onClub();
                }}
                pos={d.common.posShort}
            />
        </>
    );
}

/**
 * "Trocar o ALA": as cartas do Clube (e as do time, que trocam de lugar) pela nota na vaga; primeiro quem tem a posição
 * como principal, depois a alternativa (até 98%), e fora de posição em cinza. "Todas" tira o filtro.
 */
function SlotSheet({
    i,
    onClose,
    onClub,
    pos,
    benchOnly,
}: {
    i: number | null;
    /** "Banco" do titular tocado: só os do banco, e quem é escolhido entra no lugar dele. */
    benchOnly?: boolean;
    onClose: () => void;
    onClub: (pos: ReturnType<typeof roleOf>) => void;
    pos: Record<string, string>;
}) {
    const { t } = useT();
    const u = useGame((s) => s.ultimate);
    const setMember = useGame((s) => s.ultimateSetMember);
    const [all, setAll] = useState(false);
    const role = i === null ? null : roleOf(u.team.formation, i);
    const cur = i === null ? undefined : u.cards.find((c) => c.uid === u.team.order[i]);
    const curN = cur && i !== null ? ratingAtSlot(cur, i, u) : 0;
    // a química do time se trocar por esta carta: a mesma troca do store (setMember) e a mesma conta da quadra (chemOf)
    const chemNow = chemTotal(chemOf(u).ch);
    const chemIf = (uid: string) => (i === null ? 0 : chemTotal(chemOf({ ...u, team: teamWith(u.team, i, uid) }).ch));
    const list =
        i === null
            ? []
            : u.cards
                  .filter((c) =>
                      benchOnly
                          ? u.team.order.indexOf(c.uid) >= STARTERS
                          : c.uid !== cur?.uid && (all || !role || fitOf(c, role) !== 'off'),
                  )
                  .map((c) => ({
                      c,
                      n: ratingAtSlot(c, i, u),
                      fit: role ? fitOf(c, role) : 'main',
                      chem: chemIf(c.uid),
                  }))
                  .sort((a, b) => b.n - a.n);
    const title =
        i === null || !cur
            ? ''
            : benchOnly
              ? t('ultimate.why.benchTitle', { name: viewInstance(cur).displayName })
              : role
                ? t('ultimate.club.slotTitle', { pos: pos[role], name: viewInstance(cur).displayName, n: curN })
                : t('ultimate.club.benchTitle', { name: viewInstance(cur).displayName, n: curN });
    return (
        <Sheet
            open={i !== null}
            onClose={() => {
                setAll(false);
                onClose();
            }}
            title={title}
            className="ut-slot-sheet"
        >
            {role && !benchOnly && (
                <div className="bc-seg">
                    <button
                        type="button"
                        aria-pressed={!all}
                        className={all ? undefined : 'on'}
                        onClick={() => setAll(false)}
                    >
                        {pos[role]}
                    </button>
                    <button
                        type="button"
                        aria-pressed={all}
                        className={all ? 'on' : undefined}
                        onClick={() => setAll(true)}
                    >
                        {t('ultimate.club.all')}
                    </button>
                </div>
            )}
            <ul className="ut-slot-list" key={String(all)}>
                {list.map(({ c, n, fit, chem }) => {
                    const v = viewInstance(c);
                    const k = u.team.order.indexOf(c.uid);
                    return (
                        <li key={c.uid}>
                            <button
                                type="button"
                                className={`ut-slot-row fit-${fit}`}
                                disabled={!!u.live}
                                onClick={() => {
                                    if (i !== null) setMember(i, c.uid);
                                    setAll(false);
                                    onClose();
                                }}
                            >
                                <MonIcon id={c.speciesId} shiny={c.shiny} />
                                <span>
                                    {v.displayName}
                                    {k >= 0 && !benchOnly && (
                                        <small className="muted"> · {t('ultimate.club.inTeam')}</small>
                                    )}
                                    <small className="ut-slot-chem">
                                        {t('ultimate.home.chem', { n: chem, max: STARTERS * 3 })}{' '}
                                        {chem !== chemNow && <Diff n={chem - chemNow} />}
                                    </small>
                                </span>
                                <small className="ut-slot-pos">
                                    {fit === 'off'
                                        ? t('ultimate.club.off')
                                        : `${pos[v.naturalPosition]}${fit === 'alt' ? ` ${t('ultimate.club.alt')}` : ''}`}
                                </small>
                                <b className="cb-num">{n}</b>
                                <Diff n={cur ? n - curN : null} />
                            </button>
                        </li>
                    );
                })}
            </ul>
            {!benchOnly && (
                <button type="button" className="btn ghost small" onClick={() => onClub(role)}>
                    {t('ultimate.club.seeClub')}
                </button>
            )}
        </Sheet>
    );
}

const roleOf = (formation: keyof typeof FORMATIONS, i: number) =>
    i < STARTERS ? FORMATIONS[formation].slots[i] : null;
