import { lazy, Suspense, useState } from 'react';
import { formationOf } from '../../engine/formations';
import { type PokemonInstance, viewInstance } from '../../engine/instance';
import { itemSprite } from '../../engine/items';
import type { Reward as RewardDef } from '../../engine/rewards';
import type { ShopOffer } from '../../engine/shop';
import { editionOf } from '../../engine/specials';
import { walkoutPick } from '../../game/walkout-plan';
import { clubName, itemDesc, itemName, moveFutsal, moveName, sponsorText, typeName } from '../../i18n';
import { useT } from '../../i18n/react';
import { type RunState, stoneToBag, useGame } from '../../store/game-store';
import { currentNode, isLong } from '../../store/long-cup';
import { ROTA_VALUES, rewardRerollable, skipEvoTarget, skipTagOf } from '../../store/long-events';
import { isNovo } from '../../store/profile';
import { useCardModal } from '../card-modal';
import { CardPack, isBigCard, packLookOf } from '../components/CardPack';
import { DittoMask } from '../components/DittoMask';
import { FitDesc } from '../components/FitDesc';
import { FormationBoard } from '../components/FormationBoard';
import { ExpandIcon, FutCard } from '../components/FutCard';
import { HudIcon } from '../components/MatchHud';
import { NovoSeal } from '../components/NovoSeal';
import { SponsorCard, SponsorSlots } from '../components/SponsorCard';
import { StoneMark } from '../components/StoneMark';
import { TmCard, TmTeachPanel } from '../components/TmTeach';
import { TypeIcon } from '../components/TypeIcon';
import { Tip, tipSeq, useFirstCup } from '../help/Tip';
import { type ItemFit, itemFit } from '../item-fit';
import { SheetRow } from '../kit/controls';
import { Sheet } from '../kit/Sheet';
import { Stage } from '../kit/Stage';
import { readCount, writeCount } from '../local-count';
import { rewardGains } from '../reward-gain';
import { useHeld } from '../use-held';

// o walkout (e a cena do Phaser dele) só baixa quando a recompensa tem carta de edição, como no Mercado
const loadWalkout = () => import('../kit/WalkoutStage');
const Walkout = lazy(() => loadWalkout().then((m) => ({ default: m.Walkout })));

/** Quantas telas de recompensa a pessoa já abriu (neste navegador): da 7ª em diante, a abertura é rápida. */
const PACKS_KEY = 'soccermon-packs-opened';
const FAST_AFTER = 6;

const rewardKey = (r: RewardDef) =>
    r.kind === 'item' ? r.item : r.kind === 'tm' ? `tm-${r.move}` : r.kind === 'sponsor' ? `sp-${r.id}` : r.inst.uid;

/** Selo "quantos golpes este item aproveita": ícone do tipo (ou do item) + número; `full` mostra o texto. */
function FitBadge({ fit, item, text, full }: { fit: ItemFit; item: string; text: string; full?: boolean }) {
    return (
        <span className={`fit-badge${fit.count === 0 ? ' none' : ''}${full ? ' full' : ''}`} title={text}>
            {fit.type ? <TypeIcon type={fit.type} /> : <img className="pixel" src={itemSprite(item)} alt="" />}
            {full ? text : fit.count}
        </span>
    );
}

/**
 * Recompensa após vitória (estilo Slay the Spire): 1 de 3 — reforço para o banco, item, MT do ginásio ou, no arcade,
 * às vezes um Patrocínio —, ou pular e ganhar +1 reroll.
 */
export function Reward() {
    const { run: live, claimReward, skipReward, rerollReward, dex } = useGame();
    const run = useHeld(live?.status === 'reward' ? live : null);
    const [chosen, setChosen] = useState<number | null>(null);
    const { lang, t } = useT();
    const firstCup = useFirstCup();
    // a festa encurta: da 7ª tela de recompensa em diante, o pacote abre rápido e as cartas saem quase juntas
    const [fast] = useState(() => (readCount(PACKS_KEY) ?? 0) >= FAST_AFTER);
    // walkout da carta de edição: o uid tocando agora e os que já tocaram (sortear de novo traz cartas novas)
    const [walkOn, setWalkOn] = useState<string | null>(null);
    const [walked, setWalked] = useState<string[]>([]);
    if (run?.status !== 'reward') return null;
    const countOpen = () => writeCount(PACKS_KEY, (readCount(PACKS_KEY) ?? 0) + 1);
    const mons = run.rewards.flatMap((r) => (r.kind === 'pokemon' ? [r.inst] : []));
    // pacote ganho com carta de edição (Shiny, Destaque, Ícone, Evento): o mesmo walkout do pacote do Mercado, depois
    // do leque (ideia de playtester, 07/12/2026). Ouro sem edição fica no leque: sai quase toda vitória no fim da copa
    const editions = mons.filter((m) => editionOf(m));
    const walker = editions[walkoutPick(editions)] as PokemonInstance | undefined;
    const held = !!walker && !walked.includes(walker.uid);
    // treino de técnica da Rota (ninguém evolui): pacote do treino, só itens
    const training = isLong(run) && !run.group && currentNode(run)?.kind === 'treino';
    // Rota: o prêmio da casa (MT, item, carta rara; numa Rota antiga, depois do 1 de 3 do rival)
    const rotaPrize = isLong(run) && !run.group && !run.rivalPick;

    const byUid = new Map(run.picks.map((p) => [p.uid, p]));
    const toBag = stoneToBag(run);
    // Rota: o que o Pular dá, à vista no botão (Dispensar o rival: +₽2)
    const tag = skipTagOf(run);
    const evoMon = tag === 'evo' ? skipEvoTarget(run) : undefined;
    const tagText = tag
        ? t(`reward.skipTag.${tag}`, {
              n:
                  tag === 'dispensar'
                      ? ROTA_VALUES.dismiss
                      : tag === 'money'
                        ? ROTA_VALUES.skipMoney
                        : ROTA_VALUES.skipRerolls,
              name: evoMon ? viewInstance(evoMon).displayName : '',
          })
        : '';
    const skipLabel = t(run.rivalPick ? 'reward.skipRival' : tag ? 'reward.skipShort' : 'reward.skip');
    const reward = chosen !== null ? run.rewards[chosen] : null;
    const squad = [...run.lineup, ...run.bench].map((u) => byUid.get(u)!).filter(Boolean);
    const pick = (i: number) => {
        setChosen(chosen === i ? null : i);
    };
    // item que depende dos golpes (tipo, King's Rock): quantos golpes de cada um ele aproveita
    const fitItem = reward?.kind === 'item' ? reward.item : null;
    const fitOf = (p: PokemonInstance) => (fitItem ? itemFit(fitItem, p) : null);
    const sampleFit = fitItem && squad[0] ? fitOf(squad[0]) : null;
    const gains = rewardGains(run, reward);
    const slots = formationOf(run.formation).slots;
    const openCard = useCardModal.getState().open;
    const title = reward
        ? reward.kind === 'pokemon'
            ? t(run.bench.includes('') ? 'reward.whereGoes' : 'reward.whoLeaves')
            : reward.kind === 'tm'
              ? t('reward.whoLearns')
              : reward.kind === 'sponsor'
                ? t('shop.contract')
                : t('reward.whoHolds')
        : t(run.rivalPick ? 'reward.chooseRival' : 'reward.choose');

    // o que foi escolhido, pelo nome (título da sheet de quem recebe) e a regra inteira (o card só tem um resumo)
    const chosenName = !reward
        ? ''
        : reward.kind === 'pokemon'
          ? viewInstance(reward.inst).displayName
          : reward.kind === 'tm'
            ? moveName(reward.move)
            : reward.kind === 'sponsor'
              ? sponsorText(reward.id, lang).name
              : itemName(reward.item);
    const chosenDesc =
        reward?.kind === 'item'
            ? itemDesc(reward.item, lang)
            : reward?.kind === 'tm'
              ? moveFutsal(reward.move, lang)
              : reward?.kind === 'sponsor'
                ? sponsorText(reward.id, lang).desc
                : null;

    return (
        <>
            {/* escolha 1 de 3 num palco (cara-de-jogo.md, decisão 7): as 3 do mesmo tamanho, nada rola; o time e quem
                recebe moram em sheets */}
            <Stage className="reward-stage" scene={<i className="k-stage-light" />}>
                {/* a fase fica só na barra da copa; sortear e pular moram juntos na barra de baixo */}
                <div className="draft-head bc-screenhead">
                    <div className="draft-title">
                        <h1>{t(run.rivalPick ? 'reward.chooseRival' : 'reward.choose')}</h1>
                    </div>
                </div>

                <CardPack
                    sealed
                    autoOpen
                    fast={fast}
                    look={packLookOf(mons)}
                    label={t(training ? 'reward.pack.training' : 'reward.pack.label')}
                    revealKey={run.rewards.map(rewardKey).join()}
                    onOpen={() => {
                        countOpen();
                        if (walker)
                            void loadWalkout()
                                .then((m) => m.preloadWalkout())
                                .catch(() => undefined);
                    }}
                    onRevealed={() => held && setWalkOn(walker.uid)}
                >
                    {/* 4 opções (Laboratório de Cinnabar): grade 2x2 no celular em pé, 4 numa linha no resto (A-08, styles.css) */}
                    <div className={`k-pick3 reward-pick3${run.rewards.length === 4 ? ' is-quad' : ''}`}>
                        {run.rewards.map((r, i) => (
                            <div
                                key={rewardKey(r)}
                                // a carta do walkout não grita no leque: o momento dela vem depois
                                data-cry={r.kind === 'pokemon' && r.inst !== walker ? r.inst.speciesId : undefined}
                                className={`option cpack-card${r.kind === 'tm' ? ' option-tm' : ''}${
                                    r.kind === 'pokemon' && r.inst === walker
                                        ? held
                                            ? ' walk-held'
                                            : ' k-pop'
                                        : r.kind === 'pokemon' && isBigCard(r.inst)
                                          ? ' big'
                                          : ''
                                }`}
                            >
                                {r.kind === 'pokemon' && isNovo(dex, r.inst.speciesId) && (
                                    <div className="option-links">
                                        <NovoSeal />
                                    </div>
                                )}
                                {r.kind === 'pokemon' ? (
                                    <DittoMask
                                        inst={r.inst}
                                        render={(face) => (
                                            <FutCard
                                                inst={face}
                                                selected={chosen === i}
                                                ribbon={
                                                    r.from
                                                        ? t(
                                                              /^(Equipe|Liga) /.test(r.from)
                                                                  ? 'reward.fromClubF'
                                                                  : 'reward.fromClub',
                                                              {
                                                                  club: clubName(r.from, lang),
                                                              },
                                                          )
                                                        : t('reward.reinforcement')
                                                }
                                                action={{
                                                    label: t(
                                                        chosen === i
                                                            ? 'reward.chosen'
                                                            : r.from
                                                              ? 'reward.sign'
                                                              : 'reward.pick',
                                                    ),
                                                    primary: true,
                                                    onClick: () => {
                                                        setChosen(chosen === i ? null : i);
                                                    },
                                                }}
                                            />
                                        )}
                                    />
                                ) : (
                                    // item e MT com o mesmo botão "Escolher" da carta do Pokémon (antes parecia que só o
                                    // Pokémon dava pra escolher)
                                    <div className="fut-wrap">
                                        {r.kind === 'tm' ? (
                                            <TmCard
                                                move={r.move}
                                                leader={r.leader}
                                                team={squad}
                                                selected={chosen === i}
                                                onClick={() => pick(i)}
                                            />
                                        ) : r.kind === 'sponsor' ? (
                                            // Patrocínio (arcade): a carta do contrato, do tamanho das outras
                                            <button
                                                type="button"
                                                className={`reward-sp${chosen === i ? ' selected' : ''}`}
                                                aria-label={sponsorText(r.id, lang).name}
                                                onClick={() => pick(i)}
                                            >
                                                <SponsorCard id={r.id} />
                                            </button>
                                        ) : (
                                            <button
                                                type="button"
                                                className={`card item-card${chosen === i ? ' selected' : ''}`}
                                                onClick={() => pick(i)}
                                            >
                                                <span className="tier-label">{t('reward.item')}</span>
                                                <img className="pixel item-art" src={itemSprite(r.item)} alt="" />
                                                <b className="card-name">{itemName(r.item)}</b>
                                                <FitDesc text={itemDesc(r.item, lang)} />
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            className="btn small confirm fut-action"
                                            aria-pressed={chosen === i}
                                            onClick={() => pick(i)}
                                        >
                                            {/* Escolher e Escolhido: a palavra nova entra com fade (k-swap) */}
                                            <span key={chosen === i ? 'chosen' : 'pick'} className="k-swap">
                                                {t(chosen === i ? 'reward.chosen' : 'reward.pick')}
                                            </span>
                                        </button>
                                    </div>
                                )}
                            </div>
                        ))}
                    </div>
                </CardPack>
                {/* a pedra do Jogo que ninguém usa: vai pra Mochila numa linha aqui, sem tela própria */}
                {toBag && (
                    <p className="reward-stone bc-surface" role="status">
                        <StoneMark stone={toBag} className="reward-stone-gem" />
                        <span>{t('longCup.stoneToBag', { a: t(`longCup.stone.${toBag}`) })}</span>
                    </p>
                )}
                {/* a dica fica embaixo das opções que ela explica (só na 1ª copa) */}
                {!reward && !training && (
                    <Tip id="reward-pick" seq={tipSeq(run)}>
                        {t(
                            run.rivalPick
                                ? 'reward.tipRival'
                                : rotaPrize
                                  ? 'reward.tipPrize'
                                  : run.rewards.some((r) => r.kind === 'sponsor')
                                    ? 'reward.tipSponsor'
                                    : 'reward.tip',
                        )}
                    </Tip>
                )}
                {/* o time inteiro numa sheet: compara com o elenco sem a quadra empurrar as cartas pra baixo */}
                <SheetRow
                    icon="team"
                    label={t('reward.yourTeam')}
                    title={t('reward.yourTeam')}
                    className="reward-team-row"
                >
                    <div className="reward-team">
                        {firstCup && (
                            <p className="muted reward-open-hint">
                                <ExpandIcon />
                                {t('reward.openCard')}
                            </p>
                        )}
                        <FormationBoard
                            formation={run.formation}
                            lineup={run.lineup}
                            bench={run.bench}
                            byUid={byUid}
                            captainUid={run.captainUid}
                            onSlot={(ref, uid) => {
                                const inst = byUid.get(uid);
                                if (!inst) return;
                                openCard(inst, {
                                    position: ref.zone === 'lineup' ? slots[ref.index] : undefined,
                                    captain: inst.uid === run.captainUid,
                                });
                            }}
                            slotAria={() => t('reward.openAria')}
                        />
                    </div>
                </SheetRow>
            </Stage>
            {walker && walkOn === walker.uid && (
                <Suspense fallback={null}>
                    <Walkout
                        inst={walker}
                        onDone={() => {
                            setWalked((w) => [...w, walker.uid]);
                            setWalkOn(null);
                        }}
                    />
                </Suspense>
            )}

            {/* escolheu: quem sai do banco, quem segura o item ou quem aprende a MT, numa sheet (fechar = desfazer) */}
            <Sheet
                open={!!reward}
                onClose={() => setChosen(null)}
                title={chosenName ? `${chosenName} · ${title}` : title}
                className="reward-sheet"
            >
                {chosenDesc && <p className="reward-sheet-desc">{chosenDesc}</p>}
                {gains.length > 0 && (
                    <ul className="reward-gains" aria-label={t('reward.gainsTitle')}>
                        {gains.slice(0, 3).map((g) => (
                            <li key={g.uid}>
                                <b>{g.name}</b>
                                <span className="reward-gain-num">
                                    {g.before} → <strong>{g.after}</strong>
                                </span>
                            </li>
                        ))}
                        {gains.length > 3 && (
                            <li className="muted">{t('reward.gainsMore', { n: gains.length - 3 })}</li>
                        )}
                    </ul>
                )}
                {fitItem && sampleFit && (
                    <p className="reward-fit-legend">
                        <FitBadge fit={{ ...sampleFit, count: 1 }} item={fitItem} text="" />
                        {sampleFit.type
                            ? t('reward.fit.typeLegend', {
                                  item: itemName(fitItem),
                                  type: typeName(sampleFit.type, lang),
                              })
                            : t('reward.fit.hitLegend', { item: itemName(fitItem) })}
                    </p>
                )}
                {reward?.kind === 'sponsor' && (
                    // sem alvo: ocupa uma das 3 vagas até o fim da copa
                    <div className="panel reward-pick reward-sp-sign" data-exit>
                        <p className="muted">{t('reward.sponsorHint')}</p>
                        <SponsorSlots sponsors={run.sponsors ?? []} />
                        <button
                            type="button"
                            className="btn confirm"
                            onClick={() => {
                                claimReward(chosen!, '');
                                setChosen(null);
                            }}
                        >
                            {t('reward.sponsorSign')}
                        </button>
                    </div>
                )}
                {reward && reward.kind !== 'sponsor' && (
                    <GainTarget
                        key={chosen}
                        gain={reward}
                        run={run}
                        onClaim={(uid, slot, passTo) => {
                            claimReward(chosen!, uid, slot, passTo);
                            // Rota: depois do rival vem o prêmio da casa na mesma tela
                            setChosen(null);
                        }}
                    />
                )}
            </Sheet>
            {/* pular é discreto (fantasma à esquerda); sortear de novo à direita */}
            <div className="bc-thumbbar reward-bar">
                <button
                    type="button"
                    className="btn ghost reward-skip"
                    aria-label={tag ? t('reward.skipAria', { label: skipLabel, tag: tagText }) : undefined}
                    onClick={() => {
                        skipReward();
                        setChosen(null);
                    }}
                >
                    {skipLabel}
                    {tag && (
                        // a etiqueta muda com a tela: entra com um pulo curto, não aparece seca
                        <span key={tagText} className={`bc-tag reward-skip-tag k-${tag}`}>
                            {tagText}
                        </span>
                    )}
                </button>
                <button
                    type="button"
                    className="btn"
                    disabled={run.rerolls <= 0 || !rewardRerollable(run)}
                    onClick={() => {
                        rerollReward();
                        setChosen(null);
                    }}
                >
                    <HudIcon kind="reroll" />
                    {t('reward.reroll', { n: run.rerolls })}
                </button>
            </div>
        </>
    );
}

/** O que a recompensa (ou a compra do Mercado) pede: quem sai do banco, quem aprende a MT ou quem segura o item. */
export function GainTarget({
    gain: reward,
    run,
    onClaim,
}: {
    gain: Exclude<RewardDef | ShopOffer, { kind: 'pack' | 'sponsor' }>;
    run: RunState;
    onClaim: (uid: string, forgetSlot?: number, passTo?: string) => void;
}) {
    // item novo pra quem já segura um: quem vai segurar o novo (falta escolher pra quem vai o antigo)
    const [holder, setHolder] = useState<string | null>(null);
    const { lang, t, tn } = useT();
    const byUid = new Map(run.picks.map((p) => [p.uid, p]));
    const squad = [...run.lineup, ...run.bench].map((u) => byUid.get(u)!).filter(Boolean);
    // reforço troca com reserva ou titular, nunca com o capitão
    const targets = reward.kind === 'pokemon' ? squad.filter((p) => p.uid !== run.captainUid) : squad;
    // reforço também entra numa vaga vazia do banco (um reserva saiu na Copa longa)
    const emptyBench = reward.kind === 'pokemon' && run.bench.includes('');
    const holding = holder ? byUid.get(holder) : null;
    // 2º passo do item: quem segurava já tinha um item, falta escolher quem fica com o antigo
    const passing = reward.kind === 'item' && !!holding?.item;
    // alguém do time segura item: o 2º passo pode vir, e o espaço das ações dele já fica reservado
    const canPass = reward.kind === 'item' && squad.some((p) => p.item);
    const canPick = new Set((passing ? squad.filter((p) => p.uid !== holder) : targets).map((p) => p.uid));
    if (emptyBench && !passing) canPick.add('');
    const fitItem = reward.kind === 'item' ? reward.item : null;
    const fitOf = (p: PokemonInstance) => (fitItem ? itemFit(fitItem, p) : null);
    const fitText = (f: ItemFit) =>
        f.type
            ? tn('reward.fit.typeCount', f.count, { type: typeName(f.type, lang) })
            : tn('reward.fit.hitCount', f.count);
    return (
        <>
            {reward.kind === 'tm' && (
                <TmTeachPanel
                    move={reward.move}
                    team={squad}
                    onTeach={(uid, slot) => {
                        onClaim(uid, slot);
                    }}
                />
            )}
            {reward.kind !== 'tm' && (
                // na prancheta: toca em quem sai do banco / em quem segura o item; se ele já tem item, toca em quem
                // fica com o antigo (ou descarta). As cartas que podem ser escolhidas acendem, as outras apagam.
                <div className="panel reward-pick" data-exit>
                    {/* "Entregar pra quem?" → "Pra quem vai a X?": o título novo entra com fade (k-swap) */}
                    <h2 key={passing ? 'pass' : 'pick'} className="k-swap">
                        {passing
                            ? t('reward.passTitle', { item: itemName(holding!.item!) })
                            : t(
                                  reward.kind === 'pokemon'
                                      ? emptyBench
                                          ? 'reward.swapOrEmpty'
                                          : 'reward.swapWhich'
                                      : 'reward.giveTo',
                              )}
                    </h2>
                    <FormationBoard
                        formation={run.formation}
                        lineup={run.lineup}
                        bench={run.bench}
                        byUid={byUid}
                        captainUid={run.captainUid}
                        projection={reward.kind === 'pokemon' ? reward.inst : null}
                        projectionCompare
                        stateOf={(_ref, uid) => (uid === holder ? 'selected' : canPick.has(uid) ? 'target' : 'locked')}
                        onSlot={(_ref, uid) => {
                            if (!canPick.has(uid)) return;
                            if (passing) onClaim(holder!, undefined, uid);
                            else if (reward.kind === 'item' && byUid.get(uid)?.item) setHolder(uid);
                            else onClaim(uid);
                        }}
                        badgeOf={(p) => {
                            const f = fitOf(p);
                            return f?.count && fitItem && !passing ? (
                                <FitBadge fit={f} item={fitItem} text={fitText(f)} />
                            ) : null;
                        }}
                        dimOf={(p) => !passing && fitOf(p)?.count === 0}
                        slotAria={(p) =>
                            p.item
                                ? `, ${t(reward.kind === 'pokemon' ? 'reward.itemGoesToNew' : passing ? 'reward.replacesItem' : 'reward.passesItem', { item: itemName(p.item) })}`
                                : ''
                        }
                    />
                    {/* o lugar das ações fica guardado (invisível) enquanto dá pra passar o item: elas entram com fade
                        sem empurrar a prancheta (ADR 0011) */}
                    {canPass && (
                        <div
                            key={passing ? 'on' : 'off'}
                            className={`row reward-pass-actions${passing ? ' is-on' : ''}`}
                            aria-hidden={!passing}
                            inert={!passing}
                        >
                            <button
                                type="button"
                                className="btn small ghost"
                                onClick={() => {
                                    onClaim(holder!);
                                }}
                            >
                                {t('reward.discardItem', { item: itemName(holding?.item ?? fitItem ?? '') })}
                            </button>
                            <button type="button" className="btn small ghost" onClick={() => setHolder(null)}>
                                {t('common.ui.back')}
                            </button>
                        </div>
                    )}
                </div>
            )}
        </>
    );
}
