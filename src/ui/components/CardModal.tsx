import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { abilityEffect } from '../../engine/abilities';
import {
    type AttrKey,
    aerialLevel,
    aerialScore,
    POSITIONS,
    type Position,
    physiqueOf,
    positionRating,
    sizePercentile,
} from '../../engine/attributes';
import { MOVES, species } from '../../engine/data';
import { evolutionTarget, evoThreshold } from '../../engine/evolution';
import { instanceBase, type PokemonInstance, viewInstance } from '../../engine/instance';
import { itemSprite } from '../../engine/items';
import { linksOf } from '../../engine/links';
import { applyModifiers, attributeModifiers, cardAttributes, moveModifiers, moveUses } from '../../engine/modifiers';
import { DRAIN, moveProfile } from '../../engine/moves';
import {
    abilityDesc,
    abilityName,
    type Dict,
    fmt,
    itemDesc,
    itemName,
    linkText,
    modLabel,
    moveExplain,
    moveModLabel,
    moveName,
} from '../../i18n';
import { rich, useT } from '../../i18n/react';
import { useGame } from '../../store/game-store';
import { type CardAction, canPickMoves, showsMidEvo, useCardModal } from '../card-modal';
import { Sheet } from '../kit/Sheet';
import { ratingAt } from '../rating';
import { TYPE_COLOR } from '../type-colors';
import { EvoChain, evolutionStages, speciesCard } from './EvoChain';
import { FutCard } from './FutCard';
import { LinkChip } from './LinkChips';
import { HudIcon } from './MatchHud';
import { MaxSpecialSection } from './MaxSpecial';
import { MovePicker } from './MovePicker';
import { TypeBadge } from './PokeCard';
import { TaughtMark } from './TaughtMark';

const ALL_ATTRS: AttrKey[] = [
    'pace',
    'dribble',
    'shooting',
    'passing',
    'tackling',
    'strength',
    'positioning',
    'stamina',
    'goalkeeping',
];

function secondaryText(moveId: string, d: Dict): string | null {
    const sec = MOVES[moveId]?.secondary;
    if (!sec) return null;
    const tx = d.team.modal;
    const what = (sec.status && tx.secondary[sec.status]) || (sec.volatile && tx.secondary[sec.volatile]);
    if (!what) return sec.boosts ? tx.mayWeaken : null;
    const chance = Math.round(Math.min(65, sec.chance * 3 + 5));
    return fmt(tx.secondaryChance, { chance, what });
}

/** Carta completa: tudo sobre o Pokémon, com ações (escolher, pegar…). */
export function CardModal() {
    const { inst, position, captain, note, section, actions, extra, close } = useCardModal();
    // ficha de outra forma da Linha evolutiva, empilhada por cima: fechar volta pra esta, com as ações dela
    const [peek, setPeek] = useState<number | null>(null);
    const peekFrom = useRef<HTMLElement | null>(null);
    const movesRef = useRef<HTMLHeadingElement>(null);

    // o foco entra na folha (Sheet) ao abrir e volta pra quem abriu ao fechar
    const open = !!inst;
    useEffect(() => {
        if (!open) return;
        const back = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        return () => back?.focus({ preventScroll: true });
    }, [open]);

    // carta nova (ou fechou): a ficha empilhada da anterior não fica
    // biome-ignore lint/correctness/useExhaustiveDependencies: zera quando a carta muda
    useEffect(() => setPeek(null), [inst]);

    // aberta a partir de um golpe: já mostra a parte dos golpes
    useEffect(() => {
        if (inst && section === 'moves') movesRef.current?.scrollIntoView({ block: 'start' });
        if (inst && section === 'pick')
            document.querySelector('.card-modal .mpick')?.scrollIntoView({ block: 'start' });
    }, [inst, section]);

    if (!inst) return null;
    const openPeek = (id: number) => {
        if (peek === null)
            peekFrom.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        setPeek(id);
    };
    const closePeek = () => {
        setPeek(null);
        peekFrom.current?.focus({ preventScroll: true });
    };
    return (
        <>
            <Sheet open onClose={close} title={viewInstance(inst).displayName} className="card-modal">
                <CardBody
                    inst={inst}
                    position={position}
                    captain={captain}
                    note={note}
                    actions={actions}
                    extra={extra}
                    close={close}
                    movesRef={movesRef}
                    onPeek={openPeek}
                />
            </Sheet>
            {peek !== null && (
                <Sheet
                    key={peek}
                    open
                    onClose={closePeek}
                    title={species(peek).name}
                    className="card-modal card-modal-peek"
                >
                    <CardBody inst={speciesCard(peek)} actions={[]} close={closePeek} onPeek={openPeek} peek />
                </Sheet>
            )}
        </>
    );
}

/**
 * O miolo da carta completa. `peek`: a ficha da espécie aberta pela Linha evolutiva (sem barra de evolução nem
 * ações, que são da carta de baixo).
 */
function CardBody({
    inst: shown,
    position,
    captain,
    note,
    actions,
    extra,
    close,
    movesRef,
    onPeek,
    peek,
}: {
    inst: PokemonInstance;
    position?: Position;
    captain?: boolean;
    note?: string;
    actions: CardAction[];
    extra?: ReactNode;
    close: () => void;
    movesRef?: RefObject<HTMLHeadingElement | null>;
    onPeek: (id: number) => void;
    peek?: boolean;
}) {
    const run = useGame((s) => s.run);
    const dex = useGame((s) => s.dex);
    // escolher golpes (?lab=golpes-escolher): a ficha segue a carta do time, que muda ao trocar de golpe
    const canPick = canPickMoves(run, peek);
    const mine = canPick ? run?.picks.find((p) => p.uid === shown.uid) : undefined;
    const inst = mine ?? shown;
    const { t, tn, d, lang } = useT();
    const view = viewInstance(inst);
    const sp = view.species;
    const main = actions.some((a) => a.primary);
    const utCards = useGame((s) => s.ultimate.cards);
    const onUt = useGame((s) => s.screen === 'ultimate');
    const evoTarget = peek || !showsMidEvo(inst, utCards, onUt) ? null : evolutionTarget(inst.speciesId, inst.uid);
    const evoPct = Math.max(0, Math.min(100, Math.round(((inst.evo ?? 0) / evoThreshold(run?.sponsors)) * 100)));
    const abilityWorks = Object.keys(abilityEffect(inst.ability)).length > 0;
    const item = inst.item ?? null;
    // bônus/penalidades: os da carta + os do time (se ela está no seu elenco), a mesma regra do motor
    const picks = run?.picks ?? [];
    const lineup = (run?.lineup ?? []).map((u) => picks.find((p) => p.uid === u)).filter((p) => !!p);
    const onTeam = picks.some((p) => p.uid === inst.uid);
    const ctx = onTeam
        ? {
              lineup,
              rest: picks.filter((p) => !lineup.includes(p)),
              captain: picks.find((p) => p.uid === run?.captainUid) ?? null,
              role: position ?? null,
              sponsors: run?.sponsors,
          }
        : { role: position ?? null };
    const mods = attributeModifiers(inst, ctx);
    // o número é o que vale em campo e o ▲ quanto disso é bônus (Miguel, 09/11/2026)
    const card = cardAttributes(inst, ctx);
    const inField = applyModifiers(instanceBase(inst), mods, position ?? null);
    const ovrRole = position ?? view.naturalPosition;
    const cardOvr = positionRating(view.attributes, ovrRole);
    const fieldOvr = positionRating(inField, ovrRole);
    const moveMods = moveModifiers(inst);
    const physique = physiqueOf(sp);
    const body = d.common.body[sp.shape] ?? { label: physique.body, note: physique.note };

    return (
        <div className="card-modal-grid">
            <div className="card-modal-left">
                <FutCard inst={inst} position={position} captain={captain} inModal />
                <div className="row" style={{ gap: 4, justifyContent: 'center' }}>
                    {sp.types.map((t) => (
                        <TypeBadge key={t} type={t} />
                    ))}
                </div>
                <div className="muted center" style={{ fontSize: 11 }}>
                    {t('team.modal.dexLine', {
                        id: String(sp.id).padStart(3, '0'),
                        tier: d.common.tier[sp.tier],
                        level: inst.level,
                    })}
                </div>
                {evoTarget && (
                    <>
                        {/* a mesma barra da partida, com nome: a do quadro da escalação parecia fôlego */}
                        <div className="inspect-energy evo">
                            <span>{t('team.inspect.evolution')}</span>
                            <span className="bar">
                                <i style={{ width: `${evoPct}%` }} />
                            </span>
                            <b>{evoPct}%</b>
                        </div>
                        <div className="muted inspect-note">
                            {/* forma que ele ainda não viu fica em segredo, como a silhueta da Linha evolutiva */}
                            {dex[evoTarget]
                                ? t('team.modal.evoNote', { name: species(evoTarget).name })
                                : t('team.modal.evoNoteUnseen')}
                        </div>
                    </>
                )}
                {note && <div className="card-note">{note}</div>}
                {actions.length > 0 && (
                    // um botão gordo por tela: com uma ação principal (Escalar), as outras viram chips numa fileira
                    <div className={`modal-actions${main ? ' has-main' : ''}`}>
                        {actions.map((a) => (
                            <button
                                key={a.label}
                                type="button"
                                className={a.primary ? 'btn confirm' : main ? 'btn small k-chip' : 'btn'}
                                disabled={a.disabled}
                                onClick={() => {
                                    close();
                                    a.onClick();
                                }}
                            >
                                {a.label}
                            </button>
                        ))}
                    </div>
                )}
                {extra}
            </div>

            <div className="card-modal-right">
                <h3>{t('team.modal.positions')}</h3>
                <div className="pos-table">
                    {POSITIONS.map((p) => {
                        const r = ratingAt(inst, p);
                        return (
                            <div key={p} className={`pos-row ${r.fit}`}>
                                <span>{d.common.pos[p]}</span>
                                <b>{r.rating}</b>
                                <span className="muted">{d.team.modal.fit[r.fit]}</span>
                            </div>
                        );
                    })}
                </div>

                <h3>{t('team.modal.physique')}</h3>
                <p className="tactic-desc physique-line">
                    <b>{d.common.size[physique.size] ?? physique.size}</b> · {body.label}
                    {body.note && ` · ${body.note}`}
                    {' · '}
                    {t('team.modal.aerial', {
                        level: d.common.aerial[
                            aerialLevel(aerialScore(inField.strength, inField.positioning, sizePercentile(sp)))
                        ],
                    })}
                </p>

                {evolutionStages(sp).length > 1 && (
                    <>
                        <h3>{t('team.modal.evoChain')}</h3>
                        <EvoChain id={sp.id} dex={dex} onPick={onPeek} />
                    </>
                )}

                {linksOf(sp.id).length > 0 && (
                    <>
                        <h3>{t('team.modal.storySynergies')}</h3>
                        <div className="modal-links">
                            {linksOf(sp.id).map((l) => (
                                <div key={l.id} className="tactic-desc">
                                    {rich(d.team.modal.linkWith, {
                                        chip: <LinkChip def={l} />,
                                        names: l.groups
                                            .filter((g) => !g.includes(sp.id))
                                            .map((g) => species(g[0]).name)
                                            .join(', '),
                                        n: l.need,
                                        combo: linkText(l.id, lang).combo,
                                    })}
                                </div>
                            ))}
                        </div>
                    </>
                )}

                {mods.length > 0 && (
                    <>
                        <h3>{t('team.modal.mods')}</h3>
                        <div className="mod-list">
                            {mods.map((m) => {
                                const up = (m.add ?? 0) > 0 || (m.factor ?? 1) > 1;
                                return (
                                    <div key={m.label} className={`mod-row ${up ? 'up' : 'down'}`}>
                                        <HudIcon kind={up ? 'up' : 'down'} />
                                        {modLabel(m, lang)}
                                    </div>
                                );
                            })}
                        </div>
                    </>
                )}

                <h3>
                    {t('team.modal.attrs')}
                    {onTeam ? t('team.modal.attrsOnTeam') : ''}
                </h3>
                {/* a nota com o time (capitão, sinergias, Patrocínios): o número grande da carta é ela sozinha */}
                {onTeam && fieldOvr !== cardOvr && (
                    <p className="modal-field-ovr">
                        {t('team.modal.fieldOvr', { n: fieldOvr })}{' '}
                        <b className={fieldOvr > cardOvr ? 'up' : 'down'}>
                            {fieldOvr > cardOvr ? '+' : ''}
                            {fieldOvr - cardOvr}
                        </b>
                    </p>
                )}
                <div className="attrs modal-attrs">
                    {ALL_ATTRS.map((k) => {
                        const v = card.field[k];
                        const delta = card.bonus[k];
                        return (
                            <div className="attr" key={k}>
                                <span>{d.common.attr[k]}</span>
                                <span className="bar">
                                    <i
                                        style={{
                                            width: `${v}%`,
                                            background:
                                                v >= 80
                                                    ? '#58c26b'
                                                    : v >= 65
                                                      ? '#b6d94c'
                                                      : v >= 50
                                                        ? '#ffcb05'
                                                        : '#ff8a4c',
                                        }}
                                    />
                                </span>
                                <b>{v}</b>
                                {delta !== 0 && (
                                    <em className={`attr-mod ${delta > 0 ? 'up' : 'down'}`}>
                                        {delta > 0 ? `▲${delta}` : `▼${-delta}`}
                                    </em>
                                )}
                            </div>
                        );
                    })}
                </div>

                <h3 ref={movesRef}>{t('team.modal.moves')}</h3>
                <div className="move-details">
                    {inst.moves.map((m) => {
                        const data = MOVES[m];
                        const prof = moveProfile(m);
                        const sec = secondaryText(m, d);
                        const kindExplain = d.team.modal.kindExplain[prof.kind];
                        return (
                            <div key={m} className="move-detail" style={{ borderColor: TYPE_COLOR[data.type] }}>
                                <div className="row" style={{ gap: 6, justifyContent: 'space-between' }}>
                                    <b>
                                        {moveName(m)}
                                        <TaughtMark inst={inst} move={m} />
                                    </b>
                                    <span className="row" style={{ gap: 4 }}>
                                        <TypeBadge type={data.type} />
                                        <span className="pos-chip">{d.team.modal.kindName[prof.kind]}</span>
                                    </span>
                                </div>
                                <div className="tactic-desc">
                                    {moveExplain(m, lang) ??
                                        (DRAIN[m] ? `${kindExplain}${t('team.modal.drain')}` : kindExplain)}
                                </div>
                                {moveMods
                                    .filter((mm) => mm.moveId === m)
                                    .map((mm) => (
                                        <div key={mm.label} className={`mod-row ${mm.factor > 1 ? 'up' : 'down'}`}>
                                            <HudIcon kind={mm.factor > 1 ? 'up' : 'down'} />
                                            {moveModLabel(mm, lang)}
                                        </div>
                                    ))}
                                <div className="tactic-desc">
                                    {tn('team.modal.uses', moveUses(inst, m))}
                                    {t('team.modal.perMatch')}
                                    {data.power > 0 && t('team.modal.power', { n: data.power })}
                                    {sec && ` · ${sec}`}
                                </div>
                            </div>
                        );
                    })}
                </div>

                {mine && <MovePicker inst={mine} />}
                <MaxSpecialSection moves={inst.moves} speciesId={inst.speciesId} gk={ovrRole === 'GK'} />

                <h3>{t('team.modal.ability')}</h3>
                <p className="tactic-desc" style={{ margin: 0 }}>
                    <b style={{ color: 'var(--text)' }}>{abilityName(inst.ability)}</b>
                    {abilityWorks ? t('team.modal.abilityOn') : t('team.modal.abilityOff')} —{' '}
                    {abilityDesc(inst.ability, lang)}
                </p>

                {item && (
                    <>
                        <h3>{t('team.modal.item')}</h3>
                        <p className="tactic-desc card-item-row" style={{ margin: 0 }}>
                            <img className="pixel" src={itemSprite(item)} alt="" />
                            <span>
                                <b style={{ color: 'var(--text)' }}>{itemName(item)}</b> — {itemDesc(item, lang)}
                            </span>
                        </p>
                    </>
                )}
            </div>
        </div>
    );
}
