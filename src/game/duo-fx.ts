import { Rng } from '../engine/rng';
import type { MatchResult } from '../engine/runners/batch-runner';
import { duoOf, teamSecret, withSpecies } from '../store/secret-links';
import { GOAL_CELEB_MS } from './walkout-plan';

/**
 * As animações de dupla da 0.10.2 (docs/planos/pesquisas/sinergias-e-animacoes.md §4, itens 11, 12, 14 e 15): "Toca
 * aqui" no gol de dupla secreta, Skylab no combo dos Hitmon e dos Nido, Cabo Link no gol do par de exclusivos de versão
 * e o Estouro dos Tauros. Só tela: tudo sai do tempo do lance (replay e salto mostram igual) e cabe no tempo que o motor
 * já dá (os 2,5 s do Celebrate, o voo da bola do combo). Puro (sem Phaser): a cena e o teste leem daqui.
 */

const clamp01 = (u: number) => Math.min(1, Math.max(0, u));
const easeOut = (u: number) => 1 - (1 - clamp01(u)) ** 3;
const easeInOut = (u: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp01(u));
const backOut = (u: number) => {
    const x = clamp01(u) - 1;
    return 1 + 2.70158 * x ** 3 + 1.70158 * x ** 2;
};
const bump = (u: number) => (u <= 0 || u >= 1 ? 0 : Math.sin(Math.PI * u));

/** Combos que viram Skylab (Irmãos Hitmon e Casal Nido). */
export const SKYLAB_LINKS: ReadonlySet<string> = new Set(['hitmon', 'nido']);
export const TAUROS = 128;
/** Estouro dos Tauros: 1 gol do Tauros em 5 (sorteio pela seed da partida e o tick do gol; o replay repete). */
export const TAUROS_CHANCE = 0.2;

export interface DuoPlan {
    /** Gol de dupla secreta: quem passou (a) e quem marcou (b) batem a mão. */
    hi5: { tick: number; a: number; b: number }[];
    /** Gol do par de exclusivos de versão (Cabo Link): o cabo liga os dois. */
    cabo: { tick: number; a: number; b: number }[];
    /** Combo dos Hitmon ou dos Nido: quem passou vira trampolim de quem chuta. */
    sky: { tick: number; by: number; partner: number }[];
    /** Gol do Tauros que sorteou o estouro. */
    tauros: { tick: number; by: number }[];
}

/** O estouro sai neste gol do Tauros? Pela seed e pelo tick (nada de Math.random: o replay mostra igual). */
export const taurosRoll = (seed: number | string, tick: number) =>
    new Rng(`${seed}`, `tauros:${tick}`).next() < TAUROS_CHANCE;

export function duoPlan(m: Pick<MatchResult, 'roster' | 'events' | 'seed'>): DuoPlan {
    const plan: DuoPlan = { hi5: [], cabo: [], sky: [], tauros: [] };
    for (const [e, sp] of withSpecies(m)) {
        if (e.type === 'combo' && SKYLAB_LINKS.has(e.link))
            plan.sky.push({ tick: e.tick, by: e.by, partner: e.partner });
        if (e.type !== 'goal' || e.ownGoal) continue;
        if (sp.get(e.by)?.speciesId === TAUROS && taurosRoll(m.seed, e.tick))
            plan.tauros.push({ tick: e.tick, by: e.by });
        const duo = duoOf(e);
        const id = duo && teamSecret(sp, duo[0], duo[1]);
        if (duo && id) (id === 'caboLink' ? plan.cabo : plan.hi5).push({ tick: e.tick, a: duo[0], b: duo[1] });
    }
    return plan;
}

// ------------------------------------------------------------------ Toca aqui

/** Tempos do "Toca aqui" (ms desde o gol). */
export const HI5 = { start: 250, minRun: 320, maxRun: 1150, speed: 7, hop: 360, land: 190, textEnd: 2300 } as const;

/** Quando as mãos batem (ms desde o gol), pela distância entre os dois (m): correm a ~7 m/s, dentro do Celebrate. */
export const hi5Clap = (distM: number) =>
    HI5.start + Math.min(HI5.maxRun, Math.max(HI5.minRun, ((distM / 2) * 1000) / HI5.speed));

export interface Hi5Pose {
    /** Quanto do caminho até o outro já andou (0..1). */
    u: number;
    anim: string;
    /** De frente pro outro (true) ou pra câmera (false). */
    toPartner: boolean;
    sx: number;
    sy: number;
    lift: number;
}

export function hi5Pose(ms: number, clap: number): Hi5Pose {
    const still = { sx: 1, sy: 1, lift: 0 };
    if (ms < HI5.start) return { u: 0, anim: 'Idle', toPartner: true, ...still };
    if (ms < clap)
        return { u: easeInOut((ms - HI5.start) / (clap - HI5.start)), anim: 'Walk', toPartner: true, ...still };
    const t = ms - clap;
    // a batida: um pulinho de frente um pro outro, amassa no chão e vira pra câmera
    if (t < HI5.hop) {
        const v = t / HI5.hop;
        return { u: 1, anim: 'Hop', toPartner: true, sx: 0.92, sy: 1.12, lift: 14 * 4 * v * (1 - v) };
    }
    const k = bump((t - HI5.hop) / HI5.land);
    return {
        u: 1,
        anim: t < HI5.hop + HI5.land ? 'Idle' : 'Pose',
        toPartner: false,
        sx: 1 + 0.2 * k,
        sy: 1 - 0.22 * k,
        lift: 0,
    };
}

/** O estalo da batida (0..1, null fora): o "Toca aqui" fica até `textEnd`. */
export const hi5Burst = (ms: number, clap: number) => (ms < clap || ms > clap + 300 ? null : (ms - clap) / 300);

/** O zoom da batida (pedido de 04/12): entra antes das mãos baterem, segura e volta pro quadro de antes até `textEnd`. */
export const HI5_ZOOM = { zoom: 1.5, in: 240, hold: 650, out: 380 } as const;

/** Quanto a câmera está na dupla (0..1) no Toca aqui; 0 fora da janela. A volta sempre acaba até o texto sumir. */
export function hi5Zoom(ms: number, clap: number): number {
    const t = ms - clap;
    const hold = Math.max(0, Math.min(HI5_ZOOM.hold, HI5.textEnd - HI5_ZOOM.out - clap));
    if (t <= -HI5_ZOOM.in || t >= hold + HI5_ZOOM.out) return 0;
    if (t < 0) return easeInOut((t + HI5_ZOOM.in) / HI5_ZOOM.in);
    return t <= hold ? 1 : 1 - easeInOut((t - hold) / HI5_ZOOM.out);
}

// ------------------------------------------------------------------ Skylab

/** Tempos do Skylab (ms em volta do chute do combo, que é o 0). */
export const SKY = {
    from: -560,
    pop: 120,
    land: -300,
    launch: -170,
    fall: 380,
    settle: 190,
    fade: 260,
    ball: 200,
} as const;

export interface SkyPose {
    lift: number;
    sx: number;
    sy: number;
    /** O trampolim (o parceiro): escala e transparência; null quando não está na quadra. */
    ghost: { alpha: number; sx: number; sy: number } | null;
    /** A bola sobe com quem chuta e desce no voo (px). */
    ball: number;
}

/**
 * Pose de quem chuta no Skylab: sobe nas costas do parceiro (`back` px de altura), o parceiro amassa e solta, o pulo
 * chega no alto (`apex`) no instante do chute e ele desce enquanto a bola voa. null fora da janela.
 */
export function skylab(ms: number, back: number): SkyPose | null {
    if (ms < SKY.from || ms > SKY.fall + SKY.settle) return null;
    const apex = Math.max(64, back * 3);
    const press = 0.62;
    let gsy = 1;
    if (ms >= SKY.land && ms < SKY.launch) gsy = 1 - (1 - press) * easeOut((ms - SKY.land) / (SKY.launch - SKY.land));
    else if (ms >= SKY.launch && ms < 0) gsy = press + (1 - press) * backOut((ms - SKY.launch) / -SKY.launch);
    const pop = backOut((ms - SKY.from) / SKY.pop);
    const alpha = ms < 0 ? clamp01((ms - SKY.from) / SKY.pop) : 1 - ms / SKY.fade;
    const ghost = alpha > 0 ? { alpha, sx: pop * (2 - gsy), sy: pop * gsy } : null;
    let body: { lift: number; sx: number; sy: number };
    if (ms < SKY.land) {
        const v = (ms - SKY.from) / (SKY.land - SKY.from);
        body = { lift: back * v + 18 * Math.sin(Math.PI * v), sx: 0.94, sy: 1.08 };
    } else if (ms < SKY.launch) body = { lift: back * gsy, sx: 1.12, sy: 0.88 };
    else if (ms < 0) {
        const v = (ms - SKY.launch) / -SKY.launch;
        body = { lift: back * press + (apex - back * press) * easeOut(v), sx: 0.88, sy: 1.16 };
    } else if (ms < SKY.fall) {
        const v = ms / SKY.fall;
        body = { lift: apex * (1 - v * v), sx: 0.95, sy: 1.08 };
    } else {
        const k = bump((ms - SKY.fall) / SKY.settle);
        body = { lift: 0, sx: 1 + 0.2 * k, sy: 1 - 0.22 * k };
    }
    const ball =
        ms < -SKY.ball
            ? 0
            : ms < 0
              ? body.lift * clamp01((ms + SKY.ball) / SKY.ball) ** 2
              : apex * (1 - easeOut(ms / 260));
    return { ...body, ghost, ball: Math.max(0, ball) };
}

// ------------------------------------------------------------------ Cabo Link

/** Tempos do Cabo Link (ms desde o gol): o cabo estica até o outro, "TROCA!" pisca e o sinal vai e volta. */
export const CABO = { from: 200, plug: 320, blinkOn: 560, blink: 240, end: GOAL_CELEB_MS - 200, ping: 700 } as const;

type Pt = { x: number; y: number };

/**
 * Os pontos do cabo de `a` a `b` (já esticado até `u`), caído no meio como fio de verdade, na grade de `px` (pixel art).
 */
export function cablePts(a: Pt, b: Pt, u: number, px: number): Pt[] {
    const d = Math.hypot(b.x - a.x, b.y - a.y);
    const sag = Math.min(40, 8 + d * 0.18);
    const n = Math.max(6, Math.min(28, Math.round(d / 8)));
    const snap = (v: number) => Math.round(v / px) * px;
    const pts: Pt[] = [];
    const last = Math.round(n * clamp01(u));
    for (let i = 0; i <= last; i++) {
        const t = i / n;
        pts.push({ x: snap(a.x + (b.x - a.x) * t), y: snap(a.y + (b.y - a.y) * t + sag * 4 * t * (1 - t)) });
    }
    return pts;
}

/** Onde está o sinal no cabo (0..1, vai e volta) e se o "TROCA!" está aceso. */
export const caboPing = (ms: number) => {
    const v = ((ms - CABO.plug) / CABO.ping) % 2;
    return v < 1 ? v : 2 - v;
};
export const caboBlink = (ms: number) => ms >= CABO.blinkOn && Math.floor((ms - CABO.blinkOn) / CABO.blink) % 2 === 0;

// ------------------------------------------------------------------ Estouro dos Tauros

/** O estouro: 5 Tauros atravessam a quadra, um atrás do outro, dentro dos 2,5 s da comemoração. */
export const STAMPEDE = { n: 5, from: 250, gap: 110, cross: 1500 } as const;
/** A ordem de largada e a faixa da tela (fração da altura) de cada um. */
const BULL_ROW = [0.42, 0.28, 0.7, 0.56, 0.84];
const BULL_ORDER = [0, 2, 1, 4, 3];

/** O Tauros n: quanto já atravessou (x de -0.12 a 1.12 da largura), a faixa (y) e o galope; null fora da quadra. */
export function bullAt(ms: number, n: number): { x: number; y: number; lift: number } | null {
    const u = (ms - STAMPEDE.from - BULL_ORDER[n] * STAMPEDE.gap) / STAMPEDE.cross;
    if (u < 0 || u > 1) return null;
    return { x: -0.12 + 1.24 * u, y: BULL_ROW[n], lift: 4 * Math.abs(Math.sin(ms / 65 + n * 1.7)) };
}
