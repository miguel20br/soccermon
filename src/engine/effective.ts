import { AGENCY } from './agency';
import type { AttrKey } from './attributes';
import { COUNTER_FACTOR, formationStyle, hasEdge } from './formations';
import type { MatchState, PlayerState, Tactic } from './state';
import { dist2 } from './vec';

const STATUS_MODS: Record<string, Partial<Record<AttrKey, number>>> = {
    par: { pace: 0.6, dribble: 0.85 },
    brn: { shooting: 0.8, strength: 0.8 },
    psn: {},
    slp: {},
    frz: {},
    confusion: { passing: 0.7, shooting: 0.85 },
    infatuation: {},
};

/** Efeito da tática no motor (além do posicionamento da IA): toda escolha tem custo e benefício. */
export const TACTIC_MODS: Record<Tactic, { attrs: Partial<Record<AttrKey, number>>; drain: number }> = {
    balanced: { attrs: { passing: 1.04, positioning: 1.04, tackling: 1.03 }, drain: 1 },
    offensive: { attrs: { shooting: 1.05, positioning: 0.98, tackling: 0.97 }, drain: 1.3 },
    defensive: { attrs: { positioning: 1.07, tackling: 1.08, goalkeeping: 1.06, shooting: 0.97 }, drain: 0.8 },
    counter: { attrs: { pace: 1.02, passing: 1.02 }, drain: 1 },
};

/**
 * Em campo, a diferença de atributos pesa um pouco menos do que na carta (o time mais forte vencia 75% das
 * vezes; a meta é 60–65% pra ter zebra). A carta continua mostrando o número cheio. 0,42 ⇒ 0,45 (05/12): com 0,42 a
 * diferença de até 9 de nota era quase moeda e o time 80+ caía na 1ª da Copa do Dia 15% das vezes. Ficou 0,45:
 * com 0,50 o favorito (3+ de nota a mais) ia a 69% e as viradas do fim caíam pela metade.
 */
const COMPRESS = 0.45;
const COMPRESS_MID = 60;
/** A mesma compressão para um número de 0 a 99 que não é atributo (o tamanho na disputa no alto). */
export const compressed = (v: number) => COMPRESS_MID + (v - COMPRESS_MID) * COMPRESS;

/** Garra: quem perde por 3 ou mais cresce no jogo até diminuir a diferença (menos goleada, mais virada). */
export function comebackFactor(s: MatchState, team: 0 | 1): number {
    const behind = s.score[team === 0 ? 1 : 0] - s.score[team];
    return behind >= 3 ? Math.min(1.14, 1.06 + 0.03 * (behind - 3)) : 1;
}

/**
 * Pressão final (docs/planos/pressao-final.md): nos últimos `lastMinutes` do 2º tempo e nos acréscimos, quem está
 * perdendo vai pra cima. Regra aberta e igual pros dois lados (vale no Duelo e na Liga) e aparece no placar.
 * `attrs` multiplica o atributo de quem pressiona; `attack`/`defend`/`pressBias` empurram o time pra frente na IA,
 * como a tática (TACTIC_SHIFT em controllers/ai-controller.ts).
 */
export const FINAL_PRESSURE: {
    lastMinutes: number;
    attrs: Partial<Record<AttrKey, number>>;
    attack: number;
    defend: number;
    pressBias: number;
} = {
    lastMinutes: 3,
    attrs: { shooting: 1.06, passing: 1.04, dribble: 1.04, pace: 1.03 },
    // 05/12: +1,5 / +1 / +0,03 ⇒ +3 / +2,5 / +0,06. Com o COMPRESS 0,50 as viradas do fim caíam de 12% pra 6%; o time
    // de trás sobe mais e pressiona mais (sem atributo a mais), o que também abre o contra-ataque
    attack: 3,
    defend: 2.5,
    pressBias: 0.06,
};

/** Quem está na Pressão final agora: o time que perde, do minuto 37 (futsal) até o apito final. */
export function finalPressureTeam(s: MatchState): 0 | 1 | null {
    const cfg = s.cfg;
    if (s.half !== 2 || s.score[0] === s.score[1]) return null;
    if (s.time < cfg.halfSeconds * (1 - FINAL_PRESSURE.lastMinutes / cfg.displayHalfMinutes)) return null;
    return s.score[0] < s.score[1] ? 0 : 1;
}

export function fatigueFactor(p: PlayerState): number {
    return 0.72 + 0.28 * p.energy;
}

/** Bônus de "clutch" (Overgrow/Blaze/Torrent/Swarm) quando o fôlego está baixo. */
export function clutchActive(p: PlayerState): boolean {
    return !!p.ability.clutch && p.energy < 0.45;
}

/** Atributo efetivo neste instante: base × fadiga × buffs × status × habilidade × auras rivais. */
export function eff(s: MatchState, p: PlayerState, key: AttrKey): number {
    const base = compressed(p.attr[key]);
    let v = base * fatigueFactor(p) * (TACTIC_MODS[s.teams[p.team].tactic].attrs[key] ?? 1) * comebackFactor(s, p.team);
    const fs = formationStyle(s.teams[p.team].formation.id);
    v *= (fs.attrs?.[key] ?? 1) * (fs.role?.[p.role]?.[key] ?? 1);
    if (hasEdge(s.teams[p.team].formation.id, s.teams[p.team === 0 ? 1 : 0].formation.id)) v *= COUNTER_FACTOR;
    if (s.pressure === p.team) v *= FINAL_PRESSURE.attrs[key] ?? 1;
    // goleiro-linha (beira da quadra): com a bola, 5 contra 4
    if ((key === 'passing' || key === 'shooting') && s.teams[p.team].agency.flyGk && p.role !== 'GK') {
        const owner = s.ball.owner;
        if (owner !== null && s.players[owner].team === p.team)
            v *= key === 'passing' ? AGENCY.flyPass : AGENCY.flyShot;
    }
    for (const b of p.buffs) if (b.attr === key) v *= b.factor;
    if (p.status) {
        v *= STATUS_MODS[p.status.kind]?.[key] ?? 1;
        v *= p.ability.whenStatused?.[key] ?? 1;
    }
    if (clutchActive(p) && (key === 'shooting' || key === 'dribble')) v *= p.ability.clutch ?? 1;
    for (const i of s.auraHolders) {
        const o = s.players[i];
        const aura = o.ability.aura!;
        if (o.team !== p.team && aura.attr === key && dist2(o.pos, p.pos) < aura.radius * aura.radius) {
            v *= aura.factor;
        }
    }
    return v;
}

export function isIncapacitated(p: PlayerState): boolean {
    if (p.stun > 0) return true;
    const k = p.status?.kind;
    return k === 'slp' || k === 'frz' || k === 'infatuation';
}
