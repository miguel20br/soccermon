---
description: Backlog único do Soccermon (atualizado em 29/12/2026 sobre o de 04/12), com o que já saiu, versão, tamanho e quem decide.
---

# Backlog (29/12/2026)

Atualização do backlog de 04/12 (revisões geral e do Time Ultimate; códigos A-, P-, M-, U-, R-, V- e "UT-A"). O que
saiu até a 0.11.2 foi conferido nas Novidades e no código; o detalhe de cada achado ficou nos relatórios das revisões,
fora do repo. **Marco: a Liga abre em 12/01/2027.** Atualização toda segunda (04/01 e 11/01 antes da Liga).

Tamanho: P (até 1 dia), M (2 a 4 dias), G (semana ou mais). **Direto** = conserto, texto, layout, acessibilidade,
desempenho (sobe sem perguntar). **Miguel** = equilíbrio, ritmo, regra nova, visual de carta. **Motor** = sobe
`ENGINE_VERSION` (e a `liga`).

## Já saiu (0.11.0 de 07/12, 0.11.1 de 08/12, 0.11.2 de 14/12)

- Tudo das antigas 0.10.1 e 0.10.2: eventos e Fichas do dia do UT, presente de Natal de 25/12 a 05/01 (D20),
  animações de dupla (Toca aqui com zoom, Skylab, Cabo Link, Tauros), uniforme virou escudo, a blindagem da Liga
  (M-01 a M-04, M-10, M-12, U-01, U-05, U-09, U-12, U-14, UT-A3) e os consertos de tela da Copa, Rota, partida e UT
  (A-01 a A-04, A-06, A-08 a A-10, A-12, A-16, R-01, R-03, U-08, U-13, U-20, V-04).
- Pedidos de 04/12: Pedra Eterna no prêmio da Rota, replay do gol na hora, partida mais leve no celular (onda 1),
  inglês da 1ª tela, contagem final (só as bordas piscando).
- 0.11.0: XP do treinador, Dias de jogo, recordes, medalha na contagem, prêmio exato no mapa, Pedra Eterna, escada do UT
  (D22), ordem da Liga no próximo trecho, onda 1 do "tudo se move", lint visual no CI.
- 0.11.2: partida maior no celular, intervalo de baixo pra cima, destaque de status e atributo na partida (era o item 1
  das ideias de 09/12), copa em andamento abre direto.

## Em andamento (29/12)

- PR #16: teleporte do CI determinístico. Espera o "pode subir".
- PR #17: frente 5, uma linguagem visual só. Espera a aprovação, commit a commit.
- Esteira: 9 cards de polimento na Entrada (aprovados em 27/12, `~/Vídeos/soccermon-postar/backlog-17-12/`). Os itens
  10–15 e C1–C5 desse arquivo esperam a decisão.

## Abertos sem decisão pendente (direto, conferir na tela antes)

Não achei no código nem nas Novidades; podem ter saído com outro nome:
- UT: seta "tem melhor no Clube" (UT-A22); Faxina nos Pendentes, Preencher, Entregar todas (UT-A4, A12); Pendentes
  compactos e botões de 44 px (UT-A21); química no Escalar e no Comparar (UT-A10); cartão "Duelo com amigo" no Jogar
  (UT-A11); "Time Ultimate em 1 minuto" na Ajuda (UT-A15); scripts de equilíbrio com o rival de hoje (UT-A2); rival
  cortado na folha do Nível (UT-A19); Novidades sem o Draft do UT (U-14); login mostra os dois UTs (U-07).
- Partida: Fly/Dig no tiro de meta (M-11, se reproduzir).
- Elenco do UT: rótulo embaixo do ícone do anel; anel na beirada do 320; painel de Química com texto fixo.
- Fluidez: intervalo com 1 decisão (~75 → ~15 palavras), cartão do apito virando o Resultado, "Resgatar tudo" em baú,
  Natal dentro do ambiente, Formação e Tática na quadra, Resultado com pódio, Campeão (6.779 px), Início do UT como
  arena, 1 bolinha por tela. Conversar: draft com 1 toque, Trocar na quadra.

## Decisões do Miguel (aprovadas em 04/12, ainda abertas)

Onde a recomendação diz "medir antes", "números antes", "galeria antes" ou "print antes", esse passo continua.

| # | O quê | Recomendação |
|---|---|---|
| D1 | Curva da copa: quartas mais difíceis que a final (A-07) | suavizar as quartas; medir antes |
| D2 | MT que repete a assinatura melhorada (A-11) | não oferecer |
| D3 | Preparador e os outros patrocínios de campo (R-02, M-07) | Preparador +2% ou ₽4; números antes |
| D4 | Item de tipo e MT cortados pelo teto de 1,25 (M-05) | multiplicar depois do teto · Motor |
| D5 | King's Rock no desarme comum (M-06) | sim · Motor |
| D6 | Imunidades com efeito passivo pequeno (M-08) | sim, pequeno · Motor (junto das passivas, abaixo) |
| D7 | Debuff e Technician iguais na carta e no motor (M-09) | o número da carta vale · Motor |
| D8 | Táticas com efeito que se vê (M-14) | M; junto do D9 |
| D9 | Jogadas mais trabalhadas: tabela, triangulação, inversão | pesquisa → opções em vídeo no lab · Motor · M–G |
| D10 | Nomes empilhados no celular em pé (A-05) | usar a faixa vazia; print antes |
| D11 | Mesma espécie nos dois times (A-13) | contorno na cor do clube só quando repete |
| D12 | Partida em 320 (V-01) e coluna vazia deitado (V-02) | prints de proposta antes |
| D13 | "Desafie o meu time" (UT-22) | sim (o online que cabe hoje) |
| D14 | Copa do Dia: auditar o top 10 (U-06) | P |
| D15 | Trocar o time depois de ver o fantasma da Liga (M-13) | travar o time ao ver o fantasma (antes de 12/01) |
| D16 | Robôs inflando gols do Desafio de Natal (U-11) | teto de gols por partida no servidor |
| D17 | Depois do Duelo do convite, levar pra 1ª copa | sim (conferir o que `duel/link.ts` já faz) |
| D18 | Rivais com divisões e troca entre amigos | Temporada 2 (01/06/2027) |
| D19 | Calendário do UT jan–mai (UT-A8) | sim; o 1º evento em janeiro |
| D21 | Líder repetido paga 2x só até a insígnia (UT-A16) | sim |
| D23 | Faxina 8 ⇒ 1 (UT-A5) | 8 ⇒ 1 |
| D24 | Elite dos Quatro solo no fim de semana (UT-A14) | depois do D19 |
| D25 | Treino com caminho ou Destaque no fim (UT-A9) | galeria antes |
| D27 | 1º craque com 1 ouro; um cartão de "Em breve"; prêmio do Draft (U-21, U-24, UT-A18) | sim, sim, neutralizar |
| D28 | Home depois da 1ª copa: uma novidade por volta (A-17) | sim |
| D29 | Carta Evento de Natal: fita mais fina (V-03) | some com o Natal em 05/01; rever no próximo evento |
| D30 | Copa do Clássico e Rota em vagas separadas (R-04) | sim, M (mexe no save) |

Feitas: D20, D22, D26 (era não mexer).

## Pesquisas de 05–06/12 (relatórios em `~/Vídeos/soccermon-postar/`, aprovadas em 06/12): o que falta

- **Engajamento:** divisões do UT, Copa da Semana do UT e metas da semana; em fevereiro, maestria por Pokémon, Nível do
  Clube, placar semanal entre amigos e Ascensão na Rota.
- **Estratégia** (números são chute; simular antes): Academia Juvenil → Ginásio com regra à vista → Berries no pedido
  de tempo → Sino Calmante → Confronto na prancheta → Cansaço entre jogos → Marcação individual.
- **Otimização:** onda 2 da partida (meta < 30% das partidas com fps mínimo < 30), onda 3 do carregamento, orçamento no
  CI. QA: robô aleatório no CI, testes por propriedade, comparação de prints com a main.
- **Tudo se move:** as próximas ondas; `scripts/teleporte-conhecidos.json` só diminui.

## Ideias do playtester (08/12 e 09/12)

- **Maestria como os stickers do Balatro** (selo da maior dificuldade vencida com o Pokémon) · M · Miguel (visual), fev+
- **Semana "pontos por lance"** na Copa da Semana do UT · P–M · Miguel (regra)
- **Farm de Evolução no UT:** medir com `ut_evo` antes de mexer; sem energia · P · medir
- **Passivas que fazem diferença:** 23 passivas dos 151 não fazem nada em campo (Solar Power, Rivalry, Friend Guard,
  Unaware, Competitive, Frisk, Infiltrator, Damp, Wonder Skin, Pickup, Cloud Nine, Water Absorb, Liquid Ooze, Magnet
  Pull, Overcoat, Neutralizing Gas, Scrappy, Illuminate, Mold Breaker, Volt Absorb, Trace, Download, Snow Cloak) · M ·
  Miguel (tabela antes/depois) · Motor
- **"1 habilidade ativa no lugar dos 4 golpes":** não nesse formato; vai pelos itens ativos (G1)

## Ideias do playtester (17/12, todas no backlog desde 29/12)

O Miguel mandou passar tudo pro backlog ("quero o soccermon trabalhando"). O que é direto começa já; o que é dele
(equilíbrio, regra, visual) vai com opções e recomendação. O que o Mateus mandou, cruzado com o que já existe:

| Ideia | O que já existe | Tam. | Nota |
|---|---|---|---|
| Texto da passiva na ficha (prints dele: "Run Away … No competitive use") | a ficha mostra o texto dos jogos, não o efeito no futsal; Run Away dá +6% velocidade e +5% drible e a ficha diz que não tem uso | P | direto; vale pra todas as passivas |
| Multiplayer cooperativo | só o Duelo (contra) | G | Temporada 2 |
| Natures na partida | nada | M–G | Motor e save (campo novo na carta); Miguel |
| Status entre partidas, cura natural, Antidote/Paralyze Heal | destaque de status na 0.11.2; nada entre partidas | M | junto dos itens ativos (G1) |
| Copa do Dia com modificadores (Modo Personalizado do Slay the Spire) | Copa do Dia sem regra; "Ginásio com regra" e "regra da semana" planejados | M | **aprovado 29/12, fim de janeiro:** um modificador do dia igual pra todos, com os HMs; plano em `copa-do-dia-modificadores.md` (falta ele escolher a lista) |
| HMs como modificadores (Fly, Strength, Surf, Flash, Cut) | MTs existem, HMs não | M | **aprovado 29/12** dentro da Copa do Dia com modificadores |
| Vender Pokémon na loja | só vender a pedra, o capitão pelo Giovanni e a venda rápida do UT | P | **aprovado 29/12, 04/01:** reserva (não o capitão) sai pela metade do preço, pra cima: bronze ₽2, prata ₽3, ouro ₽4 |
| Sem limite de patrocinadores | `MAX_SPONSORS = 3` | P | **aprovado 29/12, 04/01:** sem teto; a partir da 4ª vaga cada patrocínio custa +₽5 (₽15, ₽20…) |
| Batalha de ginásio de patrocinador | Patrocinador misterioso troca 2 reservas por 1 carta | M | perguntar pro Mateus o que é; candidata ao G2 |
| Lista dos eventos da Rota | 10 eventos "?" + 5 casas fixas | – | lista em `~/Vídeos/soccermon-postar/repositor/2026-12-17/EVENTOS-DA-ROTA.md` |

Crítico existe só em golpe: Razor Leaf, Razor Wind, Slash, Karate Chop, Crabhammer e Sky Attack (chance pela
velocidade), Focus Energy e o item Scope Lens. Nenhuma passiva dá crítico (Sniper, Battle Armor e Shell Armor dão bônus
fixo de atributo).

## Grandes (2027)

| # | O quê | Tam. | Nota |
|---|---|---|---|
| G1 | **Itens ativos na partida** (+ status entre partidas e itens de cura, ideia de 17/12) | M–G | Motor; números com ele |
| G2 | **Copa com eventos** (+ ginásio de patrocinador?) | M–G | plano antes |
| G3 | **Personalização onde os outros olham**: escudo, avatar e título no ranking; cartão do treinador no VERSUS | M | janeiro; migração com ok |
| G4 | Modo História, capítulo 1 | G | plano em fevereiro |
| G5 | Gen 2 (Copa Johto) | G | Temporada 2 |
| G6 | Modo jogável (`feat-modo-jogavel`) | G | mais dribles e chutes, partida curta |
| G7 | Multiplayer cooperativo (17/12) | G | Temporada 2 |

## Redes (03/12/2026)

- **Segundo Buffer** (o grátis só tem 3 canais): TikTok EN, YouTube BR e EN. Fica pra quando os números justificarem.
