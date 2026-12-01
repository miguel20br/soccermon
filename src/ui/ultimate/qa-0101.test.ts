import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Consertos da auditoria do Clube do Time Ultimate (01/12/2026, `auditoria-ut-0101`). Como na rodada 2 da 0.10.0, o
 * teste lê o código e cobra a regra do conserto (sem ele, falha).
 */
const src = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');

describe('auditoria do Clube (0.10.1)', () => {
    it('capitão no banco: nem a quadra nem a grade de Cartas mostram o "C" (só vale o capitão em quadra)', () => {
        const squad = src('./Squad.tsx');
        expect(squad).toContain('const capUid = fieldCaptain(u.team);');
        expect(squad).toMatch(/captainUid=\{capUid\}/);
        expect(squad).not.toContain('u.team.captainUid}');
        expect(src('./Club.tsx')).toMatch(/captain=\{c\.uid === capUid\}/);
    });

    it('Trocar, Banco e Ver carta fecham a folha do titular antes de abrir a sua (nada de folha em cima de folha)', () => {
        const squad = src('./Squad.tsx');
        expect(squad).toMatch(/const fromWhy = \(go: \(\) => void\) => \(\) => \{\s+if \(!wide\) setFocus\(null\);/);
        expect(squad).toContain('onClick={fromWhy(() => setSlot(i))}');
        expect(squad).toContain('onClick={fromWhy(() => setBenchFor(i))}');
        expect(squad).toMatch(/onClick=\{fromWhy\(\(\) =>\s+openCard\(/);
    });

    it('cobrador de escanteio numa lista como a do capitão (no lugar das setas), que fecha ao escolher', () => {
        expect(src('./Squad.tsx')).toMatch(/\n\s+quickPick\n/);
        const lineup = src('../screens/Lineup.tsx');
        expect(lineup).toMatch(/quickPick \? \(\s+<ul className="ut-slot-list">/);
        expect(lineup).toMatch(/onCorner\(\{ cornerTakerUid: uid \|\| null \}\);\s+close\(\);/);
        expect(src('../kit/controls.tsx')).toContain("typeof children === 'function' ? children(close) : children");
    });

    it('ficha aberta pela quadra tem as ações da grade de Cartas (Evoluir…), com botões de 44 px', () => {
        const squad = src('./Squad.tsx');
        expect(squad).toContain('const card = useCardActions(');
        expect(squad).toContain('actions: card.actions(p)');
        expect(squad).toContain('modalActions={card.actions(lineup[shown])}');
        expect(squad).toContain('{card.sheets}');
        expect(src('./Club.tsx')).toContain('const { actions, sheets } = useCardActions(onSquad);');
        expect(src('../styles.css')).toMatch(/\.modal-actions\.has-main > \.k-chip \{[^}]*min-height: 44px;/);
    });

    it('a volta da partida reabre o Clube no segmento em que o jogador estava (não no Elenco)', () => {
        const ut = src('./Ultimate.tsx');
        expect(ut).toContain('useState<ClubSeg>(lastSeg)');
        expect(ut).toMatch(/const setSeg = \(s: ClubSeg\) => \{\s+lastSeg = s;/);
    });

    it('capitão, tática e formação: escolheu, a folha fecha (sem o toque a mais no X)', () => {
        expect(src('./Squad.tsx')).toMatch(/setTeam\(\{ captainUid: uid \}\);\s+close\(\);/);
        const lineup = src('../screens/Lineup.tsx');
        expect(lineup).toMatch(/onTactic\(tc\);\s+if \(quickPick\) close\(\);/);
        expect(lineup).toMatch(/onFormation\(id\);\s+if \(quickPick\) close\(\);/);
    });

    it('PC: Trocar, Banco e Ver carta logo embaixo da carta do titular, antes do porquê', () => {
        const chem = src('./Chemistry.tsx');
        expect(chem).toMatch(/\{head\}\s+\{\/\*[^*]*\*\/\}\s+\{head && acts\}/);
        expect(chem).toContain('{!head && acts}');
    });

    it('cartão do time: nota, química e força rolam até o número novo (CountUp), não pulam', () => {
        const squad = src('./Squad.tsx');
        expect(squad).toContain('<CountUp to={avg} />');
        expect(squad).toMatch(/<CountUp to=\{chem\} format=/);
    });

    it('química: os ícones "Na coleção" abrem a ficha da carta', () => {
        expect(src('./Chemistry.tsx')).toMatch(/<button[\s\S]*?onClick=\{\(\) => onCard\(c\)\}\s*>\s*<MonIcon/);
        expect(src('./Squad.tsx')).toContain('onCard={(c) => openCard(c, { actions: card.actions(c) })}');
    });
});
