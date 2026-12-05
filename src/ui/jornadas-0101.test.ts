import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_FORMATION } from '../engine/formations';
import { nextDraftSlot, useGame } from '../store/game-store';

// sem IndexedDB no Node: o save fica só na memória
vi.mock('idb-keyval', () => ({ get: async () => undefined, set: async () => {}, del: async () => {} }));

/**
 * Jornadas "de trás pra frente" da 0.10.1 (JORNADAS.md, aprovadas pelo Miguel em 02/12/2026): 1ª visita mais curta,
 * selos no menu de modos, o verdão do Time Ultimate abrindo o pacote, sinergia embaixo da carta do draft, balão com o
 * resto da tela escuro e o Escolher da ficha do 1 de 5 num passo só. Sem cada conserto, o teste falha.
 */
const src = (f: string) => readFileSync(new URL(f, import.meta.url), 'utf8');
const g = () => useGame.getState();

describe('1ª visita: menos telas até o apito', () => {
    beforeEach(() => {
        useGame.setState({ run: null, onboarded: false, records: { ...g().records, cups: 0 } });
    });

    it('a 1ª copa pula a formação: começa no capitão, no Losango', () => {
        g().newRun('Pallet FC', 'jornada-1');
        expect(g().run!.status).toBe('captain');
        expect(g().run!.formation).toBe(DEFAULT_FORMATION);
        expect(g().run!.options).toHaveLength(3);
    });

    it('da 2ª copa em diante (e na Copa do Dia e na Rota) a tela de formação continua', () => {
        g().newRun('Pallet FC', 'jornada-1');
        g().newRun('Pallet FC', 'jornada-2');
        expect(g().run!.status).toBe('formation');
        useGame.setState({ onboarded: false });
        g().newRun('Pallet FC', 'jornada-3', undefined, 'longa');
        expect(g().run!.status).toBe('formation');
    });

    it('a faixa do Desafio de Natal (que pede conta) só aparece pra quem já terminou uma copa', () => {
        expect(src('./ambientes/Estadio.tsx')).toMatch(/\{hydrated && cups > 0 && <DesafioStrip variant="led" \/>\}/);
    });
});

describe('draft: a próxima vaga já vem acesa', () => {
    const toDrafting = () => {
        useGame.setState({ onboarded: true });
        g().newRun('Pallet FC', 'jornada-vaga');
        g().chooseFormation(DEFAULT_FORMATION);
        g().pick(g().run!.options[0].uid, { zone: 'lineup', index: 0 });
    };

    it('a vaga da vez é a 1ª vazia da quadra, depois a do banco', () => {
        expect(nextDraftSlot({ lineup: ['a', '', ''], bench: ['', ''] })).toEqual({ zone: 'lineup', index: 1 });
        expect(nextDraftSlot({ lineup: ['a', 'b'], bench: ['c', ''] })).toEqual({ zone: 'bench', index: 1 });
    });

    it('a tela acende a vaga sozinha, antes da pintura', () => {
        expect(src('./screens/Draft.tsx')).toMatch(
            /useLayoutEffect\(\(\) => \{\s+const r = useGame\.getState\(\)\.run;\s+if \(needSlot && r\) chooseSlot\(nextDraftSlot\(r\)\);/,
        );
    });

    it('tocar em outra vaga vazia troca, e voltar mostra as mesmas 3 (não é sorteio a mais)', () => {
        toDrafting();
        g().chooseSlot({ zone: 'lineup', index: 1 });
        const first = g().run!.options.map((o) => o.speciesId);
        g().chooseSlot({ zone: 'bench', index: 0 });
        expect(g().run!.draftSlot).toEqual({ zone: 'bench', index: 0 });
        g().chooseSlot({ zone: 'lineup', index: 1 });
        expect(g().run!.draftSlot).toEqual({ zone: 'lineup', index: 1 });
        expect(g().run!.options.map((o) => o.speciesId)).toEqual(first);
    });
});

describe('draft: a sinergia que a carta forma, embaixo dela', () => {
    it('"+Voador ×2 +3%" com a conta de sempre (computeSynergies), embaixo da carta', () => {
        expect(src('./components/LinkChips.tsx')).toMatch(
            /\+\{typeName\(s\.type, lang\)\} <span className="syn-n">×\{s\.count\}<\/span> <b>\+\{pct\}%<\/b>/,
        );
        const draft = src('./screens/Draft.tsx');
        // depois da carta (e do golpe máximo do capitão), não em cima
        expect(draft).toMatch(
            /<CaptainMax inst=\{o\} \/>\}\s+\{\(\(\) => \{[\s\S]{0,700}newSynergies\(filled, o\)\[0\]/,
        );
        expect(draft).toContain('className="option-links option-syn"');
    });
});

describe('quem volta: selos no menu de modos', () => {
    it('Copa do Dia nova, Pacote pronto (ou quando chega o grátis) e quanto falta no Desafio', () => {
        const menu = src('./screens/ModeMenu.tsx');
        expect(menu).toMatch(/!playedToday && \{ atual: t\('home\.modes\.selo\.daily'\) \}/);
        expect(menu).toMatch(/stackCount\(u, now\) > 0\s+\? \{ ultimate: t\('home\.modes\.selo\.pack'\) \}/);
        // ao lado do AO VIVO, não embaixo do nome (lá empurrava os itens do Clássico pra cima da torcida)
        expect(menu).toMatch(
            /<span className="mm-onair-row">\s+<span className="tv-onair">[\s\S]{0,600}\{selos\[m\] && <span className="mm-selo">\{selos\[m\]\}<\/span>\}\s+<\/span>/,
        );
        expect(src('./components/DesafioNatal.tsx')).toMatch(/variant === 'home' && toNext/);
        // em pé, o Modo Clássico tem uma linha de texto só, acima da torcida (o "Duelo" caía na arquibancada)
        const css = src('./screens/mode-menu.css');
        expect(css).toMatch(
            /\.mm-s-atual \.mm-tag \{\s+display: none;\s+\}\s+[^@]*\.mm-s-atual \.mm-chips \{\s+display: block;\s+text-wrap: balance;/,
        );
        expect(css).toMatch(
            /@media \(max-width: 359px\) and \(orientation: portrait\) \{\s+\/\*[^*]*\*\/\s+\.mm-s-atual \.mm-tag \{\s+display: block;\s+max-width: calc\(100% - 64px\);\s+\}\s+\.mm-s-atual \.mm-chips \{\s+display: none;/,
        );
    });
});

describe('Time Ultimate pela 1ª vez', () => {
    it('o verdão "ABRA O 1º PACOTE" abre os pacotes ali e emenda no craque (não leva mais pra Loja)', () => {
        const home = src('./ultimate/Home.tsx');
        expect(home).toContain('className="btn cb cb-green es-play" onClick={onOpenPacks}');
        expect(home).not.toMatch(/es-play" onClick=\{\(\) => onTab\('shop'\)\}/);
        const ut = src('./ultimate/Ultimate.tsx');
        expect(ut).toMatch(/setChain\(!pendingFull\(s\)\);\s+openKind\(\);/);
        expect(ut).toMatch(/setPack\(null\);\s+if \(chain\) nextPick\(\);/);
    });

    it('escolha 1 de 5: o Escolher da ficha já fica com a carta (sem o "Ficar com" depois)', () => {
        const pick = src('./ultimate/PickMoment.tsx');
        expect(pick).toMatch(/primary: true,\s+onClick: \(\) => keep\(i\),/);
        expect(pick).not.toContain("t('ultimate.pick.keep'");
        expect(pick).not.toContain('setSel');
    });
});

describe('menu de modos no celular deitado (740x360, 844x390, 915x412)', () => {
    it('sem Pokémon nem balão por cima do texto, texto com fundo e o pacote do UT dentro do cartão', () => {
        const css = src('./screens/mode-menu.css');
        const land = css.slice(css.indexOf('/* celular deitado: tudo numa tela, o JOGAR sem rolar */'));
        expect(land).toMatch(
            /:is\(\.mm-s-atual, \.mm-s-ultimate\) \.mm-sc \.mm-pt,\s+\.mm-s-atual \.mm-pass,\s+\.mm-hero-atual,\s+\.mm-say \{\s+display: none;/,
        );
        expect(land).toMatch(/\.mm-s-atual \.mm-slice-txt \{[^}]*background: rgb\(8 11 34 \/ 0\.78\);/);
        expect(land).toMatch(/\.mm-ut-open \.mm-s-ultimate:not\(\.on\) \.mm-hero \{\s+display: none;/);
        // o deitado largo (915x412) não pega as regras do PC (a pilha de 560 px passava da tela)
        expect(css).toContain(
            '@media (min-width: 900px) and (min-height: 561px) {\n    .mm-c-stack {\n        min-height: 560px;',
        );
        expect(src('./tv.css')).toContain('@media (min-width: 900px) and (min-height: 561px) {');
    });
});

describe('balão do 1º acesso ao Time Ultimate', () => {
    // E-05 (ADR 0010, 04/12): sem time quem ensina é o pacote tremendo na quadra (sem balão); os balões do modo
    // (Objetivos e Loja) vêm quando o time cai nas vagas
    it('sem time, nenhum balão no pacote; os do modo só com o time na quadra', () => {
        expect(src('./ultimate/Home.tsx')).toContain(
            `<Coach id="ut" when={!!versus} targets={['#ut-tab-goals', '#ut-tab-shop']} />`,
        );
        expect(src('./ultimate/FirstCourt.tsx')).toContain(
            `<Coach id="ut" when={stage === 'ready'} targets={['#ut-tab-goals', '#ut-tab-shop']} />`,
        );
    });
});

describe('draft no celular baixo (320x568)', () => {
    it('o Escalar cabe acima da barra: as cartas medem pelo conteúdo e a faixa do time fica baixa e sem texto', () => {
        const css = src('./draft.css');
        expect(css).toMatch(/\.draft-pick > \.cpack-stage \{\s+flex-shrink: 0;/);
        // uma linha só em cima da carta (a sinergia, senão a 1ª dupla, senão o NOVO): a coluna não cresce
        expect(css).toMatch(
            /\.draft-pick3 \.option:has\(\.option-syn\) \.option-links:not\(\.option-syn\),\s+\.draft-pick3 \.option-links:has\(\.link-chip\) \.novo-seal,\s+\.draft-pick3 \.option-links \.link-chip ~ \.link-chip \{\s+display: none;/,
        );
        expect(css).toMatch(
            /\.dp-fit \.slot\.filled :is\(\.pos-badge, \.slot-name, \.slot-rating, \.slot-evo, \.slot-edition\),\s+\.dp-fit \.slot\.empty \.slot-empty \{\s+display: none;/,
        );
    });
});

describe('balão do tutorial com o resto da tela escuro', () => {
    it('um recorte em volta do alvo (~65%), com o fade de 220 ms e sem pulso no reduzir movimento', () => {
        const css = src('./coach/coach.css');
        expect(css).toMatch(/\.coach-ring \{[^}]*box-shadow: 0 0 0 200vmax rgb\(4 6 22 \/ 0\.65\);/);
        expect(css).toMatch(/\.coach \{[^}]*transition: opacity 220ms/);
        expect(css).toMatch(
            /:root\[data-reduce-motion="true"\] :is\(\.coach-ring, \.coach-finger\) \{\s+animation: none;/,
        );
    });
});
