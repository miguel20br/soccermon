import { type PointerEvent as ReactPointerEvent, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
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
import { usePixelFit } from '../ambientes/sprite-scale';
import { useCardModal } from '../card-modal';
import { Coach } from '../coach/Coach';
import { CountUp } from '../components/CountUp';
import { cardLook } from '../components/FormationBoard';
import { FutCard } from '../components/FutCard';
import { HudIcon } from '../components/MatchHud';
import { MonIcon } from '../components/MonIcon';
import { cardArt } from '../components/PokeCard';
import { useMedia, WIDE } from '../components/Prancheta';
import { SheetRow } from '../kit/controls';
import { Sheet } from '../kit/Sheet';
import { ratingAt } from '../rating';
import { reduceMotionOn } from '../reduce-motion';
import { LineupEditor } from '../screens/Lineup';
import { useSwapMotion } from '../swap-motion';
import { uiZoom } from '../ui-zoom';
import { Chemistry, ChemWhyPanel, chemOf, Diamonds } from './Chemistry';
import { useCardActions } from './Club';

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

/** Segurar o dedo num titular (celular) abre o porquê da química dele. */
const LONG_MS = 450;
/** Quanto o dedo anda antes de virar arrasto (ou de cancelar o segurar). */
const DRAG_PX = 8;
/** Na posição (principal ou alternativa) primeiro, fora dela depois. */
const FIT_RANK = { main: 0, alt: 0, off: 1 } as const;

/**
 * A faixa do Clube embaixo da quadra: as cartas fora do time. Com uma vaga marcada (`i`, na ordem do time), primeiro
 * quem joga na posição dela (principal ou alternativa, como a lista de Trocar), pela nota na vaga, e `chem` = quanto a química do time muda com ela lá (a mesma troca
 * do store e a mesma conta da quadra). Sem vaga, pela nota da carta.
 */
export function stripCards(u: UltimateSave, i: number | null) {
    const role = i === null || i >= STARTERS ? 'ANY' : FORMATIONS[u.team.formation].slots[i];
    const now = chemTotal(chemOf(u).ch);
    return u.cards
        .filter((c) => !u.team.order.includes(c.uid))
        .map((c) => ({
            c,
            r: ratingAt(c, role),
            chem: i === null ? 0 : chemTotal(chemOf({ ...u, team: teamWith(u.team, i, c.uid) }).ch) - now,
        }))
        .sort((a, b) => FIT_RANK[a.r.fit] - FIT_RANK[b.r.fit] || b.r.rating - a.r.rating);
}

export type StripTap = { slot: number } | { uid: string };
/**
 * Toque em dois, como na quadra: vaga marcada + carta da faixa = a carta entra na vaga; carta da faixa primeiro, ela
 * fica marcada e entra na próxima vaga tocada. `place` = a troca do store (vaga, carta), uma vez.
 */
export function stripTap(
    slot: number | null,
    held: string | null,
    tap: StripTap,
): { place?: [number, string]; held: string | null } {
    if ('uid' in tap)
        return slot === null ? { held: held === tap.uid ? null : tap.uid } : { place: [slot, tap.uid], held: null };
    return held ? { place: [tap.slot, held], held: null } : { held: null };
}

/** Nada teleporta: cada carta da troca sai de onde estava (`from`, a tela de antes) e desliza até o lugar novo. */
function flyFrom(room: HTMLElement, from: Map<string, DOMRect>) {
    for (const [uid, r] of from) {
        const el = room.querySelector<HTMLElement>(`[data-uid="${CSS.escape(uid)}"]`);
        if (!el) continue;
        // a que voltou pra faixa aparece nela (podia cair fora da rolagem)
        const sc = el.closest<HTMLElement>('.ut-strip-scroll');
        if (sc) sc.scrollLeft = el.offsetLeft - (sc.clientWidth - el.offsetWidth) / 2;
        if (!el.animate || reduceMotionOn()) continue;
        const b = el.getBoundingClientRect();
        const z = uiZoom(el);
        el.animate(
            [
                { translate: `${(r.left - b.left) / z}px ${(r.top - b.top) / z}px`, zIndex: 5 },
                { translate: '0 0', zIndex: 5 },
            ],
            { duration: 260, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
        );
    }
}

/** A vaga da quadra (ou do banco) do Elenco debaixo do ponto, e a posição dela no time. */
function slotAt(x: number, y: number): HTMLElement | null {
    return document.elementFromPoint(x, y)?.closest<HTMLElement>('.ut-panel .formation-board .slot[data-uid]') ?? null;
}

/**
 * Segurar o dedo num titular da quadra (celular): `onLong(uid)`, e o toque que viria ao soltar não conta (senão
 * marcava a vaga).
 */
function useLongPress(enabled: boolean, onLong: (uid: string) => void) {
    const cb = useRef(onLong);
    cb.current = onLong;
    useEffect(() => {
        if (!enabled) return;
        let timer = 0;
        let fired = false;
        let x = 0;
        let y = 0;
        const down = (e: PointerEvent) => {
            fired = false;
            clearTimeout(timer);
            const el = (e.target as Element).closest?.<HTMLElement>('.ut-panel .court .slot[data-uid]');
            if (!el) return;
            x = e.clientX;
            y = e.clientY;
            timer = window.setTimeout(() => {
                fired = true;
                cb.current(el.dataset.uid ?? '');
            }, LONG_MS);
        };
        const move = (e: PointerEvent) => {
            if (Math.hypot(e.clientX - x, e.clientY - y) > DRAG_PX) clearTimeout(timer);
        };
        const stop = () => clearTimeout(timer);
        const click = (e: MouseEvent) => {
            if (!fired) return;
            fired = false;
            e.stopPropagation();
            e.preventDefault();
        };
        // o menu do aparelho (copiar imagem) no segurar
        const menu = (e: Event) => {
            if ((e.target as Element).closest?.('.ut-panel .court .slot')) e.preventDefault();
        };
        document.addEventListener('pointerdown', down);
        document.addEventListener('pointermove', move);
        document.addEventListener('pointerup', stop);
        document.addEventListener('pointercancel', stop);
        document.addEventListener('click', click, true);
        document.addEventListener('contextmenu', menu);
        return () => {
            clearTimeout(timer);
            document.removeEventListener('pointerdown', down);
            document.removeEventListener('pointermove', move);
            document.removeEventListener('pointerup', stop);
            document.removeEventListener('pointercancel', stop);
            document.removeEventListener('click', click, true);
            document.removeEventListener('contextmenu', menu);
        };
    }, [enabled]);
}

/**
 * A faixa do Clube embaixo da quadra (rola de lado), com o visual das vagas da prancheta. Com uma vaga marcada, as
 * cartas se ordenam por ela e cada uma mostra quanto a química do time muda. Tocar numa carta (ou arrastar até uma
 * vaga) chama `onTap`/`onDrop`; quem decide a troca é o Elenco.
 */
function ClubStrip({
    u,
    slot,
    held,
    locked,
    onTap,
    onDrop,
}: {
    u: UltimateSave;
    slot: number | null;
    held: string | null;
    locked: boolean;
    onTap: (uid: string) => void;
    onDrop: (i: number, uid: string, from: DOMRect) => void;
}) {
    const { t } = useT();
    const list = useMemo(() => stripCards(u, slot), [u, slot]);
    const scroller = useRef<HTMLDivElement>(null);
    const track = useRef<HTMLDivElement>(null);
    usePixelFit(track);
    // marcou outra vaga: as cartas deslizam pra ordem nova (medidas na trilha, que rola junto) e a faixa volta pro começo
    useSwapMotion(track, list.map((x) => x.c.uid).join());
    useEffect(() => {
        if (slot === null) return;
        const behavior = reduceMotionOn() ? 'auto' : 'smooth';
        scroller.current?.scrollTo({ left: 0, behavior });
        // celular: a faixa sobe até a tela (ficava embaixo da dobra), se a vaga marcada continuar à vista
        const box = scroller.current?.getBoundingClientRect();
        const at = document.querySelector('.ut-panel .formation-board .slot.selected')?.getBoundingClientRect();
        // a barra de abas embaixo (no celular deitado ela fica do lado)
        const tabs = document.querySelector('.ut-tabs')?.getBoundingClientRect();
        const floor = tabs && tabs.top > window.innerHeight / 2 ? tabs.top : window.innerHeight;
        const need = box ? box.bottom - (floor - 8) : 0;
        if (box && at && need > 0 && at.top - need >= 0) window.scrollBy({ top: need, behavior });
    }, [slot]);
    // arrastar uma carta até a vaga: um fantasma segue o dedo; no toque, só o arrasto pra cima/baixo (de lado rola a faixa)
    const drag = useRef<{
        uid: string;
        id: number;
        x: number;
        y: number;
        el: HTMLElement;
        ghost?: HTMLElement;
        over?: HTMLElement | null;
    } | null>(null);
    const dragged = useRef(false);
    const drop = useRef(onDrop);
    drop.current = onDrop;
    useEffect(() => {
        const end = (e: PointerEvent, ok: boolean) => {
            const d = drag.current;
            if (!d || e.pointerId !== d.id) return;
            drag.current = null;
            if (!d.ghost) return;
            dragged.current = true;
            d.over?.classList.remove('drop');
            d.el.classList.remove('lifted');
            const at = ok ? slotAt(e.clientX, e.clientY) : null;
            const i = at ? useGame.getState().ultimate.team.order.indexOf(at.dataset.uid ?? '') : -1;
            const r = d.ghost.getBoundingClientRect();
            d.ghost.remove();
            if (i >= 0) drop.current(i, d.uid, r);
        };
        const move = (e: PointerEvent) => {
            const d = drag.current;
            if (!d || e.pointerId !== d.id) return;
            const dx = e.clientX - d.x;
            const dy = e.clientY - d.y;
            if (!d.ghost) {
                if (Math.hypot(dx, dy) < DRAG_PX) return;
                if (e.pointerType !== 'mouse' && Math.abs(dy) < Math.abs(dx)) {
                    drag.current = null;
                    return;
                }
                // o fantasma fica fora da rolagem (senão sumia ao sair da faixa), no mesmo lugar da carta
                const box = d.el.closest<HTMLElement>('.ut-strip');
                if (!box) return;
                const g = d.el.cloneNode(true) as HTMLElement;
                g.removeAttribute('data-uid');
                g.classList.add('ut-strip-ghost');
                const z = uiZoom(box);
                const a = d.el.getBoundingClientRect();
                const o = box.getBoundingClientRect();
                g.style.left = `${(a.left - o.left) / z}px`;
                g.style.top = `${(a.top - o.top) / z}px`;
                box.append(g);
                d.el.classList.add('lifted');
                d.ghost = g;
            }
            const z = uiZoom(d.ghost);
            d.ghost.style.translate = `${dx / z}px ${dy / z}px`;
            const over = slotAt(e.clientX, e.clientY);
            if (over !== d.over) {
                d.over?.classList.remove('drop');
                over?.classList.add('drop');
                d.over = over;
            }
        };
        const up = (e: PointerEvent) => end(e, true);
        const cancel = (e: PointerEvent) => end(e, false);
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', up);
        window.addEventListener('pointercancel', cancel);
        return () => {
            window.removeEventListener('pointermove', move);
            window.removeEventListener('pointerup', up);
            window.removeEventListener('pointercancel', cancel);
            drag.current?.ghost?.remove();
        };
    }, []);
    const down = (e: ReactPointerEvent<HTMLButtonElement>, uid: string) => {
        dragged.current = false;
        if (locked || e.button !== 0) return;
        drag.current = { uid, id: e.pointerId, x: e.clientX, y: e.clientY, el: e.currentTarget };
    };
    if (!list.length) return null;
    return (
        <section className="panel ut-strip" aria-label={t('ultimate.tabs.club')}>
            <div className="ut-strip-scroll" ref={scroller}>
                <div className="ut-strip-track" ref={track}>
                    {list.map(({ c, r, chem }) => {
                        const look = cardLook(c);
                        const art = cardArt(c);
                        const name = viewInstance(c).displayName;
                        return (
                            <button
                                key={c.uid}
                                type="button"
                                data-uid={c.uid}
                                className={`slot filled ${held === c.uid ? 'selected' : 'idle'} ${look.className}`}
                                style={look.style}
                                disabled={locked}
                                aria-pressed={held === c.uid}
                                aria-label={`${name} ${r.display}${chem ? ` · ${t('ultimate.strip.chem', { n: chem > 0 ? `+${chem}` : chem })}` : ''}`}
                                onPointerDown={(e) => down(e, c.uid)}
                                onClick={() => {
                                    if (!dragged.current) onTap(c.uid);
                                    dragged.current = false;
                                }}
                            >
                                <img
                                    className="pixel slot-pop"
                                    src={art.src}
                                    alt=""
                                    draggable={false}
                                    data-px="box"
                                    data-pad={art.pad || undefined}
                                />
                                <span className="slot-name">{name}</span>
                                <span className={`slot-rating ${r.fit}`}>
                                    {r.display}
                                    {r.fit === 'off' && <span className="slot-off">{t('team.board.off')}</span>}
                                </span>
                                {chem !== 0 && (
                                    <span className={`ut-strip-chem ${chem > 0 ? 'up' : 'down'}`} aria-hidden>
                                        <i />
                                        {chem > 0 ? `+${chem}` : `−${-chem}`}
                                    </span>
                                )}
                            </button>
                        );
                    })}
                </div>
            </div>
        </section>
    );
}

/**
 * Elenco: a prancheta da Copa com a química à vista (como no FC), com o mesmo toque da Copa: toque em dois pra trocar de
 * vaga, até com o banco. Embaixo da quadra, a faixa do Clube: vaga marcada + carta da faixa (ou arrastar a carta até a
 * vaga) e ela entra, sem lista nem folha. O 1º toque num titular destaca os parceiros dele (os outros apagam); no PC o
 * "por que" da química dele fica à direita, no celular sobe numa folha ao segurar o dedo nele. Tocar de novo no mesmo
 * abre a carta. O plano (capitão, tática, formação, bola parada) fica logo embaixo.
 */
export function Squad({ onPacks }: { onPacks: () => void }) {
    const { t, tn, d } = useT();
    const u = useGame((s) => s.ultimate);
    const setTeam = useGame((s) => s.ultimateTeam);
    const setMember = useGame((s) => s.ultimateSetMember);
    const clubName = useGame((s) => s.profile.clubName);
    const byUid = useMemo(() => new Map(u.cards.map((c) => [c.uid, c])), [u.cards]);
    // a vaga marcada pelo 1º toque (a troca é o 2º toque noutra, como na Copa), a carta da faixa marcada antes da vaga
    // e a folha do porquê aberta no celular (segurar o dedo no titular)
    const [sel, setSel] = useState<SlotRef | null>(null);
    const [held, setHeld] = useState<string | null>(null);
    const [why, setWhy] = useState<number | null>(null);
    const wide = useMedia(WIDE);
    const openCard = useCardModal((s) => s.open);
    // a ficha aberta pela quadra tem as mesmas ações da grade de Cartas (Evoluir, Comparar, Trancar…)
    const card = useCardActions(() => {});
    const order = u.team.order;
    const capUid = fieldCaptain(u.team);
    const cap = capUid ? byUid.get(capUid) : undefined;
    // a troca com a faixa: guarda onde as duas cartas estavam e, já com o time novo na tela, elas deslizam
    const fly = useRef<Map<string, DOMRect> | null>(null);
    const place = (i: number, uid: string, from?: DOMRect) => {
        const room = document.querySelector<HTMLElement>('.ut-panel .vt-room');
        const rects = new Map<string, DOMRect>();
        const a = from ?? room?.querySelector(`.ut-strip [data-uid="${CSS.escape(uid)}"]`)?.getBoundingClientRect();
        if (a) rects.set(uid, a);
        const out = order[i];
        const b = out && room?.querySelector(`.formation-board [data-uid="${CSS.escape(out)}"]`);
        if (b) rects.set(out, b.getBoundingClientRect());
        fly.current = rects;
        setMember(i, uid);
    };
    const orderKey = order.join();
    // biome-ignore lint/correctness/useExhaustiveDependencies: o time novo na tela é o gatilho
    useLayoutEffect(() => {
        const rects = fly.current;
        fly.current = null;
        const room = document.querySelector<HTMLElement>('.ut-panel .vt-room');
        if (rects && room) flyFrom(room, rects);
    }, [orderKey]);
    const slotIdx = sel ? orderIndex(sel.zone, sel.index) : null;
    const tap = (x: StripTap) => {
        if (u.live) return;
        const r = stripTap(slotIdx, held, x);
        setHeld(r.held);
        if (r.place) place(...r.place);
    };
    const lineupNow = order.slice(0, STARTERS);
    useLongPress(!wide, (uid) => {
        const i = lineupNow.indexOf(uid);
        if (i < 0) return;
        setWhy(i);
        // a folha sobe embaixo; a quadra vai pro topo da tela pra ver quem acende
        document.querySelector('.ut-panel .vt-board')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    });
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
    // a ficha de um titular aberta pela quadra: sem o Escalar (ele já joga; a troca é na quadra)
    const actionsOf = (c: PokemonInstance) =>
        card.actions(
            c,
            lineup.some((p) => p.uid === c.uid),
        );
    const focusUid = focus === null ? null : (lineup[focus]?.uid ?? null);
    // a vaga em destaque é a do titular do painel (no PC, o capitão até tocar noutro)
    const lit = new Set(focus === null || !lineup[focus] ? [] : [focusUid!, ...chemWhy(ch, lineup, focus).partners]);
    // tocar de novo no mesmo (ou no chip Carta): a carta dele; no PC o titular já está à direita
    const open = (ref: SlotRef) => {
        if (wide && ref.zone === 'lineup') return;
        const c = byUid.get(order[orderIndex(ref.zone, ref.index)] ?? '');
        if (c) openCard(c, { position: roles[ref.index], captain: c.uid === capUid, actions: actionsOf(c) });
    };
    // celular: Ver carta fecha a folha do titular antes de abrir a sua (nada de folha em cima de folha)
    const fromWhy = (go: () => void) => () => {
        if (!wide) setWhy(null);
        go();
    };
    const whyActions = (i: number) => {
        const p = lineup[i];
        return (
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
                // com uma carta da faixa marcada, o toque na vaga já é a troca
                onSelect={(ref) => (ref && held ? tap({ slot: orderIndex(ref.zone, ref.index) }) : setSel(ref))}
                onOpen={open}
                belowBoard={
                    <ClubStrip
                        u={u}
                        slot={slotIdx}
                        held={held}
                        locked={!!u.live}
                        onTap={(uid) => tap({ uid })}
                        onDrop={(i, uid, from) => {
                            setHeld(null);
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
            {card.sheets}
        </>
    );
}
