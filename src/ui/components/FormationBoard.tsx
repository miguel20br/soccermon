import { type CSSProperties, type ReactNode, useRef } from 'react';
import { species } from '../../engine/data';
import { evoThreshold } from '../../engine/evolution';
import { type FormationId, formationOf } from '../../engine/formations';
import { type PokemonInstance, viewInstance } from '../../engine/instance';
import { itemSprite } from '../../engine/items';
import { computeLinks } from '../../engine/links';
import { cardTypeOf, ESPECIAL_EVENT, editionOf, isNatalCard } from '../../engine/specials';
import { computeSynergies } from '../../engine/synergy';
import { useT } from '../../i18n/react';
import { type SlotRef, useGame } from '../../store/game-store';
import { usePixelFit } from '../ambientes/sprite-scale';
import { editionLabel, finishOf, METAL, metalOf } from '../rarity';
import { ratingAt } from '../rating';
import { useSwapMotion } from '../swap-motion';
import { TYPE_COLOR } from '../type-colors';
import { CountText } from './CountUp';
import { monoAura } from './LinkChips';
import { HudIcon } from './MatchHud';
import { natalArt } from './natal-art';
import { cardArt } from './PokeCard';

export type SlotState = 'idle' | 'selected' | 'target' | 'locked';

interface Props {
    formation: FormationId;
    lineup: string[];
    bench: string[];
    byUid: Map<string, PokemonInstance>;
    captainUid?: string | null;
    /** Pokémon "fantasma" mostrado nas vagas-alvo com a nota que teria ali. */
    preview?: PokemonInstance | null;
    /**
     * Pokémon selecionado: cada vaga da quadra fica verde (joga bem ali) ou vermelha (fora de posição),
     * com a nota que ele teria naquela vaga.
     */
    projection?: PokemonInstance | null;
    /**
     * A projeção é de quem entra no lugar de quem está lá (contratar na recompensa): a cor diz se melhora a vaga
     * (verde) ou piora (vermelho), e "fora" vem escrito quando ele joga fora de posição (A-09; antes o vermelho de
     * "fora de posição" lia como "pior").
     */
    projectionCompare?: boolean;
    stateOf?: (slot: SlotRef, uid: string) => SlotState;
    onSlot?: (slot: SlotRef, uid: string) => void;
    emptyLabel?: string;
    footer?: ReactNode;
    /** Selo extra no canto da vaga (ex.: quantos golpes o item da recompensa aproveita). */
    badgeOf?: (inst: PokemonInstance) => ReactNode;
    /** Vaga apagada (ex.: o item da recompensa não serve pra ele). */
    dimOf?: (inst: PokemonInstance) => boolean;
    /** Sufixo do aria-label de cada vaga ocupada (ex.: "abrir carta completa"). */
    slotAria?: (inst: PokemonInstance) => string;
    /** Quadra deitada (prancheta embaixo da partida no celular): o gol do time à esquerda, o ataque pra direita. */
    horizontal?: boolean;
    /** Quadra deitada espelhada: o gol do time à direita (o time 1 na quadra da partida). */
    mirror?: boolean;
    /** Nome de cada vaga do banco (sem = "Banco"); no draft do Duelo a 1ª é a do capitão. */
    benchLabels?: string[];
}

/**
 * O visual da carta numa vaga (metal pela nota, lendário, edições especiais), sem os atributos: as classes `sc` e as
 * cores (`--rar` o anel do metal, `--t1` a cor do Evento).
 */
export function cardLook(inst: PokemonInstance): { className: string; style: CSSProperties } {
    const tier = species(inst.speciesId).tier;
    const edition = editionOf(inst);
    const metal = metalOf(viewInstance(inst).overall);
    // anel na cor do metal da carta (lendário: creme e dourado)
    const ring = tier === 'legendary' ? '#f2d878' : METAL[metal].color;
    // Evento de lista (Semana Fora da Lei) não tem tipo: a vaga usa o pôr do sol neon da carta, não a cor da espécie
    // Evento de Natal: o papel de presente da carta (natal-art.ts), não a cor do Gelo
    const natal = isNatalCard(inst);
    const className = edition
        ? `sc sc-${edition}${inst.special?.event === ESPECIAL_EVENT ? ' sc-neon' : ''}${natal ? ' sc-natal' : ''}`
        : tier === 'legendary'
          ? 'sc sc-lendario'
          : `sc sc-${metal}${finishOf(tier) === 'brilhante' ? ' sc-brilhante' : ''}`;
    // Evento: a cor (e o fundo da vaga) é a do tipo do evento, não a do 1º tipo do Pokémon (Kabutops de Água, não de Pedra)
    return {
        className,
        style: {
            '--rar': ring,
            '--t1': TYPE_COLOR[cardTypeOf(inst)],
            ...(natal && natalArt(metal)),
        } as CSSProperties,
    };
}

/** Mini-quadra vertical com as vagas da formação + banco. Usada no draft, na escalação e nas recompensas. */
export function FormationBoard({
    formation,
    lineup,
    bench,
    byUid,
    captainUid,
    preview,
    projection,
    projectionCompare,
    stateOf,
    benchLabels,
    onSlot,
    emptyLabel: emptyProp,
    footer,
    badgeOf,
    dimOf,
    slotAria,
    horizontal,
    mirror,
}: Props) {
    const f = formationOf(formation);
    const { t, d } = useT();
    // nada teleporta: quem muda de vaga (troca, substituição) desliza do lugar antigo pro novo
    const boardRef = useRef<HTMLDivElement>(null);
    // GIF em pixel exato dentro da caixa de sempre (pixelFit)
    usePixelFit(boardRef);
    useSwapMotion(boardRef, `${formation}|${lineup.join()}|${bench.join()}|${horizontal}`, 320);
    const emptyLabel = emptyProp ?? t('team.board.empty');
    // barra de evolução: o limiar do seu time (Clube Formador baixa)
    const evoMax = evoThreshold(useGame((s) => s.run?.sponsors));
    // sinergia especial completa (os 3 pássaros, os 3 iniciais, Mew + Mewtwo): as cartas brilham juntas
    const aura = new Map<string, string>();
    for (const l of computeLinks(lineup.flatMap((u) => byUid.get(u) ?? []))) {
        if (l.full && l.def.special) for (const uid of l.members) aura.set(uid, l.def.id);
    }
    // monotipo: os do tipo brilham na cor dele (com 6 ou 7, o banco do tipo também)
    const squad = [...lineup, ...bench].flatMap((u) => byUid.get(u) ?? []);
    const mono = computeSynergies(
        lineup.flatMap((u) => byUid.get(u) ?? []),
        bench.flatMap((u) => byUid.get(u) ?? []),
    ).find((s) => s.mono);
    const monoUids = new Set(
        mono ? squad.filter((p) => species(p.speciesId).types.includes(mono.type)).map((p) => p.uid) : [],
    );

    const slot = (ref: SlotRef, uid: string, style?: CSSProperties) => {
        const role = ref.zone === 'bench' ? 'ANY' : f.slots[ref.index];
        const label =
            ref.zone === 'bench'
                ? (benchLabels?.[ref.index] ?? t('common.ui.bench'))
                : d.team.board.slot[f.slots[ref.index]];
        const fullLabel = ref.zone === 'bench' ? label : d.common.pos[f.slots[ref.index]];
        const state = stateOf?.(ref, uid) ?? 'idle';
        const inst = uid ? byUid.get(uid) : undefined;
        const ghost = !inst && state === 'target' ? preview : null;
        const shown = inst ?? ghost;
        // carta de Natal: o GIF com o gorro (pixelFit desconta as linhas a mais em cima)
        const art = shown && cardArt(shown);
        const r = shown ? ratingAt(shown, role) : null;
        const clickable = !!onSlot && state !== 'locked';
        // projeção do selecionado (não no banco nem na própria vaga dele)
        const proj = projection && ref.zone === 'lineup' && uid !== projection.uid ? ratingAt(projection, role) : null;
        const projGood = proj && (projectionCompare && r ? proj.rating > r.rating : proj.fit !== 'off');
        const projClass = proj ? (projGood ? ' proj-good' : ' proj-bad') : '';
        const tier = inst ? species(inst.speciesId).tier : null;
        const edition = inst ? editionOf(inst) : null;
        const card = inst ? cardLook(inst) : null;
        const look = card?.className ?? '';
        const rarStyle = card ? ({ ...style, ...card.style } as CSSProperties) : style;
        const dim = inst && dimOf?.(inst) ? ' dim' : '';
        const linkGlow = inst && ref.zone === 'lineup' && aura.has(inst.uid);
        const monoGlow = !!mono && !!inst && monoUids.has(inst.uid) && (ref.zone === 'lineup' || mono.mono! > 5);
        const glow = linkGlow ? ` aura aura-${aura.get(inst!.uid)}` : monoGlow ? ' aura aura-mono' : '';
        const glowStyle = !linkGlow && monoGlow ? monoAura(mono!.type) : undefined;
        return (
            <button
                type="button"
                key={`${ref.zone}-${ref.index}`}
                className={`slot ${inst ? 'filled' : 'empty'} ${state}${projClass}${tier ? ` rar-${tier}` : ''}${dim}${glow} ${look}`}
                style={glowStyle ? { ...rarStyle, ...glowStyle } : rarStyle}
                data-uid={inst?.uid}
                disabled={!clickable}
                onClick={() => onSlot?.(ref, uid)}
                aria-label={`${fullLabel}${inst ? `: ${viewInstance(inst).displayName}${slotAria ? slotAria(inst) : ''}` : ` (${emptyLabel})`}`}
            >
                <span className="pos-badge">{label}</span>
                {inst?.uid === captainUid && inst && <span className="captain-badge">C</span>}
                {inst && badgeOf?.(inst)}
                {proj && (inst || !ghost) && (
                    <span className={`proj-badge ${projGood ? 'good' : 'bad'}`}>
                        {proj.display}
                        {projectionCompare && proj.fit === 'off' && t('team.board.off')}
                    </span>
                )}
                {shown ? (
                    <>
                        {/* chave pelo uid: carta nova na vaga (contratou, ganhou, trocou de lugar) cai com um pulinho */}
                        <img
                            key={inst?.uid ?? 'ghost'}
                            className={`pixel${ghost ? ' ghost' : ' slot-pop'}`}
                            src={art?.src}
                            alt=""
                            data-px="box"
                            data-pad={art?.pad || undefined}
                        />
                        {inst && <span className="slot-name">{viewInstance(inst).displayName}</span>}
                        {r && (
                            <span className={`slot-rating ${r.fit}`}>
                                <CountText text={r.display} />
                                {r.fit === 'off' && <span className="slot-off">{t('team.board.off')}</span>}
                            </span>
                        )}
                        {inst?.item && <img className="pixel slot-item" src={itemSprite(inst.item)} alt="" />}
                        {inst?.evo && inst.evo > 0 ? (
                            <i
                                className="slot-evo"
                                title={t('team.board.evo', {
                                    n: Math.min(100, Math.round((inst.evo / evoMax) * 100)),
                                })}
                                style={{ '--evo': Math.min(1, inst.evo / evoMax) } as CSSProperties}
                            />
                        ) : null}
                        {edition && (
                            <span className={`slot-edition ed-${edition}`} title={editionLabel(edition)}>
                                <HudIcon kind="max" />
                            </span>
                        )}
                    </>
                ) : (
                    <span className="slot-empty">{emptyLabel}</span>
                )}
            </button>
        );
    };

    return (
        <div className={`formation-board${horizontal ? ' horizontal' : ''}`} ref={boardRef}>
            <div className="court">
                {lineup.map((uid, i) =>
                    slot(
                        { zone: 'lineup', index: i },
                        uid,
                        horizontal
                            ? { left: `${mirror ? f.ui[i][1] : 100 - f.ui[i][1]}%`, top: `${f.ui[i][0]}%` }
                            : { left: `${f.ui[i][0]}%`, top: `${f.ui[i][1]}%` },
                    ),
                )}
            </div>
            <div className="bench">{bench.map((uid, i) => slot({ zone: 'bench', index: i }, uid))}</div>
            {footer}
        </div>
    );
}
