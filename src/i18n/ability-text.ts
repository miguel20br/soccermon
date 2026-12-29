import { abilityEffect } from '../engine/abilities';
import type { Lang } from './lang';

/**
 * O que a passiva faz no futsal, gerado pelos números do motor (src/engine/abilities.ts), como o texto dos golpes
 * (move-text.ts): se um número mudar no motor, a ficha muda junto. Passiva sem efeito: undefined.
 */
const L = {
    pt: {
        attr: {
            pace: 'Velocidade',
            dribble: 'Drible',
            shooting: 'Chute',
            passing: 'Passe',
            tackling: 'Desarme',
            strength: 'Força',
            positioning: 'Leitura',
            goalkeeping: 'Goleiro',
        } as Record<string, string>,
        status: {
            par: 'paralisia',
            slp: 'sono',
            psn: 'veneno',
            brn: 'queimadura',
            frz: 'congelamento',
            confusion: 'confusão',
            infatuation: 'paixão',
        } as Record<string, string>,
        and: ' e ',
        clutch: '{p} Chute e Drible quando cansa (fôlego abaixo de 45%)',
        aura: 'rivais a até {r} m: {p} {a}',
        onTackled: 'quem desarma ele: {n}% de chance de {s}',
        immuneAll: 'imune a status',
        immune: 'imune a {s}',
        immuneDebuff: 'não perde atributo pra golpe do rival',
        whenStatused: 'com status: {m}',
        intercept: '{p} na interceptação de passes',
        weakMove: 'golpes fracos {x}x mais fortes',
        statusChance: 'golpes com {x}x mais chance de status',
        drainAura: 'rivais perto gastam {p} de fôlego',
        statusDuration: 'status que recebe duram {p} menos',
        typeBoost: 'efeito do tipo {p} mais forte',
        regen: 'recupera fôlego durante o jogo',
        onTackledBoost: 'ao sofrer desarme: {m}',
        transform:
            'Transformação: no apito inicial, o Ditto vira uma cópia do melhor Pokémon da posição dele em quadra, de qualquer um dos times.',
    },
    en: {
        attr: {
            pace: 'Pace',
            dribble: 'Dribbling',
            shooting: 'Shooting',
            passing: 'Passing',
            tackling: 'Defending',
            strength: 'Physical',
            positioning: 'Positioning',
            goalkeeping: 'Goalkeeping',
        } as Record<string, string>,
        status: {
            par: 'paralysis',
            slp: 'sleep',
            psn: 'poison',
            brn: 'burn',
            frz: 'freeze',
            confusion: 'confusion',
            infatuation: 'infatuation',
        } as Record<string, string>,
        and: ' and ',
        clutch: '{p} Shooting and Dribbling when tired (stamina below 45%)',
        aura: 'rivals within {r} m: {p} {a}',
        onTackled: 'whoever tackles it: {n}% chance of {s}',
        immuneAll: 'immune to status',
        immune: 'immune to {s}',
        immuneDebuff: 'rival moves cannot lower its stats',
        whenStatused: 'with a status: {m}',
        intercept: '{p} when intercepting passes',
        weakMove: 'weak moves {x}x stronger',
        statusChance: 'moves get {x}x the status chance',
        drainAura: 'nearby rivals spend {p} stamina',
        statusDuration: 'statuses it receives last {p} less',
        typeBoost: 'type effect {p} stronger',
        regen: 'recovers stamina during the match',
        onTackledBoost: 'when tackled: {m}',
        transform:
            'Transform: at kick-off, Ditto becomes a copy of the best Pokémon in its position on the court, from either team.',
    },
};

const fmt = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ''));
/** 1.08 → "+8%", 0.92 → "−8%". */
const pct = (f: number) => {
    const n = Math.round((f - 1) * 100);
    return `${n >= 0 ? '+' : '−'}${Math.abs(n)}%`;
};
const num = (x: number, lang: Lang) => (lang === 'pt' ? String(x).replace('.', ',') : String(x));

export function abilityFutsalText(id: string, lang: Lang): string | undefined {
    const e = abilityEffect(id);
    const t = L[lang];
    if (e.transform) return t.transform;
    const mods = (m: Partial<Record<string, number>>) =>
        Object.entries(m)
            .map(([k, f]) => `${pct(f ?? 1)} ${t.attr[k] ?? k}`)
            .join(', ');
    const statuses = (list: readonly string[]) => {
        const names = list.map((s) => t.status[s] ?? s);
        return names.length > 1 ? `${names.slice(0, -1).join(', ')}${t.and}${names.at(-1)}` : names.join('');
    };
    const parts: string[] = [];
    if (e.mods) parts.push(mods(e.mods));
    if (e.clutch) parts.push(fmt(t.clutch, { p: pct(e.clutch) }));
    if (e.aura) parts.push(fmt(t.aura, { r: num(e.aura.radius, lang), p: pct(e.aura.factor), a: t.attr[e.aura.attr] }));
    if (e.onTackled)
        parts.push(fmt(t.onTackled, { n: Math.round(e.onTackled.chance * 100), s: t.status[e.onTackled.status] }));
    if (e.immune === 'all') parts.push(t.immuneAll);
    else if (e.immune) parts.push(fmt(t.immune, { s: statuses(e.immune) }));
    if (e.immuneDebuff) parts.push(t.immuneDebuff);
    if (e.whenStatused) parts.push(fmt(t.whenStatused, { m: mods(e.whenStatused) }));
    if (e.interceptBonus) parts.push(fmt(t.intercept, { p: pct(1 + e.interceptBonus) }));
    if (e.weakMoveBoost) parts.push(fmt(t.weakMove, { x: num(e.weakMoveBoost, lang) }));
    if (e.statusChanceBoost) parts.push(fmt(t.statusChance, { x: num(e.statusChanceBoost, lang) }));
    if (e.drainAura) parts.push(fmt(t.drainAura, { p: pct(e.drainAura) }));
    if (e.statusDuration) parts.push(fmt(t.statusDuration, { p: `${Math.round((1 - e.statusDuration) * 100)}%` }));
    if (e.typeBoost) parts.push(fmt(t.typeBoost, { p: `${Math.round((e.typeBoost - 1) * 100)}%` }));
    if (e.regen) parts.push(t.regen);
    if (e.onTackledBoost) parts.push(fmt(t.onTackledBoost, { m: mods(e.onTackledBoost) }));
    if (!parts.length) return undefined;
    const s = parts.join('; ');
    return `${s[0].toUpperCase()}${s.slice(1)}.`;
}
