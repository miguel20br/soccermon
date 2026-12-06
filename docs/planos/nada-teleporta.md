---
description: Tudo se move (ADR 0004 e 0011) — a regra, a cobrança no CI (npm run teleporte) e o mapa do que ainda corta seco, por fluxo.
---

# Tudo se move (ADR 0004 e 0011)

Pedido do Miguel em 20/10/2026 (menus) e ampliado em 05/12/2026 pro jogo todo: "nada simplesmente corta ou se
teleporta. Tudo se transiciona, se movimenta, tudo é fluido, nada simplesmente some ou aparece." Junto com a ADR
0010: o movimento leva o olho pra próxima ação.

## Regra (vale já pra tela nova)

- **Entrar e sair:** nada monta nem desmonta seco. Entra e sai com movimento (200–300 ms, `--ease-out`; momento
  grande pode durar mais), vindo de quem causou e indo pra onde fica.
- **Trocar:** tela por tela é o corte de TV (`src/ui/tv.ts`) ou View Transition; estado por estado é morph ou
  crossfade. Texto que troca no mesmo lugar usa o `k-swap` (abaixo).
- **Números contam:** placar, Fichas, ₽, nota, contador e barra usam o `CountUp` (`src/ui/components/CountUp.tsx`).
- **Reduzir movimento:** troca o movimento por fade curto, nunca por corte. Feito na infra (05/12): toda animação de
  CSS fica com 120 ms e só a opacidade (`src/ui/reduce-motion-fade.ts`), a saída com `data-exit` e a troca de tela
  (View Transition) continuam, só com o fade.
- **Tokens:** `--ease-out`, `--ease-pop`, `--dur-ui` (200 ms). Interface até 300 ms; momentos de jogo podem passar.

### As peças prontas (use antes de inventar)

| Peça | Onde | Pra quê |
|---|---|---|
| Troca de tela | `src/store/screen-transition.ts`, `src/ui/view-transition.ts`, `src/ui/tv.ts` | toda mudança de `screen` passa pelo corte de TV ou por View Transition |
| Saída | `src/ui/exit-motion.ts` + `data-exit` (ou `"collapse"`, `"shrink"`) | o React tira o elemento e uma cópia sem clique sai com fade (ou fecha a altura) no lugar dele; `"shrink"`: a cópia sai do fluxo e encolhe, e os vizinhos deslizam pro lugar novo; `.modal-backdrop` (todo Sheet) e todo `MomentStage` já saem assim |
| Voar até o destino | `flyInto` em `src/ui/exit-motion.ts` | cópias do prêmio voam até a aba/contador e ele pula (ADR 0010 regra 3); o pacote guardado do UT voa pro Clube |
| Cena no relógio | `data-motion="relogio"` | o que anda por estilo escrito a cada quadro (walkout); o teleporte conta como movimento |
| Entrada de linha | `row-in` em `src/ui/motion.css` | linha, pacote e prancheta que chegam entram com fade e 6 px |
| Troca de texto | `.k-swap` em `src/ui/motion.css` (05/12) | dê `key` nova ao elemento que troca de texto e a classe `k-swap`: o novo entra com fade e 4 px |
| Número | `CountUp` | rola do valor da tela até o novo (~400 ms, overshoot leve) |
| Abas e seletores | `src/ui/tab-slide.ts` | o marcador desliza, o conteúdo da aba entra com fade |
| Carta que voa | `flyCard` em `src/ui/view-transition.ts` | `data-fly` → `data-uid` |

## Cobrança: `npm run teleporte`

`scripts/teleporte.mjs` percorre os **fluxos** de verdade num navegador sem janela, com o vigia ligado desde o
carregamento (MutationObserver + `getAnimations()` no nó e nos pais + View Transition/corte de TV):

| Fluxo | O que anda |
|---|---|
| `copa` | 1ª visita (save vazio, balões do tutorial) → JOGAR → draft → escalação → 4 jogos (VERSUS, intervalo, pedido de tempo, golpe máximo, pular) → Resultado → recompensa → ... até o título ou a eliminação |
| `partida` | `?demo=maximo`, `evolucao`, `fim&res=derrota`, `acrescimos`, `penaltis`, `campeao` |
| `mercado` | `?demo=mercado` (comprar, prateleiras, Patrocínio, pacote) e `?demo=mt` |
| `rota` | `?demo=mapa`, `treino`, `evento`, `centro`, `pedra`, `grupo`, `rota-fim` |
| `dia` | `?demo=dia` e `?demo=liga` |
| `duelo` | a sala (`?duelo=1`) |
| `ut` | menu de modos → Time Ultimate (1º pacote, walkout, Pick, Loja, abas), `?demo=ut-meta` (partida e pós-jogo), `?demo=ut-meta&clube=1` (Clube/Elenco com a faixa, segurando carta) |
| `menus` | Home (5 abas, Novidades), Perfil, Sala, Álbum, Amigos, kit (`?lab=kit`) |

O que ele acusa (chave `fluxo · tela · tipo · seletor`):

- **apareceu / sumiu**: montou ou desmontou visível, na tela, sem animação nele ou num pai (nem fade antes de sair).
- **trocou**: o texto mudou no mesmo lugar sem passagem (relógio e máquina de escrever não contam).
- **pulou**: número mudou de uma vez (sem valores no meio, fora do `CountUp`).
- **pulou de lugar**: o elemento mudou de posição de um quadro pro outro e ficou (movimento contínuo por JS não conta).
- **Auditoria visual** (05/12, a cada passo e com a folha aberta): texto cortado (reticências ou caixa que corta),
  sobreposição (texto/botão encostando em outro da mesma camada), folha ou menu cobrindo mais da metade da quadra, letra abaixo de 12 px, alvo de toque abaixo de
  44 px (celular), rolagem pro lado, mais de 12 palavras fixas na tela (ADR 0010), item marcado apagado ou coberto.

Rodar: `npm run teleporte -- <base> [LxA] [--fluxos copa,ut] [--out pasta] [--paralelo N] [--atualizar]` (no PC pela
fila: `scripts/pesado.sh`, com `CHROMIUM=` apontando o chrome-headless-shell). Saída: a lista no console, os prints
de cada passo com achado e `teleporte-<LxA>.json` na pasta `--out`.

**CI** (job `teleporte` em `.github/workflows/ci.yml`): contra o build do modo fumaça, em 390x844, 320x568, 844x390 e
1440x900, cada tamanho em 3 jobs (copa, Time Ultimate, o resto), os 12 em paralelo (prints no artefato
`teleporte-<tamanho>-<grupo>`). Tempo (05/12): Time Ultimate ~2 min (as duas metades, `ut` e `utmeta`, em paralelo),
o resto ~3,5 min, a copa 3,5–4,5 min (o 1º jogo pula aos 75 s); achado novo roda o fluxo de novo pra confirmar e soma
o tempo dele. Antes era um job por tamanho, ~12 min. Classe só de movimento (`k-swap`, `count-up`) não entra no nome
do achado. Falha quando aparece algo **novo**: o que já existia
em 05/12 está em `scripts/teleporte-conhecidos.json`, que **só pode diminuir** (outro passo do job compara com a main).
Achado novo roda o fluxo de novo e só conta se repetir (a página tem tempo de verdade). Consertou? Rode com
`--atualizar` (ou tire a linha da lista) no mesmo PR.

## Mapa (05/12/2026): o que ainda corta seco

Tamanho: **P** (uma classe, `data-exit`, `k-swap` ou `CountUp`), **M** (uma animação nova num componente), **G**
(momento ou coreografia entre telas). Cada conserto vem com GIF antes, em ondas.

### Os 15 de maior impacto (todo jogador vê, toda partida): onda 1 consertada (05/12, branch `tudo-se-move`)

Todos os 15 saíram da lista de conhecidos; GIFs em `~/Vídeos/soccermon-postar/qa-0102/tudo-se-move/`. O que ficou
diferente da proposta: no 3 o placar não faz morph até o do Resultado (a troca é pelo corte de TV; a cartela sai com
fade por baixo dele); no 14 o número da aba Clube conta os Pendentes, então a aba pula e o número só muda quando há
repetidas; no 15 a cena já animava no relógio dela (o teleporte não via): a carta agora acende e sobe girando, e o
`data-motion="relogio"` ensina o teleporte.

| # | Onde | O que corta | Proposta de movimento | Tam. |
|---|---|---|---|---|
| 1 | Partida: VERSUS → quadra | `.vs-overlay` some seco (todas as partidas, todos os modos) | as duas metades do VERSUS abrem pros lados como cortina (300 ms) e revelam a quadra; o botão Começar! afunda primeiro | M |
| 2 | Partida: narração | toda `.feed-line` (normal, menor, grande, gol, apito) entra seca | a linha nova desce do topo do feed com fade (`row-in`, 200 ms); a de gol entra com pop e a cor do time | P |
| 3 | Apito → Resultado | o momento final (`.k-moment.k-final` vitória/derrota) some seco e a barra da copa (`.k-cupbar`) e o sprite apagado do Resultado aparecem secos | o placar do momento final encolhe até o placar do Resultado (morph, 350 ms); a barra da copa desce do topo (250 ms) | G |
| 4 | Partida: pular pro fim | `.bc-skip` some seco no apito | some com fade e encolhe (`data-exit`, 200 ms) | P |
| 5 | Partida: golpe máximo | o anel do toque (`.sl-ring`, `.sl-ring-target`) aparece seco | o anel nasce do botão do golpe (escala 0,6 → 1, 200 ms) e o alvo pulsa uma vez | P |
| 6 | Partida: pedido de tempo | o texto do botão troca seco ("1 por tempo" → "quando a bola parar") e depois o botão some | `k-swap` no texto; a saída com `data-exit` | P |
| 7 | Evolução no meio da partida | "O quê?" → "Parabéns!", o nome e o "toque pra pular" trocam secos; o overlay da evolução some seco | falas com `k-swap` (crossfade 200 ms); o overlay sai com fade de 300 ms enquanto a quadra volta | M |
| 8 | Escalação → JOGAR | o botão `.fut-pick` some seco ao começar | afunda e some (`data-exit`) junto do corte de TV | P |
| 9 | Draft: rasgar o pacote | `.cpack-btn` some seco ao rasgar; o `.fut-peek` aparece seco | as metades do pacote saem pros lados (250 ms) e as cartas sobem do lugar dele; o peek entra com fade | M |
| 10 | Recompensa: escolher | a prancheta de "quem recebe" abre e empurra tudo (cartas, título, vagas pulam de lugar); `.reward-pass-actions` aparece seco; `.cpack-btn` some seco | reservar o espaço da prancheta (ou ela sobe de baixo como folha, 250 ms) e as ações entram com `row-in` | M |
| 11 | Partida: emotes do rival | o balão `.emote-pop` some seco | encolhe pro rosto do treinador e some (150 ms) | P |
| 12 | Partida: aviso de cansaço | `.bc-warn` aparece seco e troca o nome seco ("Ivysaur 43%" → "Venusaur 43%") | entra com `row-in` e troca com `k-swap` | P |
| 13 | Time Ultimate: contadores | a bolinha da Loja (`.ut-count` 3 → 1), o relógio de reset, a química (`.ut-chem-avg`) e a nota da vaga (`.slot-rating` 74 → 53) pulam | `CountUp` em todos; a bolinha encolhe quando chega a 0 | P |
| 14 | Time Ultimate: guardar o pacote | o momento do pacote (`.ut-pack-moment`) some seco; o botão Abrir todos e o Pick somem secos | as cartas guardadas voam até a aba Clube e o número dela pula (ADR 0010 regra 3, 400 ms) | G |
| 15 | Time Ultimate: walkout | `.wk-card`, raios, brilho, borda e o selo de edição aparecem secos | a carta sobe de baixo girando de costas pra frente (já existe o verso), os raios abrem depois (300 ms) | M |

### Por fluxo (o resto)

**Copa (1ª visita → título)**
- Home 1ª visita: `button.amb-skip` aparece seco quando o JOGAR toca — fade + 6 px (P).
- Draft: título e dica trocam com `k-swap` (**consertado**); a carta fantasma e os botões da vaga somem secos ao
  escolher a vaga — a carta voa pra vaga com `flyCard`, os botões saem com `data-exit` (P).
- Resultado: a aba de estatísticas (`#res-pane-stats`) some seca no desktop deitado — sai pelo fade da aba (P); a
  regra do gol da copa (`.cupgoal-rule`) aparece seca em 320 — `row-in` (P).
- Recompensa: "Escolher" ↔ "Escolhido" e o título da prancheta trocam com `k-swap` (**consertado**).
- Hall da Fama: "Toque pra pular" → "Fechar" com `k-swap` (**consertado**); a parada (`.hall-parade`) some seca ao
  voltar pro início — sai pro lado como a câmera (M).
- Partida, celular: a folha da barra (Tática/Trocar/Tempo) e o marcador das abas pulam de lugar ao abrir — a folha
  já sobe; falta segurar a altura enquanto o conteúdo chega (M).
- Relógio do placar: "Intervalo", "Fim de jogo", "Pênaltis" trocam com `k-swap` nos dois sentidos (**consertado**).

**Partida (momentos)**: os mesmos 1–8 e 11–12; mais o golpe máximo trocando "Nível 1" ↔ "Agora!" seco — `k-swap`
com pop (P); a dica do placar ("Toque num jogador…" → "Partida encerrada") — `k-swap` (P).

**Mercado**: o momento do pacote (`.shop-pack-moment`) some seco ao Pular — sai com fade e o pacote volta pra
prateleira (M); comprar Patrocínio no celular deitado faz a prateleira inteira pular de lugar — reservar a altura da
faixa de Patrocínio (M); o preço troca seco ("₽10" → "₽10 · falta ₽2") — `k-swap` (P).

**Rota**: Treino troca "Treinar Slowpoke" → "Treinar Abra" seco — `k-swap` (P); a Pedra do Trovão usa a mesma
evolução da partida (item 7); o Pokémon selvagem (`.wild-mon`) aparece seco na Home em 320 — entra pela borda (P).

**Copa do Dia, Liga, Duelo (sala)**: nenhum corte acusado; só a auditoria visual.

**Time Ultimate**: além dos 13–15: o letreiro do Início (`.es-led`) e o objetivo do bloco trocam secos — `k-swap`
(P); o `.es-go`, o Pokémon selvagem, a nota do time e o `li.next` dos prêmios aparecem secos — `row-in` (P); o Pick
(`.ut-pick-hint`, "Toque numa carta pra virar" → "As outras voltam pro mato") troca seco — `k-swap` (P); a barra do
menu (`.k-menubar`) aparece seca ao entrar — desce do topo junto do corte (P); a química que sobe ao segurar carta
(`.ut-strip-chem`) aparece seca — sobe com pop (P); no Clube, a lista de química (`.ut-chem-players`) e o
`.type-chip` aparecem secos — `row-in` (P); o fim da partida (`.k-final`) igual ao item 3.

**Menus**: Amigos em 320 (a linha e o bloco de convites pulam ao abrir) — `interpolate-size` na altura (P); a bola
do Estádio (`.es-ball`) e o logo do menu de modos aparecem como "pulou de lugar" no desktop: é movimento por JS que
para um quadro, provável falso positivo (conferir no GIF antes de mexer).

**Infra (G)**: ~~"Reduzir movimento" zera todas as animações~~ **consertado (05/12)**: `src/ui/reduce-motion-fade.ts`
deixa só a opacidade com 120 ms; transição de posição acaba no lugar. Os pontos do JS que pulavam a animação inteira com
ele (deslizar carta: `swap-motion` e Clube; abrir a grade do Clube; fatias do menu de modos; andar no mapa da Rota; cartas
do pacote; vizinhos da saída que encolhe) agora deixam o elemento no lugar novo e chamam `rmFade` (fade de 120 ms).
O resto das ~58 chamadas já tinha fade próprio (cortina, papel do momento, saída com peso, corte de TV), só troca a
rolagem suave por instantânea, para laço/som ou mostra o texto inteiro dentro de algo que já entra com fade.

## Auditoria visual (05/12/2026): o que mais acusa

Rodada de semente fixa nos 4 tamanhos (tudo já na lista de conhecidos; cada conserto tira linhas dela). Cortes secos
da mesma rodada por fluxo: copa 34, Time Ultimate 39, partida 23, Mercado 7, Rota 5, menus 1, Duelo 1, Copa do Dia 0.

| Tipo | Achados | Exemplos |
|---|---|---|
| letra pequena (< 12 px) | ~485 | rótulo da vaga ("Goleiro" 9–11 px), nome e nota da vaga (11 px), descrição da tática |
| sobreposição | ~215 | a nota projetada (`.proj-badge`, o "61") encostada no rótulo da posição (`.pos-badge`, GOLEIRO) no Elenco do UT, no Mercado e na recompensa |
| alvo de toque (< 44 px) | ~165 | segmentos do Clube (118x38), ícones da barra de cima |
| texto cortado | ~105 | "Kangaskh…"/"Charmand…" nas vagas e na faixa do Elenco (`.slot-name`), "Charmeleon" no Mercado, "Charmander" na Coleção em 320 |
| palavras demais (> 12) | ~50 telas | Resultado, recompensa, Mercado, Início do UT |
| marcado coberto | 9 | aba Destaques do Resultado sob o botão Escolher recompensa; aba do Estádio sob o selo |
| folha cobrindo a quadra | 1 | na escalação (844 e 1440) a folha cobre 94% da quadra |

Ainda não pega: a vaga marcada que some porque a quadra inteira apaga (o "marcado apagado" só olha opacidade e
filtro nos pais; a quadra do Clube escurece por outro caminho). Próximo passo: comparar o brilho do marcado com o dos
vizinhos no print.

Prioridade sugerida: texto cortado e sobreposição primeiro (são bug, o jogador vê), depois toque < 44 px no celular,
depois letra < 12 px (decisão de marca: a Galmuri em 10–11 px é escolha antiga, ver `docs/marca/`), por último
palavras demais (vem com as telas refeitas da ADR 0010).
