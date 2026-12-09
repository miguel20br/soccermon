---
description: Backlog único do Soccermon refeito em 04/12/2026 das duas revisões (geral e Time Ultimate), com versão, tamanho e quem decide.
---

# Backlog (04/12/2026)

Refeito das duas revisões de 04/12 (geral: 57 achados, códigos A-, P-, M-, U-, R-, V-; Time Ultimate: códigos A1–A25,
aqui "UT-A"). O detalhe de cada achado (passo a passo, `arquivo:linha`, prints, scripts) ficou nos relatórios das
revisões, fora do repo. O backlog de 23/11 já saiu quase todo (itens 1–6, 8, 10, 11, 14, 15; o 9 foi descartado);
o que sobrou dele está em "Grandes".

Tamanho: P (até 1 dia), M (2 a 4 dias), G (semana ou mais). **Direto** = conserto, texto, layout, acessibilidade,
desempenho (sobe sem perguntar). **Miguel** = equilíbrio, ritmo, regra nova, visual de carta. **Motor** = sobe
`ENGINE_VERSION` (e a `liga`).

## Já saiu ou está pronto (04/12)

- 0.10.0.1 (no ar): UT sem Pular; prêmio do Desafio de Natal que sumia (U-02, U-03).
- 0.10.1 (v0101, sai seg 07/12): 8x que fica em ~8x (P-01); Monta pra mim escala o melhor time (A-15); Evolução
  mostra a próxima forma, objetivo por posição e custo em Fichas; Loja pela nota.

## 0.10.1 (seg 07/12): extras do UT (aprovados em 04/12)

1. Eventos do UT (`ut_match_end`, `ut_pack`, `ut_buy`, `ut_evo`) e linha no `npm run stats` (UT-A1) · P
2. Aviso do presente de Natal do UT a partir de 20/12 (UT-A7) · P
3. Fichas de partida do dia visíveis, "320/400 hoje" (UT-A13) · P
4. Bugs pequenos do UT: rival cortado na folha do Nível (UT-A19), "+2" ⇒ "+1" (UT-A20), carta do passe trancada
   (UT-A6), "OBJETIVOS" cortado deitado (UT-A23), um texto por botão (U-23), Novidades sem o Draft do UT (U-14) · P

## 0.10.2 (seg 14/12)

**Animações de dupla** (aprovadas): Toca aqui, Skylab, Cabo Link, Estouro dos Tauros. Toca aqui ganha um zoom na
batida de mão (pedido de 04/12).

**Uniforme sai, fica o escudo** (opção A da revisão, aprovada em 04/12): some "Cor secundária" e "Padrão do
uniforme"; a cor 2 vira "Cor do símbolo" do escudo; anel, placar e VERSUS lisos na cor do clube; os 2 padrões que eram
prêmio de medalha (`faixa`, `meio`) ganham outro prêmio; save sem migração (campos ignorados).

**Blindagem antes da Liga (12/01)** · direto, Motor:
- Liga com seed por trecho (M-01/U-04) e `LIGA_OPENS_AT` conferido no servidor (U-05)
- `validarTimeDuelo` completo (M-02); `picked` na receita (M-03); Eeveelution pela carta (M-04); Ditto com
  Eviolite (M-10); Fly/Dig no tiro de meta (M-11, se reproduzir); teste de determinismo com itens (M-12)
- Nuvem: aba velha não sobrescreve (U-01); relógio adiantado (U-09); `storage.persist()` (U-12); `migrateSave`
  confere a copa (U-14); merge conta Desafios, vendas e Evolução (UT-A3); login mostra os dois UTs (U-07)
- No lançamento, com o ok: publicar a `liga` e aplicar a migração que vier.

**Consertos de tela** · direto:
- Copa: revanche como botão principal ao cair por 1–2 gols (A-12); recompensa em grade 2x2 com a fita "Do rival"
  fora da arte (A-01, A-08); "Pronto!" da MT com painel (A-10); troca do contratado com cor pela comparação (A-09);
  Copa do Dia de visitante diz por que não entra no ranking (A-16)
- Rota e Mercado: Mercado empilhado no celular (R-01); "₽ em dobro" somado (R-03)
- Partida: intervalo com o nome de quem evoluiu (A-02); dica do golpe máximo fora do intervalo (A-03); "Mas errou!"
  em 12 px com o nome (A-06); tática com o gênero da frase (A-04)
- UT: escalação inicial com o craque em quadra (U-20); capitão no banco (U-08); seta "tem melhor no Clube" (UT-A22);
  Faxina nos Pendentes, Preencher, Entregar todas (UT-A4, A12); Pendentes compactos e botões de 44 px (UT-A21);
  química no Escalar e no Comparar (UT-A10); cartão "Duelo com amigo" no Jogar (UT-A11); "Time Ultimate em 1 minuto"
  na Ajuda (UT-A15); scripts de equilíbrio com o rival de hoje (UT-A2)
- Visual: neve atrás das cartas e botões (V-04)
- Erros: `clip-recorder` com `sys.isActive()` (U-13); `translate="no"` contra o Google Tradutor (U-13)

## Decisões do Miguel (com a recomendação)

**04/12: o Miguel aprovou todas as recomendações.** Onde a recomendação diz "medir antes", "números antes", "galeria
antes" ou "print antes", esse passo continua: mostrar e esperar o ok dos números ou do visual antes de entrar. A janela
do presente (D20) entra já na 0.10.1.

**Copa, partida e motor**

| # | O quê | Recomendação |
|---|---|---|
| D1 | Curva da copa: oitavas 57 → quartas 80 de média; final (75% de vitória) mais fácil que a semi (68%) (A-07) | suavizar as quartas e deixar a final pelo menos igual à semi; medir antes |
| D2 | MT que repete a assinatura melhorada, tipo Fissure pro Rhydon de Horn Drill (A-11) | não oferecer |
| D3 | Preparador (+0,35% por ₽10) e os outros patrocínios de campo (R-02, M-07) | Preparador +2% ou ₽4; números antes |
| D4 | Item de tipo e MT cortados pelo teto de 1,25: a carta promete +20%/+30%, o campo dá ~+6% (M-05) | multiplicar depois do teto (carta = campo) · Motor |
| D5 | King's Rock no desarme comum (dispara 1 vez a cada 24 jogos) (M-06) | sim · Motor |
| D6 | Imunidades (Lightning Rod, Own Tempo…) com efeito passivo pequeno: hoje 0 bloqueio em 120 partidas (M-08) | sim, pequeno · Motor |
| D7 | Debuff e Technician iguais na carta e no motor (M-09) | o número da carta vale · Motor |
| D8 | Táticas com efeito que se vê (hoje todas ~50%) (M-14) | M; junto do D9 |
| D9 | **Jogadas mais trabalhadas, jogo mais bonito** (pedido de 04/12): tabela, triangulação, passe de primeira, inversão, ataque que gira antes de chutar | pesquisa de referências → opções em vídeo no lab → números com ele · Motor · M–G |
| D10 | Nomes empilhados no celular em pé; usar a faixa vazia acima e abaixo da quadra (A-05) | sim, mostrar print antes |
| D11 | Mesma espécie nos dois times: algo além da setinha (A-13) | contorno na cor do clube só quando a espécie repete |
| D12 | Partida em 320 (V-01) e coluna vazia da direita deitado (V-02) | prints de proposta antes |

**Online, ranking e Duelo**

| # | O quê | Recomendação |
|---|---|---|
| D13 | "Desafie o meu time": o time do UT na vitrine, amigo joga contra no aparelho, sem migração (UT-22) | sim, 0.10.3 (é o online que cabe hoje) |
| D14 | Copa do Dia refeita no servidor ou auditar o top 10 (U-06) | auditar o top 10 (P) |
| D15 | Trocar o time depois de ver o fantasma da Liga (M-13) | travar o time ao ver o fantasma |
| D16 | Robôs inflando gols do Desafio de Natal (U-11) | teto de gols por partida no servidor |
| D17 | Depois do Duelo do convite, levar pra 1ª copa (só 12% começam uma) | sim |
| D18 | Rivais com divisões e troca entre amigos (UT-27, UT-28; branch `feat-troca-ranking`) | Temporada 2 (01/06/2027) |

**Time Ultimate**

| # | O quê | Recomendação |
|---|---|---|
| D19 | Calendário jan–mai: objetivos da semana sorteados de uma lista, 1 Desafio de Montagem por semana, 1 evento por mês no molde do Natal (UT-A8) | sim; é o que faz voltar (hoje de 06/01 a 01/06 não tem nada novo) |
| D20 | Janela do presente de Natal de 25/12 a 05/01 (hoje só no dia 25) (UT-A7) | sim |
| D21 | Líder repetido paga 2x só até a insígnia (Koga: 119 Fichas/jogo x Mestre 46) (UT-A16) | sim |
| D22 | Escada de níveis: Fácil −10, Mestre +10, Mestre 130/50/10 (UT-A17) | medir o "depois" antes |
| D23 | Faxina: manter 5 ⇒ 1 Mini ou 8 ⇒ 1 (juros de 47% no Mini) (UT-A5) | 8 ⇒ 1 |
| D24 | Elite dos Quatro solo no fim de semana (UT-A14) | sim, depois do D19 |
| D25 | Treino com caminho (Finalização/Passe/Defesa) ou Destaque no fim (UT-A9) | galeria antes |
| D26 | Time pronto na 1ª semana: mexer na chance de Ouro ou no preço do Pick (UT-A24, A25) | não mexer agora; ver os eventos do UT primeiro |
| D27 | "Seu primeiro craque" com pelo menos 1 ouro (U-21); um cartão só de "Em breve" no Jogar (U-24, UT-A29); prêmio do Draft quando ligar (UT-A18) | sim, sim, neutralizar |

**Menus e cartas**

| # | O quê | Recomendação |
|---|---|---|
| D28 | Home depois da 1ª copa: uma novidade por volta (hoje 7 chamadas juntas) (A-17) | sim |
| D29 | Carta Evento de Natal: fita mais fina ou atrás do sprite, na `?cards=1` antes (V-03) | galeria antes |
| D30 | Copa do Clássico e Rota em vagas separadas (R-04, mexe no save) | sim, M |

## Pedidos novos (04/12)

- **Pedra Eterna no prêmio de item da Rota** (ok do Miguel em 07/12, pra uma 0.11.x): hoje os itens de tipo enchem as 3
  opções e a pedra quase nunca sai (0% em 2.000 sorteios; ~11% com o Laboratório de Cinnabar); mexer no sorteio em
  `rewards.ts` e no item marcado do mapa (`rota-map.ts`) · P · direto
- **Replay do gol na hora** (aprovado em 04/12): depois de um gol aparece um circulozinho com 3 s pra tocar; tocou, a
  partida pausa e mostra o gol de novo (reaproveita o replay dos "Melhores momentos", que já existe no resultado da
  Copa); não tocou, some. Copa, Rota e UT; no Duelo ao vivo não (as duas telas teriam que pausar juntas) · M · direto
- **Desempenho no celular:** fps mínimo abaixo de 30 em 56% das partidas no ar; medir com a neve ligada e desligada
  antes de mexer · M · direto
- **Inglês:** en-US começa copa 41% contra 60% do pt-BR; revisar a 1ª tela e o draft em inglês · M · direto
- **Contagem final 5, 4, 3, 2, 1** (pedido de 06/12, estilo Clash Royale; em 07/12 o Miguel tirou o número: ficam só as bordas piscando em vermelho): ligada pra todos na 0.11.0 (branch
  `contagem-final`), só tela e som. Decisão de 06/12: só a variante B (desce pra 1x um segundo antes do 5 e volta no
  apito; tocou numa velocidade, vale a dele), número numa placa escura embaixo do relógio. Demo `?demo=contagem5`
  (`&gol=1`, `&speed=8`). Falta o Miguel ver os GIFs em `~/Vídeos/soccermon-postar/contagem-final/` · P · Miguel

## 0.11.0 (seg 07/12, 18h): 0.10.1 + 0.10.2 juntas (decisão de 06/12)

Tudo das seções 0.10.1 e 0.10.2 acima, mais o que entrou depois (05–06/12): presente do Ditto com 18 gracinhas;
1º acesso do UT com o pacote na quadra (E-05); prêmio que voa pro destino (E-08); evolução e Destaque entre o apito e o
Resultado (E-02); fim de jogo sem trava (`orderFits`); replay do gol em modo TV; Elenco do UT com faixa, Ver todas e
anel de ícones; equilíbrio (COMPRESS 0,46, pênaltis com peso, Pressão final mais alta, UT Fácil −12 / Normal −4);
onda 1 do "tudo se move" e Reduzir movimento como fade; detector de cortes e lint visual no CI (ADRs 0010 e 0011).
Na noite de 06/12, o máximo do que segue que fechar testado (o resto vai pras 0.11.x semanais):
- Liga: ordem ao vivo vale no próximo trecho (fecha o ataque ganancioso) · Motor
- Otimização onda 1 (draft sem engasgo, enfeites e animações baratas, pausar fora da tela, 1ª tela antes)
- Contagem no fim da partida + recordes pessoais + medalha que vira momento + UT contando no Perfil (engajamento)
- Prêmio exato no mapa da Rota (estratégia 1)
- Atrás de bandeira, ligados só com o ok do Miguel nos números: Pedra Eterna, Ginásio com regra, Berries, XP do
  treinador e Dias de jogo
- Tática cinza nos acréscimos em 8x (a folga da ordem)

## Pesquisas de 05–06/12 (relatórios em ~/Vídeos/soccermon-postar/, aprovados por inteiro em 06/12)

**Engajamento** (`engajamento/RELATORIO.md`) · ondas: 0.11 contagem/recordes/medalha/UT no Perfil · 0.11.1 XP do
treinador por XP em todo modo (20 jogar, 15 vitória, 3 gol; nível n custa 100 + 40·(n−1); substitui o nível de
missões) e Dias de jogo (ciclo de 7, 1ª partida do dia 2x XP, 7º dia Pacote Grande, Descanso) · 0.11.2 divisões do UT
(10, +30/+10/−10, nunca cai; substitui Normal/Difícil/Mestre, Fácil vira Amistoso), Copa da Semana do UT (chave de 4,
regra da semana, taça na Sala) e metas da semana sorteadas · fev+: maestria por Pokémon (só na Pokédex primeiro), Nível
do Clube (coleção), placar semanal entre amigos, Ascensão na Rota.

**Estratégia** (`estrategia/RELATORIO.md`, GIFs aprovados em 06/12) · ordem: prêmio exato no mapa → Pedra Eterna
(segura a evolução e guarda carga, +1/partida até +3 ao tirar; ocupa a vaga de item) → Academia Juvenil (patrocínio:
+4 pra quem ainda evolui, choca com o Clube Formador) → Ginásio com regra à vista 2 casas antes (Misty chuva: Água +20%,
Fogo −20%; Koga veneno em dobro…) → Berries de uso único no pedido de tempo (Sitrus fôlego, Liechi chute +15%, Salac
velocidade +15%; 2 vagas na Mochila) → Sino Calmante → Confronto na prancheta (ver os 5 do rival, escolher 5 de 7) →
Cansaço entre jogos → Marcação individual. "Evolução na mão" fica de fora (a Pedra dá o controle). Números são chute:
simular e jogar na prévia antes.

**Otimização e QA** (`otimizacao-qa/RELATORIO.md`) · ondas: 1 (0.11) sem mudar visual · 2 partida: Phaser 87% do custo
(menos troca de textura, BitmapText, Graphics cacheado, modo 30 fps no celular fraco: mostrar antes), meta < 30% das
partidas com fps mínimo < 30 · 3 carregamento: CSS por tela, game-store mais leve, 1ª pintura ~2 s · 4 orçamento de
desempenho no CI. QA: robô aleatório no CI, testes por propriedade (fast-check) no motor/economia/save, comparação de
prints com a main, roteiro de QA por agente + 15 min do Miguel no celular antes do "pode subir", stats 24 h/72 h depois.

**Fluidez** (`revisao-fluidez/RELATORIO.md`) · feitos: E-02, E-05, E-08, replay TV · fila: intervalo com 1 decisão
(~75 → ~15 palavras), cartão do apito virando o Resultado, "Resgatar tudo" em baú, Pendentes do UT compactos, Natal
dentro do ambiente, Formação e Tática na quadra, Resultado com pódio, Campeão (6.779 px), Início do UT como arena,
Pick do 1º craque logo depois dos pacotes, 1 bolinha por tela. Conversar: draft com 1 toque, Trocar na quadra.

**Tudo se move** (`docs/planos/nada-teleporta.md`, detector `npm run teleporte`) · onda 1 feita (15 itens) · o resto
do mapa em ondas, a lista `scripts/teleporte-conhecidos.json` só diminui; lint visual (letra < 12 px, sobreposição,
toque < 44 px, texto cortado, palavras fixas > 12) também.

**Dificuldade** (`dificuldade/RELATORIO.md`, `DEPOIS.md`) · feito na 0.11 · depois: medir no ar com os eventos do UT
e rever o UT quando as divisões entrarem.

**Elenco do UT** · pendentes: rótulo curto embaixo do ícone do anel enquanto segura (celular); anel na beirada do 320
cobrindo vagas vizinhas; painel de Química com texto fixo.

## Ideias do playtester (08/12, apoiadas pelo Miguel)

- **Maestria como os stickers do Balatro:** selo na carta com a maior dificuldade em que você foi campeão com aquele
  Pokémon; junta com a maestria por Pokémon e a Ascensão na Rota (engajamento, fev+) · M · Miguel (visual)
- **Semana "pontos por lance" na Copa da Semana do UT** (vem da ideia de modo fantasy): vence quem soma mais pontos
  (gol, passe, desarme, drible), contados na contagem do fim da partida · P–M · Miguel (regra)
- **Farm de Evolução no UT** ("o que me impede de jogar sem parar e evoluir todo mundo?"): medir com os eventos
  `ut_evo` e as Fichas do dia antes de mexer; sem sistema de energia · P · medir
- ~~Bug da carta de Natal mostrando a tela do Gelo no walkout~~: no ar em 09/12 (PR #5, `walkoutTheme`)

## Ideias do playtester (09/12, ordem aprovada pelo Miguel)

1. **Momento de status e atributo** ("status e passiva deveriam ser mais impactantes"): hoje é um iconezinho e uma
   setinha. Conceito em `?lab=status` (carimbo x aura, branch `status-impacto`) · P · Miguel (visual)
2. **Passivas que fazem diferença:** 44 dos 151 podem sortear uma passiva sem efeito (Damp 9, Rivalry 6, Water
   Absorb 5, Solar Power e Cloud Nine 3…), e as de +8% fixo não aparecem em campo. Dar efeito às ~23 mortas e mostrar
   as fixas quando importam · M · Miguel (equilíbrio, tabela antes/depois)
3. **"1 habilidade ativa no lugar dos 4 golpes":** não nesse formato (5 botões com recarga sujam a tela e apagam
   learnset/MT/Mercado); a vontade de decidir na partida vai pelos **itens ativos** já planejados · –

## Grandes (2027)

| # | O quê | Tam. | Nota |
|---|---|---|---|
| G1 | **Itens ativos na partida** (C, apoiado em 04/12) | M–G | Motor; números com ele |
| G2 | **Copa com eventos** (D, apoiado em 04/12) | M–G | plano antes |
| G3 | **Personalização onde os outros olham**: escudo, avatar e título na linha do ranking; cartão do treinador no VERSUS; vitrine nunca vazia (opção C do uniforme) | M | junto do título no ranking, janeiro; migração com ok |
| G4 | Modo História, capítulo 1 | G | plano em fevereiro |
| G5 | Gen 2 (Copa Johto) | G | Temporada 2 |
| G6 | Modo jogável (`feat-modo-jogavel`) | G | mais dribles e chutes, partida curta |

## Redes (03/12/2026)

- **Segundo Buffer** (o grátis só tem 3 canais): TikTok EN, YouTube BR e EN. Fica pra quando os números justificarem.
