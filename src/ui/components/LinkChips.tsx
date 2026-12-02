import type { CSSProperties } from 'react';
import { species } from '../../engine/data';
import type { PokemonInstance } from '../../engine/instance';
import { type ActiveLink, computeLinks, type LinkDef } from '../../engine/links';
import { computeSynergies, type Synergy } from '../../engine/synergy';
import { linkText, secretText, typeName } from '../../i18n';
import { useT } from '../../i18n/react';
import { useGame } from '../../store/game-store';
import { combosFoundOf } from '../../store/secret-links';
import { TYPE_COLOR } from '../type-colors';
import { HudIcon } from './MatchHud';

/** Selo de uma sinergia de história ("★ Gênese +8%"), com a descrição no title. */
export function LinkChip({
    def,
    bonus = def.bonus,
    special,
    fresh,
}: {
    def: LinkDef;
    bonus?: number;
    /** Sinergia especial completa: selo com o brilho da aura. */
    special?: boolean;
    fresh?: boolean;
}) {
    const { t, lang } = useT();
    const found = useGame((s) => s.profile.combosFound);
    const pct = <b>+{Math.round((bonus - 1) * 100)}%</b>;
    // secreta do mesmo time (fase 2): o bônus vale e aparece (carta = campo), o nome só depois de descoberta
    if (def.secret) {
        const known = combosFoundOf({ combosFound: found }).includes(def.secret);
        const txt = secretText(def.secret, lang);
        return (
            <span
                className={`link-chip secret-chip${known ? ' known' : ''}${fresh ? ' fresh' : ''}`}
                title={known ? txt.desc : t('common.secretUi.teamChipTitle')}
                data-secret={known ? def.secret : undefined}
            >
                <HudIcon kind="max" /> {known ? txt.name : t('common.secretUi.chip')} {pct}
            </span>
        );
    }
    const txt = linkText(def.id, lang);
    return (
        <span
            className={`link-chip${fresh ? ' fresh' : ''}${special ? ` special aura-${def.id}` : ''}`}
            title={t('team.linkTitle', { desc: txt.desc, combo: txt.combo })}
        >
            <HudIcon kind="max" /> {txt.name} {pct}
        </span>
    );
}

/**
 * Selo de uma sinergia secreta com o rival (src/store/secret-links.ts): "???" até ela acontecer em quadra; descoberta,
 * mostra o nome. Só tela: não tem bônus, então não tem número (as do mesmo time são `LinkChip` com o `+N%`).
 */
export function SecretChip({ id, known }: { id: string; known: boolean }) {
    const { t, lang } = useT();
    const txt = secretText(id, lang);
    return (
        <span
            className={`link-chip secret-chip${known ? ' known' : ''}`}
            title={known ? `${txt.desc} ${t('common.secretUi.screenOnly')}` : t('common.secretUi.chipTitle')}
            data-secret={known ? id : undefined}
        >
            <HudIcon kind="max" /> {known ? txt.name : t('common.secretUi.chip')}
        </span>
    );
}

/** Cores da aura do monotipo: a do tipo, um clarão e a do tipo de novo (as mesmas variáveis das auras especiais). */
export const monoAura = (type: string) =>
    ({ '--a1': TYPE_COLOR[type], '--a2': '#fff6d0', '--a3': TYPE_COLOR[type] }) as CSSProperties;

/** Selo de uma sinergia de tipo ("Fogo ×3 +6%"; `plus`: "+Fogo ×3 +6%", a que a carta da escolha do draft ativa ou sobe). */
export function SynergyChip({ s, plus, fresh }: { s: Synergy; plus?: boolean; fresh?: boolean }) {
    const { t, lang } = useT();
    const pct = Math.round((s.bonus - 1) * 100);
    if (s.mono && !plus)
        return (
            <span
                className={`link-chip syn-chip special aura-mono${fresh ? ' fresh' : ''}`}
                style={monoAura(s.type)}
                title={t('team.monoTitle', { type: typeName(s.type, lang), n: s.mono, pct })}
            >
                <HudIcon kind="max" /> {t('team.mono', { type: typeName(s.type, lang) })} ×{s.mono} <b>+{pct}%</b>
            </span>
        );
    return (
        <span
            className={`link-chip syn-chip${fresh ? ' fresh' : ''}`}
            style={{ borderColor: TYPE_COLOR[s.type] }}
            title={t('team.synTitle', { type: typeName(s.type, lang), n: s.count, pct })}
        >
            {plus ? (
                // no draft, embaixo da carta: o tipo, quantos ficam e o bônus ("+Voador ×2 +3%")
                <>
                    +{typeName(s.type, lang)} <span className="syn-n">×{s.count}</span> <b>+{pct}%</b>
                </>
            ) : (
                <>
                    {typeName(s.type, lang)} ×{s.count} <b>+{pct}%</b>
                </>
            )}
        </span>
    );
}

/** As sinergias de tipo e de história de um time, numa linha só (some se não há nenhuma). */
export function TeamSynergies({
    lineup,
    rest,
}: {
    lineup: readonly PokemonInstance[];
    /** Resto do elenco (só conta pro monotipo). */
    rest?: readonly PokemonInstance[];
}) {
    const syn = computeSynergies(lineup, rest);
    const links = computeLinks(lineup);
    if (!syn.length && !links.length) return null;
    return (
        <div className="syn-row">
            {syn.map((s) => (
                <SynergyChip key={s.type} s={s} />
            ))}
            <LinkChips links={links} />
        </div>
    );
}

export function LinkChips({ links }: { links: readonly ActiveLink[] }) {
    return (
        <>
            {links.map((l) => (
                <LinkChip key={l.def.id} def={l.def} bonus={l.bonus} special={l.full && l.def.special} />
            ))}
        </>
    );
}

/** Sinergias que `candidate` ativaria (ou subiria de degrau) se entrasse entre os titulares `lineup`. */
export function newLinks(lineup: readonly PokemonInstance[], candidate: PokemonInstance): ActiveLink[] {
    const before = new Map(computeLinks(lineup).map((l) => [l.def.id, l.bonus]));
    return computeLinks([...lineup, candidate]).filter(
        (l) => l.members.includes(candidate.uid) && (before.get(l.def.id) ?? 0) < l.bonus,
    );
}

/** Sinergias de tipo que `candidate` ativaria ou subiria de degrau entre os titulares `lineup`. */
export function newSynergies(lineup: readonly PokemonInstance[], candidate: PokemonInstance): Synergy[] {
    const before = new Map(computeSynergies(lineup).map((s) => [s.type, s.count]));
    return computeSynergies([...lineup, candidate]).filter(
        (s) => (before.get(s.type) ?? 0) < s.count && species(candidate.speciesId).types.includes(s.type),
    );
}
