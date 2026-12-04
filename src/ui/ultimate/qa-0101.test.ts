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
        expect(squad).toMatch(/const fromWhy = \(go: \(\) => void\) => \(\) => \{\s+if \(!wide\) setWhy\(null\);/);
        expect(squad).toContain('onClick={fromWhy(() => setSlot(i))}');
        expect(squad).toContain('onClick={fromWhy(() => setBenchFor(i))}');
        expect(squad).toMatch(/onClick=\{fromWhy\(\(\) =>\s+openCard\(/);
    });

    it('cobrador de escanteio numa lista como a do capitão (no lugar das setas), que fecha ao escolher', () => {
        expect(src('./Squad.tsx')).toMatch(/\n\s+quickPick\n/);
        const lineup = src('../screens/Lineup.tsx');
        expect(lineup).toMatch(/<div className="corner-taker">\s+<h3>[^<]*<\/h3>\s+<ul className="ut-slot-list">/);
        expect(lineup).toMatch(/onCorner\(\{ cornerTakerUid: uid \|\| null \}\);\s+close\(\);/);
        expect(src('../kit/controls.tsx')).toContain("typeof children === 'function' ? children(close) : children");
    });

    it('ficha aberta pela quadra tem as ações da grade de Cartas (Evoluir…), com botões de 44 px', () => {
        const squad = src('./Squad.tsx');
        expect(squad).toContain('const card = useCardActions(');
        expect(squad).toContain('actions: actionsOf(p)');
        expect(squad).toContain('modalActions={actionsOf(lineup[shown])}');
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
        expect(src('./Squad.tsx')).toContain('onCard={(c) => openCard(c, { actions: actionsOf(c) })}');
    });

    it('quadra do Clube com o toque da Copa: toque em dois troca (até com o banco), de novo no mesmo abre a química', () => {
        const squad = src('./Squad.tsx');
        expect(squad).not.toContain('onSlotTap');
        expect(squad).toContain('onSelect={setSel}');
        expect(squad).toContain('onOpen={open}');
        const lineup = src('../screens/Lineup.tsx');
        expect(lineup).not.toContain('onSlotTap');
        // trocou pela folha (Trocar, Banco): a vaga marcada pelo 1º toque cai, senão o próximo toque trocaria quem entrou
        expect(lineup).toMatch(/lastTeam\.current = teamKey;\s+setSelected\(null\);\s+onSelect\?\.\(null\);/);
        // o mesmo onSlot da Copa: 1º toque marca, 2º noutra troca, 2º na mesma abre (onOpen no Time Ultimate)
        expect(lineup).toMatch(
            /if \(!selected\) \{\s+pick\(ref\);\s+return;\s+\}\s+if \(selected\.zone !== ref\.zone \|\| selected\.index !== ref\.index\) \{\s+onSwap\(selected, ref\);\s+\} else if \(onOpen\) \{\s+onOpen\(ref\);/,
        );
    });

    it('o plano (capitão, tática, formação, bola parada) numa faixa logo embaixo da quadra do Clube', () => {
        const squad = src('./Squad.tsx');
        expect(squad).toMatch(/\n\s+planBelow\n/);
        expect(squad).toMatch(/plan=\{\s+<SheetRow\s+className="vt-row"\s+icon="armband"/);
        const lineup = src('../screens/Lineup.tsx');
        expect(lineup).toMatch(/<\/section>\s+\{planBelow && planPanel\}\s+<\/div>/);
        expect(lineup).toContain('{!planBelow && planPanel}');
        expect(src('../vestiario.css')).toMatch(
            /\.vt-room > \.vt-band \{\s+grid-template-columns: repeat\(2, minmax\(0, 1fr\)\);/,
        );
    });

    it('lista de Trocar mostra a química que o time teria, com a troca do store e a conta da quadra', () => {
        const squad = src('./Squad.tsx');
        expect(squad).toContain('chemTotal(chemOf({ ...u, team: teamWith(u.team, i, uid) }).ch)');
        expect(squad).toMatch(/setMember as teamWith,/);
        expect(squad).toMatch(
            /<small className="ut-slot-chem">[\s\S]{0,200}\{chem !== chemNow && <Diff n=\{chem - chemNow\} \/>\}/,
        );
    });

    it('Capitão na ficha de um titular: o mesmo botão no Time Ultimate e na Copa', () => {
        expect(src('./Club.tsx')).toMatch(
            /order\.slice\(0, STARTERS\)\.includes\(c\.uid\)\s+\? \[captainAction\(t, c\.uid === fieldCaptain\(u\.team\), \(\) => setTeam\(\{ captainUid: c\.uid \}\)/,
        );
        expect(src('../screens/Lineup.tsx')).toMatch(
            /modalActions=\{\s+onCaptain && lineup\.includes\(detailInst\.uid\)\s+\? \[\s*captainAction\(/,
        );
    });

    it('a lista do cobrador tem estilo também fora do Time Ultimate (na Copa o ultimate.css não carrega)', () => {
        expect(src('../vestiario.css')).toMatch(/\n\.ut-slot-row \{\s+display: grid;/);
        expect(src('./ultimate.css')).not.toMatch(/\n\.ut-slot-row \{/);
    });

    it('escolha 1 de 5: tocar na carta abre a ficha, e o Escolher fica só nela (e já fica com a carta, jornadas)', () => {
        const pick = src('./PickMoment.tsx');
        expect(pick).not.toContain('onTap=');
        expect(pick).not.toMatch(/<FutCard[^/]*\baction=\{/);
        expect(pick).toMatch(/modalActions=\{\[\s+\{[\s\S]{0,400}primary: true,\s+onClick: \(\) => keep\(i\),/);
    });

    it('Evoluções mostram a próxima forma, não a final (Gastly não parece virar Gengar direto)', () => {
        const goals = src('./Goals.tsx');
        expect(goals).toContain('<FutCard inst={evoStep(card, e)}');
        expect(goals).toContain('evoStep(card, newEvo(card, chosen))');
        expect(goals).not.toContain('evoPreview');
    });
});
