/**
 * Configuração paramétrica da partida. Futsal 5v5 é só um preset — 7v7/11v11 entram como novos presets.
 * Unidades: metros e segundos. O tempo simulado é comprimido: cada tempo dura `halfSeconds` de simulação,
 * exibido no relógio como `displayHalfMinutes`.
 */
export interface MatchConfig {
    preset: string;
    teamSize: number;
    benchSize: number;
    pitch: {
        length: number; // eixo x (gol da casa em x=0, gol visitante em x=length)
        width: number; // eixo y
        goalWidth: number;
        penaltyAreaDepth: number; // área do goleiro
        penaltyAreaWidth: number;
    };
    halfSeconds: number;
    displayHalfMinutes: number;
    tickRate: number; // ticks por segundo de simulação (fixo e determinístico)
    snapshotEvery: number; // grava um snapshot a cada N ticks (o render interpola)
    knockout: boolean; // empate vai para os pênaltis
    penaltyKicks: number;
    halftimeRecovery: number; // fôlego recuperado no intervalo
    /** Acréscimos de cada tempo, em minutos do relógio exibido (sorteados no `rng` da partida); sem = não tem. */
    stoppage?: { min: number; max: number };
    /**
     * Efeito do tipo do capitão no golpe máximo N3 (fase 1 de docs/planos/golpe-maximo-por-tipo.md): ligado pra todo
     * mundo no FUTSAL_5 desde a 0.9.16 (copa, Duelo e Liga). Sem = o N3 de força pura.
     */
    maxType?: boolean;
    /**
     * Duelo da bicuda (motor 21): ligado no FUTSAL_5 desde o motor 23 (o Miguel aprovou a v3 da cutscene em 03/11/2026;
     * no motor 22 ficou desligado). Sem = a bicuda N3 contra o N3 é o counter do motor 20.
     */
    showdown?: boolean;
}

/**
 * Acréscimos (docs/planos/pressao-final.md): no fim de cada tempo, 1 a 3 minutos a mais do relógio exibido, sorteados
 * na hora em que o tempo normal acaba. O relógio fica parado no 20' (ou 40') e o placar mostra "+N'".
 */
export const STOPPAGE = { min: 1, max: 3 };

/**
 * Versão do motor: sobe a cada mudança que altera partidas já jogadas (mesma seed + mesmas ordens dando outro
 * jogo). Partida salva no meio com outra versão recomeça do 0 a 0, em vez de virar outro jogo ao retomar.
 * 1 = 0.8.4 (balanceamento geral). 2 = 0.8.5 (contas próprias: sin/cos/atan2/exp/log/pow do `dmath.ts`; escanteio).
 * 3 = 0.8.6 (carta que evolui ganha +2 por evolução; Duelo com o mesmo limiar de evolução nos dois lados; espalmada
 *     pra escanteio sai de lado; prancheta no meio da partida: ordem `lineup` na próxima bola parada).
 * 4 = 0.8.8 (fórmula A: Ala conta chute e Pivô conta velocidade; Dragonite segue Pivô; Eevee no duelo evolui
 *     pra forma da carta).
 * 5 = 0.8.8 (barra cheia de antes só evolui depois de ele fazer algo na partida: nada de evoluir no apito inicial).
 * 6 = 0.8.8 (edições em camadas: shiny +1 junto de outra edição, Evento leva MVP, MVP +1 por nível; sem teto além do 99 do atributo).
 * 7 = acréscimos de 1 a 3 minutos por tempo e Pressão final (quem perde nos últimos 3 minutos vai pra cima).
 * 8 = revisão dos golpes: 1 golpe de cada tipo próprio, sem 2 golpes iguais, Gengar com Sludge, Harden/Slam/Amnesia/
 *     Tri Attack/Explosion/paredes consertados e o Fly levando a bola 2 m (docs/planos/golpes-revisao.md).
 * 9 = formações que jogam diferente (IA: triângulos, lados, pivô parede, rodízio, jogo direto, bloco baixo) e
 *     vantagem tática de 1,5% (docs/planos/formacoes.md).
 * 10 = beira da quadra 2 (docs/planos/beira-da-quadra-2.md): troca e prancheta volantes (na hora), golpe máximo na hora
 *     certa e defesa máxima, sem gritos, goleiro-linha balanceado; golpe treinado (MT: +1 uso, x1,3
 *     de força, IA prioriza) e Mega Drain/BubbleBeam/Fissure mais fortes.
 * 11 = golpe máximo em 3 níveis com a nota do toque na batida (docs/planos/golpe-maximo-niveis.md).
 * 12 = Patrocínios novos (docs/planos/patrocinios-novos.md): Charanga (+4 em tudo enquanto perde), Preparador (+6 de
 *     fôlego) e Clube Formador (o seu time evolui com 10); chute N3 mira mais pro meio do gol (`AGENCY.maxAim`) e,
 *     com `maxType`, o efeito do tipo do capitão no N3 (docs/planos/golpe-maximo-por-tipo.md).
 * 13 = assinaturas do golpe máximo (fase 2 de golpe-maximo-por-tipo.md): com `maxType`, o N3 do capitão das 12
 *     espécies de `MAX_SIGNATURE` troca o efeito do tipo por um próprio (`AGENCY.maxSig`).
 * 14 = N3 quase indefensável: mira mais no meio e mais precisa, goleiro e linha com 15% da chance de defender
 *     (`AGENCY.maxLevelShot`, `maxAim`).
 * 15 = defesa máxima vale o lance e só gasta quando defende (sem chute, a barra volta inteira; `AGENCY.maxGkTicks`) e
 *     zona do golpe máximo do pivô 15 ⇒ 18 m (`AGENCY.maxZone`).
 * 16 = gomo do golpe máximo 12 ⇒ 10 pontos (`AGENCY.maxLevelPts`): o N3 chega mais (Miguel, 30/10/2026).
 * 17 = golpe máximo universal (docs/planos/golpe-universal.md): N1 passa o status do tipo, N2 derruba a linha, N3 sempre
 *     no alvo, curva sozinha pro canto longe do goleiro; o goleiro capitão dá a bicuda (o parry dele: qualquer chute no
 *     gol, toque fora = defesa de sempre; N3 passa pela defesa normal do goleiro rival) e a defesa máxima sai.
 * 18 = a queda do N2/N3 (e da bicuda N2) acontece quando a bola chega em cada um, não no chute (`maxKnock`/`landKnocks`;
 *     Miguel, 01/11/2026: "a bicuda tá derrubando a galera antes da bola chegar"). Os números não mudaram.
 * 19 = golpe máximo de linha armado até o próximo chute do capitão da zona, sem o prazo de `maxArmTicks` (só a bicuda
 *     ainda tem prazo); sai no nível da barra na hora do chute e cancela sem gastar no intervalo e no fim (evento
 *     `maxArm`). O Duelo carimba a ordem 2 s à frente e o capitão já não estava com a bola (Miguel, 02/11/2026).
 * 20 = Snorlax, Lickitung e Wigglytuff ganham Fixo de secundária (`POSITION_OVERRIDES`; Miguel, 03/11/2026).
 * 21 = duelo da bicuda (Miguel, 03/11/2026): o goleiro capitão que alcança o N3 do rival com a bicuda N3 segura, a
 *     partida para 9 s (fase `showdown`, a cutscene com as falas) e a bicuda é gol sempre, com a comemoração de 6 s
 *     (`AGENCY.showdown`). A bicuda N1/N2 (contra qualquer chute) e a N3 contra os outros chutes não mudaram.
 * 22 = o duelo da bicuda sai do ar (`MatchConfig.showdown` desligado; Miguel não tinha aprovado): a bicuda N3 contra o N3
 *     volta a ser o counter do motor 20. Só o `?demo=bicuda` ainda abre o duelo.
 * 23 = o duelo da bicuda volta, aprovado (v3: tempo parado no contato, câmera de cinema, falas novas): parada de 15,25 s
 *     e comemoração de 8 s (`AGENCY.showdown`), `MatchConfig.showdown` ligado no FUTSAL_5.
 * 24 a 27: no histórico do git (`git log -S ENGINE_VERSION`).
 * 28 = evolução sem perda (Miguel, 09/11/2026, docs/planos/evolucao-sem-perda.md): a carta que evoluiu herda o máximo de
 *     cada atributo das formas de antes (`evolvedFrom`) e mantém a habilidade que mexe em atributo (Swift Swim).
 * 29 = Linha de 3 arma pelo fixo (bug report 10/11/2026): o ala no nosso campo, quando passa, prefere o fixo
 *     (`FormationStyle.fixoPass`, só reordena os passes).
 * 30 = o Losango também arma pelo fixo (`fixoPass` 0,2, mais fraco que o 0,3 da 3-1; Miguel, 11/11/2026).
 * 31 = semana especial (16 a 22/11/2026): Evento por lista de espécies (`ESPECIAL_SPECIES`, carta `event: 'especial'`)
 *     no lugar do tipo da semana; o Duelo e a Liga aceitam a carta nova.
 * 32 = Eviolite (+30% em tudo pra quem ainda pode evoluir; Miguel, 21/11/2026), no sorteio do jogador e fora dos rivais.
 * 33 = escolher os golpes na escalação (`picked`, `chooseMoves`; Miguel aprovou em 23/11/2026, docs/planos/escolher-golpes.md).
 * 34 = sinergias secretas fase 2 (21 com bônus de +3% a +8% em `LINKS`, combo só nas de membros certos); Miguel pediu a
 *     opinião do Claude em 25/11, docs/planos/sinergias-secretas-fase2.md.
 * 35 = goleiro não fica preso no próprio golpe (playtester, 11/11/2026): Metronome, Mirror Move e Mimic no goleiro não
 *     tiram nem copiam golpe que trava quem usa (`locksUser`: carga, Fly/Dig, Explosion, Hyper Beam, Jump Kick, Rest).
 * 36 = blindagem da revisão geral (04/12/2026): Liga com seed por trecho (`trecho` na função `liga`), receita do Duelo
 *     e da Liga com o uid da carta (Eevee vira a forma da carta) e o golpe escolhido, e Ditto com Eviolite sem os +30%.
 *     Junto (equilíbrio, Miguel 05/12): `COMPRESS` 0,42 ⇒ 0,46 (o time mais forte pesa mais em campo), pênaltis com
 *     peso de quem bate e do goleiro (`PENALTY`, match.ts; o mais forte ganhava a disputa 53%) e a Pressão final
 *     sobe mais o time de trás (`FINAL_PRESSURE`, effective.ts), pra manter as viradas do fim. E a Pedra Eterna
 *     (Everstone, items.ts) sem bandeira, com +20% (Miguel 06/12): entra no sorteio de item da Rota e segura evolução.
 */
export const ENGINE_VERSION = 36;

export const FUTSAL_5: MatchConfig = {
    preset: 'futsal5',
    teamSize: 5,
    benchSize: 2,
    pitch: { length: 40, width: 20, goalWidth: 3, penaltyAreaDepth: 6, penaltyAreaWidth: 12 },
    halfSeconds: 180,
    displayHalfMinutes: 20,
    tickRate: 20,
    snapshotEvery: 2,
    knockout: true,
    penaltyKicks: 5,
    halftimeRecovery: 0.3,
    stoppage: STOPPAGE,
    maxType: true,
    showdown: true,
};

/**
 * Trecho da seed do duelo: 2 minutos do relógio exibido (no futsal 5: 18 s de jogo = 360 ticks). O relógio para
 * fora da fase `play`, então o trecho k vai do minuto 2k ao 2k+2 (o 1º tempo tem os trechos 0–9, o 2º os 10–19 e
 * os pênaltis são o 20). A tela acha o trecho pelo snapshot: `floor(minute / 2)`. Nos acréscimos o relógio fica no
 * 20' (40'), então os do 1º tempo caem no trecho 10 e os do 2º no 20, junto dos pênaltis.
 */
export const SEGMENT_MINUTES = 2;
/**
 * Seed só dos pênaltis (Liga, 05/12/2026): com `segmentSeeds[21]`, a disputa sorteia com ela em vez de continuar a do
 * trecho 20. O servidor da Liga só abre essa seed depois da ordem dos pênaltis; o Duelo (21 seeds) segue igual.
 */
export const SHOOTOUT_SEGMENT = 21;
export const segmentTicks = (cfg: MatchConfig) =>
    Math.round(((SEGMENT_MINUTES * cfg.halfSeconds) / cfg.displayHalfMinutes) * cfg.tickRate);

export function withConfig(overrides: Partial<MatchConfig>): MatchConfig {
    return { ...FUTSAL_5, ...overrides, pitch: { ...FUTSAL_5.pitch, ...overrides.pitch } };
}
