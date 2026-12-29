// Copa inteira como um jogador razoável. Uso: [RIVAL=0] [SPONSORS=a,b] [FROM=n (1ª copa por formação)] npx tsx cup.ts <shard> <nshards> <out> [cupsPorFormação]
// Dificuldade (dificuldade.ts, 04/12/2026), só no script: DIF=-2,0,2,4 (força dos rivais por fase), CROWD=0.96,... (torcida
// a favor por fase), VIDAS=1 (derrotas perdoadas: repete a fase com outra seed), VIDAS_FASE=0 (só nessa fase),
// STRAT=aleatorio (escolhe ao acaso no 1 de 3, sem reroll: o jogador casual), PLAYER_COACH e as alavancas de motor do `applyKnobs`.
import { writeFileSync } from 'node:fs';
import type { Position } from '../../src/engine/attributes';
import { buildCupOpponents, CLUBS, CROWD, cupRival, GYM_THEME_MIN } from '../../src/engine/cup';
import { MOVES } from '../../src/engine/data';
import { aiDraftTeam, captainOptions, playerDraftOptions } from '../../src/engine/draft';
import { evolutionTarget, evolveInstance, evoProgress } from '../../src/engine/evolution';
import { FORMATIONS, type FormationId } from '../../src/engine/formations';
import { ITEMS, RIVAL_ITEM_IDS, TYPE_ITEM_FOR } from '../../src/engine/items';
import { ratePlayer } from '../../src/engine/match-stats';
import { everyoneIn, mvpScore } from '../../src/engine/mvp';
import { rewardOptions } from '../../src/engine/rewards';
import type { LeaderId } from '../../src/engine/rival-coach';
import { offerPrice, packCards, shopOffers, winEarnings } from '../../src/engine/shop';
import {
    DESTAQUE_LEVEL_UP_RATING,
    DESTAQUE_MAX_LEVEL,
    mvpOpen,
    rollSpecial,
    weeklyEventType,
} from '../../src/engine/specials';
import { SPONSOR_FAMILY } from '../../src/engine/sponsors';
import { equipRivalTms, RIVAL_GYM_TM_MAX } from '../../src/engine/tm';
import {
    applyKnobs,
    FUTSAL_5,
    goalKinds,
    type PokemonInstance,
    Rng,
    ratingAt,
    runMatch,
    slotAvg,
    species,
    type TeamSetup,
    viewInstance,
} from './lib';

console.error(`motor: ${applyKnobs()}`);
const DIF = process.env.DIF?.split(',').map(Number);
const CROWDS = process.env.CROWD?.split(',').map(Number);
const VIDAS = Number(process.env.VIDAS ?? 0);
const VIDAS_FASE = process.env.VIDAS_FASE === undefined ? null : Number(process.env.VIDAS_FASE);

/** `buildCupOpponents` com a força por fase do DIF (mesma ordem de sorteio: DIF=-2,0,2,4 dá os mesmos times). */
function opponentsWith(seed: string, dif: number[]): TeamSetup[] {
    const rng = new Rng(seed, 'cup');
    const gyms = rng.shuffle(CLUBS.filter((c) => c.city !== 'Indigo Plateau'));
    const clubs = [gyms[0], gyms[1], gyms[2], CLUBS[CLUBS.length - 1]];
    return clubs.map((club, stage) => {
        const d = aiDraftTeam(rng, dif[stage], club.types, club.formation, GYM_THEME_MIN, stage === 3);
        const holders = rng.shuffle([...d.lineup]).slice(0, stage >= 3 ? 3 : 1);
        for (const h of holders) {
            const own = species(h.speciesId).types.flatMap((t) => TYPE_ITEM_FOR[t] ?? []);
            h.item = rng.pick([...RIVAL_ITEM_IDS.filter((id) => ITEMS[id].kind !== 'type'), ...own]);
        }
        const tmRng = new Rng(seed, `cup-tm-${stage}`);
        const gymTms = { left: RIVAL_GYM_TM_MAX };
        return {
            name: club.name,
            lineup: equipRivalTms(tmRng, club.name, d.lineup, gymTms),
            bench: equipRivalTms(tmRng, club.name, d.bench, gymTms),
            tactic: club.tactic,
            color: club.color,
            formation: club.formation,
            captainUid: d.captainUid,
            crowd: CROWD,
        };
    });
}

const [shard, nshards] = [Number(process.argv[2]), Number(process.argv[3])];
const out = process.argv[4];
const PER = Number(process.argv[5]) || 300;
const STRAT = process.argv[6] ?? process.env.STRAT ?? 'nota';
const evoScore = (o: PokemonInstance, role: Position | 'ANY') => {
    const t = evolutionTarget(o.speciesId, o.uid);
    const r = ratingAt(o, role).rating;
    return t === null ? r : Math.max(r, ratingAt(evolveInstance(o, t), role).rating);
};
const REROLL_BELOW = 68;
// EVENT=especial: a Semana Fora da Lei (lista de espécies); EVENT=Fire: a semana de um tipo
const EVENT = process.env.EVENT ?? weeklyEventType(new Date('2026-10-17T12:00:00Z'));
const metal = (r: number) => (r >= 75 ? 'gold' : r >= 65 ? 'silver' : 'bronze');

interface RoundRec {
    round: number;
    role: string;
    captain: boolean;
    cards: number[]; // nota da carta (posição principal)
    slot: number[]; // nota na vaga
    tiers: string[];
    best: number;
    rerollBest: number; // contrafactual: melhor opção se rerolasse
    rerolled: boolean;
    finalBest: number;
}

function cup(seed: string, formation: FormationId) {
    const slots = FORMATIONS[formation].slots;
    let rerolls = 2;
    let rerollsUsed = 0;
    const picks: PokemonInstance[] = [];
    const lineup: string[] = ['', '', '', '', ''];
    const bench: string[] = ['', ''];
    const rounds: RoundRec[] = [];
    const byUid = (u: string) => picks.find((p) => p.uid === u)!;

    // capitão
    const rollCap = () =>
        captainOptions(new Rng(seed, `captain-r${rerollsUsed}`), new Set()).map((o) => rollSpecial(o, EVENT));
    const capScore = (o: PokemonInstance) => Math.max(...slots.map((r) => ratingAt(o, r).rating));
    let opts = rollCap();
    const capRec = mkRound(0, 'CAP', true, opts, capScore, () =>
        captainOptions(new Rng(seed, `captain-r${rerollsUsed + 1}`), new Set()).map((o) => rollSpecial(o, EVENT)),
    );
    if (STRAT === 'aleatorio') rerolls = 0;
    if (capRec.best < REROLL_BELOW && rerolls > 0) {
        rerolls--;
        rerollsUsed++;
        opts = rollCap();
        capRec.rerolled = true;
    }
    const cap =
        STRAT === 'aleatorio'
            ? new Rng(seed, 'casual-cap').pick(opts)
            : opts.reduce((b, o) => (capScore(o) > capScore(b) ? o : b));
    capRec.finalBest = capScore(cap);
    rounds.push(capRec);
    const capSlot = slots.findIndex((r) => ratingAt(cap, r).rating === capScore(cap));
    lineup[capSlot] = cap.uid;
    picks.push(cap);
    const captainUid = cap.uid;

    // demais vagas na ordem da formação, depois o banco
    const order: { zone: 'l' | 'b'; i: number }[] = [
        ...slots.map((_, i) => ({ zone: 'l' as const, i })).filter((s) => s.i !== capSlot),
        { zone: 'b', i: 0 },
        { zone: 'b', i: 1 },
    ];
    for (const slot of order) {
        const round = picks.length;
        const role: Position | 'ANY' = slot.zone === 'b' ? 'ANY' : slots[slot.i];
        const taken = new Set(picks.map((p) => p.speciesId));
        const roll = (ru: number) =>
            playerDraftOptions(new Rng(seed, `draft-${round}-${role}-r${ru}`), round, taken, role).map((o) =>
                rollSpecial(o, EVENT),
            );
        const score = (o: PokemonInstance) => (STRAT === 'evo' ? evoScore(o, role) : ratingAt(o, role).rating);
        let o = roll(rerollsUsed);
        const rec = mkRound(round, role, false, o, score, () => roll(rerollsUsed + 1));
        if (rec.best < REROLL_BELOW && rerolls > 0) {
            rerolls--;
            rerollsUsed++;
            o = roll(rerollsUsed);
            rec.rerolled = true;
        }
        const pick =
            STRAT === 'aleatorio'
                ? new Rng(seed, `casual-${round}`).pick(o)
                : o.reduce((b, x) => (score(x) > score(b) ? x : b));
        rec.finalBest = score(pick);
        rounds.push(rec);
        picks.push(pick);
        (slot.zone === 'l' ? lineup : bench)[slot.i] = pick.uid;
    }

    const opponents = DIF ? opponentsWith(seed, DIF) : buildCupOpponents(seed);
    if (CROWDS) opponents.forEach((o, k) => (o.crowd = CROWDS[k]));
    let lives = VIDAS;
    let retry = 0;
    const stages: object[] = [];
    let champion = false;
    let evolutions = 0;
    const evoTiers: string[] = [];
    let destaques = 0;
    // Mercado (STRAT 'mercado'): ₽ e Patrocínios da copa
    let money = 0;
    let earned = 0;
    // SPONSORS=preparador,charanga: Patrocínios desde a 1ª partida (título por Patrocínio, patrocinios-novos.md)
    const sponsors: string[] = process.env.SPONSORS?.split(',').filter(Boolean) ?? [];
    const shopLog: string[] = [];
    for (let stage = 0; stage < 4; stage++) {
        const team: TeamSetup = {
            name: 'P',
            lineup: lineup.map(byUid),
            bench: bench.map(byUid),
            tactic: 'balanced',
            color: 0,
            formation,
            captainUid,
            manualSubs: true,
            ...(sponsors.length && { sponsors: [...sponsors] }),
            // PLAYER_COACH=misty: o robô com técnico IA (solta o golpe máximo, como quem aperta o botão)
            ...(process.env.PLAYER_COACH && { coach: process.env.PLAYER_COACH as LeaderId }),
        };
        // o rival com o técnico IA da beira da quadra, como no jogo (0.9.6; RIVAL=0 tira)
        const opp = cupRival(opponents[stage], process.env.RIVAL !== '0');
        const eligible = team.lineup.filter(
            (p) => p.ability !== 'imposter' && evolutionTarget(p.speciesId, p.uid) !== null,
        ).length;
        const m = runMatch(FUTSAL_5, team, opp, `${seed}-stage-${stage}${retry ? `-r${retry}` : ''}`, {
            snapshots: false,
        });
        const won = m.winner === 0;
        const evolved = new Map(
            m.events.flatMap((e) => (e.type === 'evolve' && e.team === 0 ? [[e.uid, e.into] as const] : [])),
        );
        const oppEvo = m.events.filter((e) => e.type === 'evolve' && e.team === 1).length;
        evolutions += evolved.size;
        for (const u of evolved.keys()) evoTiers.push(viewInstance(picks.find((p) => p.uid === u)!).species.tier);
        const mine = everyoneIn(m).filter((p) => p.team === 0);
        const ranked = mine
            .filter((p) => mvpScore(p) > 0)
            .sort((a, b) => mvpScore(b) - mvpScore(a))
            .flatMap((p) => picks.filter((i) => i.uid === p.uid));
        const star = ranked[0];
        const starLine = mine.find((p) => p.uid === star?.uid);
        const starRating = starLine ? ratePlayer(starLine.stats, starLine.role, won, m.score[1]) : 0;
        const levelUp =
            star?.special?.kind === 'destaque' &&
            (star.special.level ?? 1) < DESTAQUE_MAX_LEVEL &&
            starRating >= DESTAQUE_LEVEL_UP_RATING;
        // mesma regra do game-store (recordResult): Ícone e Evento levam o selo MVP
        const mvpTaker = (p: PokemonInstance) =>
            mvpOpen(p) && (!p.special?.level || (p === star && starRating >= DESTAQUE_LEVEL_UP_RATING));
        const winner = levelUp ? star : ranked.find((p) => !p.special || mvpTaker(p));
        const destaqueUid = won && winner ? winner.uid : null;
        const destaqueLevel = levelUp ? (star.special?.level ?? 1) + 1 : 1;
        if (destaqueUid) destaques++;
        for (let k = 0; k < picks.length; k++) {
            const p = picks[k];
            let o = p;
            const into = evolved.get(p.uid);
            if (into) o = { ...evolveInstance(o, into), evo: 0 };
            else {
                const line = mine.find((l) => l.uid === p.uid);
                if (line && lineup.includes(p.uid) && evolutionTarget(p.speciesId, p.uid) !== null)
                    o = { ...o, evo: Math.round(evoProgress(p, line.stats, line.role as Position) * 10) / 10 };
            }
            if (p.uid === destaqueUid)
                o = {
                    ...o,
                    special:
                        p.special && p.special.kind !== 'destaque'
                            ? { ...p.special, level: (p.special.level ?? 0) + 1 }
                            : { kind: 'destaque', ...(destaqueLevel > 1 && { level: destaqueLevel }) },
                };
            picks[k] = o;
        }
        const oppRating = slotAvg(opp);
        stages.push({
            stage,
            won,
            gf: m.score[0],
            ga: m.score[1],
            so: !!m.shootout,
            rTeam: +slotAvg(team).toFixed(2),
            rOpp: +oppRating.toFixed(2),
            evo: evolved.size,
            eligible,
            oppEvo,
            destaque: !!destaqueUid,
            items: opp.lineup.filter((p) => p.item).length,
            retry,
            kinds: goalKinds(m, 0),
            kindsOpp: goalKinds(m, 1),
        });
        if (!won && lives > 0 && (VIDAS_FASE === null || VIDAS_FASE === stage)) {
            lives--;
            retry++;
            stage--;
            continue;
        }
        retry = 0;
        if (!won) break;
        if (stage === 3) {
            champion = true;
            break;
        }
        // recompensa: reforço que melhora o time > item > pular
        const rw = rewardOptions(seed, stage, 0, picks, { name: opp.name, players: [...opp.lineup, ...opp.bench] }).map(
            (r) => (r.kind === 'pokemon' && !r.from ? { ...r, inst: rollSpecial(r.inst, EVENT) } : r),
        );
        let taken = 'skip';
        const pk = rw.find((r) => r.kind === 'pokemon');
        if (pk && pk.kind === 'pokemon') {
            let bestGain = 0;
            let bestK = -1;
            lineup.forEach((u, k) => {
                if (u === captainUid) return;
                const g = ratingAt(pk.inst, slots[k]).rating - ratingAt(byUid(u), slots[k]).rating;
                if (g > bestGain) {
                    bestGain = g;
                    bestK = k;
                }
            });
            if (bestK >= 0) {
                const b =
                    bench[0] && bench[1]
                        ? viewInstance(byUid(bench[0])).overall < viewInstance(byUid(bench[1])).overall
                            ? 0
                            : 1
                        : 0;
                const leaving = byUid(bench[b]);
                const incoming = { ...pk.inst, item: pk.inst.item ?? leaving?.item ?? null };
                picks.splice(picks.indexOf(leaving), 1, incoming);
                bench[b] = lineup[bestK];
                lineup[bestK] = incoming.uid;
                taken = `pokemon+${bestGain}`;
            }
        }
        if (taken === 'skip') {
            const it = rw.find((r) => r.kind === 'item');
            if (it && it.kind === 'item') {
                const holder = holderFor(it.item);
                if (holder) {
                    const h = holder;
                    picks[picks.indexOf(h)] = { ...h, item: it.item };
                    taken = `item:${it.item}`;
                }
            }
        }
        if (taken === 'skip') rerolls++;
        (stages.at(-1) as Record<string, unknown>).reward = taken;
        if (STRAT === 'mercado') {
            const e = winEarnings(m.score[0], m.score[1], money, sponsors).total;
            money += e;
            earned += e;
            shop(stage);
        }
    }

    /** Quem segura o item: o de tipo vai em quem tem golpe do tipo; a Faixa no 1º titular; o resto no último sem item. */
    function holderFor(item: string): PokemonInstance | undefined {
        const data = ITEMS[item];
        const starters = lineup.map(byUid);
        if (data.kind === 'type')
            return starters.find(
                (p) => !p.item && p.moves.some((mv) => MOVES[mv]?.type === data.type && MOVES[mv].power > 0),
            );
        if (data.kind === 'focussash') return starters[0].item ? undefined : starters[0];
        return [...starters].reverse().find((p) => !p.item);
    }

    /** Robô do Mercado: Patrocínio de campo primeiro, depois o Pokémon (avulso ou do pacote) que mais melhora uma vaga. */
    function shop(stage: number) {
        const captain = picks.find((p) => p.uid === captainUid) ?? null;
        const offers = shopOffers({ seed, stage, reroll: 0, team: picks, sponsors, eventType: EVENT, captain });
        const sp = offers.find((o) => o.kind === 'sponsor');
        const spPrice = sp ? offerPrice(sp, sponsors.length) : 0;
        if (sp?.kind === 'sponsor' && money >= spPrice) {
            const fieldish = SPONSOR_FAMILY[sp.id] === 'campo' || sponsors.length === 0;
            if (fieldish) {
                money -= spPrice;
                sponsors.push(sp.id);
                shopLog.push(`sp:${sp.id}`);
            }
        }
        const sign = (inst: PokemonInstance, price: number, what: string) => {
            let bestGain = 2;
            let bestK = -1;
            lineup.forEach((u, k) => {
                if (u === captainUid) return;
                const g = ratingAt(inst, slots[k]).rating - ratingAt(byUid(u), slots[k]).rating;
                if (g > bestGain) {
                    bestGain = g;
                    bestK = k;
                }
            });
            if (bestK < 0 || money < price) return false;
            money -= price;
            const b = viewInstance(byUid(bench[0])).overall < viewInstance(byUid(bench[1])).overall ? 0 : 1;
            const leaving = byUid(bench[b]);
            picks.splice(picks.indexOf(leaving), 1, { ...inst, item: leaving.item ?? null });
            bench[b] = lineup[bestK];
            lineup[bestK] = inst.uid;
            shopLog.push(`${what}+${bestGain}`);
            return true;
        };
        for (const o of offers) if (o.kind === 'pokemon') sign(o.inst, o.price, `mon${o.price}`);
        const pack = offers.find((o) => o.kind === 'pack');
        if (pack?.kind === 'pack' && money >= pack.price) {
            const cards = packCards(seed, stage, pack.type, picks, sponsors, EVENT);
            const best = cards.reduce((a, c) => (viewInstance(c).overall > viewInstance(a).overall ? c : a), cards[0]);
            if (best) sign(best, pack.price, 'pack');
        }
        // a vaga de equipamento: item com quem segurar (a MT o robô não usa, como 99,6% dos jogadores)
        const gear = offers.find((o) => o.kind === 'item');
        const holder = gear?.kind === 'item' ? holderFor(gear.item) : undefined;
        if (gear?.kind === 'item' && holder && money >= gear.price) {
            money -= gear.price;
            picks[picks.indexOf(holder)] = { ...holder, item: gear.item };
            shopLog.push(`item:${gear.item}`);
        }
        if (offers.some((o) => o.kind === 'tm')) shopLog.push('tm-vista');
    }
    const spent = earned - money;
    return {
        seed,
        formation,
        champion,
        stagesPlayed: stages.length,
        evolutions,
        evoTiers,
        evolvers: picks.filter((p) => evolutionTarget(p.speciesId, p.uid) !== null).length,
        destaques,
        // cartas no fim da copa (combos de edição)
        cards: picks.map((p) => ({
            id: p.speciesId,
            shiny: p.shiny,
            kind: p.special?.kind ?? null,
            level: p.special?.level ?? 0,
        })),
        captain: cap.speciesId,
        rounds,
        stages,
        rerollsLeft: rerolls,
        money,
        spent,
        sponsors,
        shop: shopLog,
    };
}

function mkRound(
    round: number,
    role: string,
    captain: boolean,
    o: PokemonInstance[],
    score: (p: PokemonInstance) => number,
    alt: () => PokemonInstance[],
): RoundRec {
    const best = Math.max(...o.map(score));
    return {
        round,
        role,
        captain,
        cards: o.map((p) => viewInstance(p).overall),
        slot: o.map(score),
        tiers: o.map((p) => viewInstance(p).species.tier),
        best,
        rerollBest: Math.max(...alt().map(score)),
        rerolled: false,
        finalBest: best,
    };
}

const forms = Object.keys(FORMATIONS) as FormationId[];
const res: object[] = [];
let j = 0;
for (const f of forms)
    for (let n = Number(process.env.FROM ?? 0); n < PER; n++) {
        if (j++ % nshards !== shard) continue;
        res.push(cup(`audit-${f}-${n}`, f));
    }
writeFileSync(out, JSON.stringify(res));
void metal;
