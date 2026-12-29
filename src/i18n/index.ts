import { CLUBS } from '../engine/cup';
import { ABILITIES, MOVES } from '../engine/data';
import { ITEMS } from '../engine/items';
import type { AttrModifier, MoveModifier } from '../engine/modifiers';
import { DRAIN, type ExplainMoveId, MOVE_EXPLAIN, moveProfile } from '../engine/moves';
import { type CupMode, cupLength, isFinalStage, isLong } from '../store/long-cup';
import { abilityFutsalText } from './ability-text';
import { detectLang, type Lang } from './lang';
import { generatedMoveText } from './move-text';
import { type Dict, pt } from './pt';

export type { Lang } from './lang';
export { LANGS } from './lang';
export type { Dict } from './pt';

/**
 * Dicionários carregados. O português vem junto (é a língua de referência e o reserva de chave faltando); o inglês é um
 * pedaço à parte (~75 KB gzip), baixado só por quem joga em inglês (`loadLang`): o main.tsx espera por ele antes do 1º
 * desenho, e as Configurações já o baixam ao abrir (a troca de língua continua na hora).
 */
const DICTS: Partial<Record<Lang, Dict>> = { pt };
let moveExplainEn: Partial<Record<ExplainMoveId, string>> = {};
const loading: Partial<Record<Lang, Promise<void>>> = {};
const loadedListeners = new Set<() => void>();

/** O dicionário da língua já chegou (o português, sempre). */
export const langReady = (lang: Lang): boolean => DICTS[lang] !== undefined;

/** Baixa o dicionário da língua (uma vez; falhou, a próxima chamada tenta de novo). */
export function loadLang(lang: Lang): Promise<void> {
    if (langReady(lang)) return Promise.resolve();
    loading[lang] ??= import('./en').then(
        (m) => {
            DICTS.en = m.en;
            moveExplainEn = m.moveExplainEn;
            if (want === 'en') current = 'en';
            for (const cb of loadedListeners) cb();
        },
        (e) => {
            delete loading[lang];
            throw e;
        },
    );
    return loading[lang];
}

/** Avisa quando um dicionário chega (o `useLang` redesenha). */
export function onLangLoaded(cb: () => void): () => void {
    loadedListeners.add(cb);
    return () => {
        loadedListeners.delete(cb);
    };
}

/** Caminhos "a.b.c" que levam a um texto do dicionário (com autocompletar e erro de digitação no tsc). */
type Leaves<T, P extends string = ''> = {
    [K in keyof T & (string | number)]: T[K] extends string
        ? `${P}${K}`
        : T[K] extends readonly unknown[]
          ? never
          : T[K] extends (...a: never[]) => unknown
            ? never
            : T[K] extends object
              ? Leaves<T[K], `${P}${K}.`>
              : never;
}[keyof T & (string | number)];

export type TKey = Leaves<Dict>;
export type Vars = Record<string, string | number>;

/** A língua pedida (configurações) e a em uso: a pedida entra quando o dicionário dela chega. */
let want: Lang = detectLang();
let current: Lang = 'pt';

/** Idioma em uso (acompanha `settings.lang` pelo settings-sync). */
export const getLang = (): Lang => current;
export function setLang(lang: Lang) {
    want = lang;
    if (langReady(lang)) current = lang;
    else loadLang(lang).catch(() => {});
}

/** Dicionário do idioma (para listas, textos longos e estruturas: `dict().help.sections`); sem ele, o português. */
export const dict = (lang: Lang = current): Dict => DICTS[lang] ?? pt;

/** Troca `{nome}` pelos valores. */
export function fmt(text: string, vars?: Vars): string {
    if (!vars) return text;
    return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

function lookup(lang: Lang, key: string): string {
    let node: unknown = dict(lang);
    for (const part of key.split('.')) node = (node as Record<string, unknown> | undefined)?.[part];
    if (typeof node === 'string') return node;
    if (lang !== 'pt') return lookup('pt', key);
    return key;
}

/** Texto traduzido, com `{nome}` trocado pelos valores. */
export function t(key: TKey, vars?: Vars, lang: Lang = current): string {
    return fmt(lookup(lang, key), vars);
}

/** Escolhe entre "um|vários" pelo número (1 = singular) e troca `{n}` e os outros valores. */
export function plural(forms: string, n: number, vars?: Vars): string {
    const [one, many = one] = forms.split('|');
    return fmt(n === 1 ? one : many, { n, ...vars });
}

/** Plural de uma chave do dicionário: `tn('common.count.goals', 2)` → "2 gols". */
export function tn(key: TKey, n: number, vars?: Vars, lang: Lang = current): string {
    return plural(lookup(lang, key), n, vars);
}

// ---------------------------------------------------------------------------------------------
// Nomes de dados do Pokémon. Em inglês, sempre os nomes oficiais dos jogos; em português, o que o
// jogo já mostrava (golpes, habilidades e itens seguem com o nome oficial em inglês).

export const moveName = (id: string): string => MOVES[id]?.name ?? id;
export const abilityName = (id: string): string => ABILITIES[id]?.name ?? id;
export const itemName = (id: string): string => dict(current).common.itemName[id] ?? ITEMS[id]?.name ?? id;

/** Descrição do item no idioma do jogo. */
export function itemDesc(id: string, lang: Lang = current): string {
    const d = dict(lang).common;
    const item = ITEMS[id];
    if (item?.kind === 'type' && item.type) return fmt(d.typeItemDesc, { type: typeName(item.type, lang) });
    return d.itemDesc[id] ?? item?.desc ?? '';
}

/** Descrição do golpe: em português a tradução dos dados (quando há), em inglês o texto oficial curto. */
export function moveDesc(id: string, lang: Lang = current): string {
    const m = MOVES[id];
    if (!m) return '';
    return lang === 'pt' ? (m.descPt ?? m.shortDesc) : m.shortDesc;
}

/**
 * O que o golpe faz no futsal: a explicação própria (MOVE_EXPLAIN do motor; inglês em src/i18n/en/move-explain.ts) ou o
 * texto gerado pelos números do motor (src/i18n/move-text.ts). Golpe comum: undefined e a tela usa o texto do tipo.
 */
export function moveExplain(id: string, lang: Lang = current): string | undefined {
    const pt = MOVE_EXPLAIN[id];
    if (!pt) return generatedMoveText(id, lang, dict(lang).stats.lab.kind[moveProfile(id).kind] ?? '');
    if (lang === 'pt') return pt;
    return moveExplainEn[id as ExplainMoveId] ?? pt;
}

/**
 * O que o golpe faz no futsal, sempre (nunca a regra de batalha dos jogos): a explicação própria do golpe ou,
 * sem ela, o texto do tipo de golpe da Golpedex (físico, especial, arrancada...).
 */
export function moveFutsal(id: string, lang: Lang = current): string {
    const own = moveExplain(id, lang);
    if (own) return own;
    const lab = dict(lang).stats.lab;
    const kind = lab.kind[moveProfile(id).kind] ?? '';
    return DRAIN[id] ? fmt(lab.drains, { kind }) : kind;
}

/**
 * Descrição da habilidade (mesma regra dos golpes): o que ela faz no futsal, gerado pelos números do motor. Só a passiva
 * sem efeito mostra o texto dos jogos (o "No competitive use" do Run Away fazia a passiva ativa parecer morta).
 */
export function abilityDesc(id: string, lang: Lang = current): string {
    const futsal = abilityFutsalText(id, lang);
    if (futsal) return futsal;
    const a = ABILITIES[id];
    if (!a) return '';
    return lang === 'pt' ? (a.descPt ?? a.shortDesc) : a.shortDesc;
}

/** Tipo: "Fogo" / "Fire". */
export const typeName = (type: string, lang: Lang = current): string => dict(lang).common.type[type] ?? type;

/** O que vai depois de "Evento · " na carta: o tipo ("Fogo") ou o nome do evento de lista ("Fora da Lei"). */
export const eventName = (s: { type?: string; event?: string } | null | undefined, lang: Lang = current): string =>
    s?.event ? (dict(lang).common.eventName[s.event] ?? s.event) : typeName(s?.type ?? '', lang);

/** Status pelo nome do motor ('par', 'brn'...) ou pelo código do snapshot (1..7). */
export function statusName(s: string | number, lang: Lang = current): string {
    const c = dict(lang).common;
    return (typeof s === 'number' ? c.statusCode[s] : c.status[s]) ?? String(s);
}

/** Fase da copa: "Semifinal" / "Semi-final". */
export const stageName = (stage: number, lang: Lang = current): string => dict(lang).common.stage[stage] ?? '';

/** Nome da partida da copa: a fase da rápida ("Semifinal") ou "Partida 3 de 8" / "Final" na Copa longa. */
export function cupStageName(run: { mode?: CupMode }, stage: number, lang: Lang = current): string {
    if (!isLong(run)) return stageName(stage, lang);
    const d = dict(lang).longCup;
    return isFinalStage({ ...run, stage }) ? d.final : fmt(d.step, { n: stage + 1, total: cupLength(run) });
}
/** Versão curta (placar da partida, gráficos): "Semi" na rápida, "3/8" na longa. */
export function cupStageShort(run: { mode?: CupMode }, stage: number, short: readonly string[]): string {
    if (!isLong(run)) return short[stage] ?? '';
    return isFinalStage({ ...run, stage }) ? (short.at(-1) ?? '') : `${stage + 1}/${cupLength(run)}`;
}

/** Nome do clube rival (o save guarda o nome em português do motor). */
export const clubName = (name: string, lang: Lang = current): string => dict(lang).common.club[name] ?? name;

/**
 * Rival na escalação: o clube de ginásio pela cidade ("vs Pewter"); a Liga Índigo e os times da Rota pelo nome, no
 * idioma do jogo (a cidade da Liga é "Indigo Plateau" no motor e aparecia em inglês na Final).
 */
export const rivalLabel = (name: string, lang: Lang = current): string => {
    const club = CLUBS.find((c) => c.name === name);
    return club && club !== CLUBS.at(-1) ? club.city : clubName(name, lang);
};

/** Título da carta Ícone pela espécie (o save guarda o título em português). */
export const iconTitle = (speciesId: number, saved?: string, lang: Lang = current): string =>
    (lang === 'pt' ? saved : undefined) ?? dict(lang).common.icon[speciesId] ?? saved ?? '';

/** Formação: nome e descrição. */
export const formationText = (id: string, lang: Lang = current) =>
    dict(lang).common.formation[id] ?? { name: id, description: '', up: '', down: '' };

/** Sinergia de história: nome, descrição e combo (a secreta do mesmo time usa o próprio nome como combo). */
export const linkText = (id: string, lang: Lang = current) => {
    const s = dict(lang).common.secretLink[id];
    return (
        dict(lang).common.link[id] ??
        (s ? { name: s.name, desc: s.desc, combo: s.name } : { name: id, desc: '', combo: '' })
    );
};

/** Sinergia secreta (src/store/secret-links.ts): nome, descrição e charada. */
export const secretText = (id: string, lang: Lang = current) =>
    dict(lang).common.secretLink[id] ?? { name: id, desc: '', riddle: '' };

/** "+5%" / "−3%" (mesmo formato das linhas de bônus do motor). */
export const pct = (f: number) => `${f >= 1 ? '+' : '−'}${Math.round(Math.abs(f - 1) * 100)}%`;

/** Patrocínio: nome e efeito. */
export const sponsorText = (id: string, lang: Lang = current) =>
    dict(lang).shop.sponsor[id] ?? { name: id, short: id, desc: '' };

/** Linha de bônus da carta no idioma do jogo (em português é o próprio rótulo do motor). */
export function modLabel(m: AttrModifier, lang: Lang = current): string {
    if (m.source === 'patrocinio') {
        const d = dict(lang);
        const k = Array.isArray(m.attrs) ? m.attrs[0] : undefined;
        return fmt(d.shop.mod, {
            name: sponsorText(m.ref ?? '', lang).name,
            n: m.add ?? 0,
            what: k ? d.common.attr[k].toLowerCase() : d.shop.allAttrs,
        });
    }
    if (lang === 'pt') return m.label;
    const c = dict(lang).common;
    const f = m.factor ?? 1;
    switch (m.source) {
        case 'edicao':
            return fmt(c.mod.edition, { n: m.add ?? 0 });
        case 'evolucao':
            return fmt(c.mod.evolved, { n: m.add ?? 0 });
        case 'habilidade': {
            const k = Array.isArray(m.attrs) ? m.attrs[0] : undefined;
            return fmt(c.mod.ability, {
                name: abilityName(m.ref ?? ''),
                attr: k ? c.attr[k] : '',
                pct: pct(f),
            });
        }
        case 'item':
            if (m.ref === 'eviolite') return fmt(c.mod.eviolite, { pct: pct(f) });
            if (m.ref === 'everstone') return fmt(c.mod.everstone, { pct: pct(f) });
            return m.ref === 'choiceband' ? c.mod.choiceBand : m.label;
        case 'tipo':
            return c.mod.fairy;
        case 'capitao':
            return m.ref === 'self'
                ? c.mod.captain
                : fmt(m.ref === 'same' ? c.mod.captainSame : c.mod.captainAura, { pct: pct(f) });
        case 'sinergia':
            return fmt(m.ref === 'mono' ? c.mod.monoSynergy : c.mod.typeSynergy, { pct: pct(f) });
        case 'historia':
            return fmt(m.ref === 'secret' ? c.mod.secretSynergy : c.mod.storySynergy, { pct: pct(f) });
        case 'posicao':
            return fmt(c.mod.offPosition, { pct: pct(f) });
        case 'torcida':
            return fmt(c.mod.crowd, { pct: pct(f) });
        default:
            return m.label;
    }
}

/** Linha de golpe fortalecido/travado no idioma do jogo. */
export function moveModLabel(m: MoveModifier, lang: Lang = current): string {
    if (lang === 'pt' || !m.ref) return m.label;
    const c = dict(lang).common;
    if (m.factor === 0) return c.mod.choiceLocked;
    if (m.ref === 'mt') return fmt(c.mod.taughtMove, { n: Math.round((m.factor - 1) * 100) });
    const name = ITEMS[m.ref] ? itemName(m.ref) : abilityName(m.ref);
    return fmt(c.mod.moveBoost, { name, n: Math.round((m.factor - 1) * 100) });
}
