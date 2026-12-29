---
description: Plano da Copa do Dia com um modificador do dia, igual pra todos (ideia do playtester, aprovada em 29/12/2026 pro fim de janeiro), com os HMs entre os modificadores.
---

# Copa do Dia com modificador do dia

Aprovado pelo Miguel em 29/12/2026 ("3 ok"), pro fim de janeiro, depois da Liga (12/01). Ideia do playtester (o Mateus)
a partir do Modo Personalizado do Slay the Spire (Draft, Voo, Midas, Violência…), com os HMs como modificadores.

## Regra

- Todo dia a Copa do Dia sorteia **1 modificador** pela seed do dia (`dailySeed`). É o mesmo pra todo mundo, então o
  ranking continua justo.
- O modificador aparece antes do draft, numa tela com personagem (regra "menos caixa, mais emoção"): o nome, uma linha
  do que muda e o ícone desenhado. Depois fica no cabeçalho da copa e no texto de Compartilhar ("Copa do Dia #74 ·
  Strength").
- Sem repetir o modificador em dias seguidos. No Natal e na semana especial, o evento continua e o modificador entra
  junto.
- A Liga, o Duelo e o Time Ultimate não usam modificador.

## Modificadores (o Miguel escolhe com quais começa)

Os que mexem só no draft e na recompensa não tocam no motor. Os de partida entram como campo opcional do `MatchConfig`
(sem modificador, a partida é a mesma de hoje: não precisa subir o `ENGINE_VERSION`). Todos os números são chute e vão
pra simulação antes.

| Nome | O que muda | Onde mexe |
|---|---|---|
| **Strength** (HM04) | +8% Chute pra todos; Normal e Lutador, +15% | partida |
| **Cut** (HM01) | +8% Desarme pra todos; Scyther, Kabutops, Farfetch'd e Paras, +15% | partida |
| **Flash** (HM05) | o time rival começa cada tempo confuso por 3 s | partida |
| **Surf** (HM03) | a cada gol seu, o time rival recua até a própria área | partida |
| **Fly** (HM02) | na Copa do Dia não tem mapa: o draft mostra 4 cartas em vez de 3 | draft |
| **Draft de um tipo** | as cartas do draft são todas do tipo do dia | draft |
| **Só bronze e prata** | nenhum ouro no draft nem na recompensa | draft |
| **Midas** | cada gol vale +1 sorteio na recompensa | recompensa |
| **Capitão em dobro** | o bônus do capitão vale o dobro | partida |
| **Violência** | golpes de desarme com +25% de força, pros dois times | partida |

Recomendação pra estreia: os 5 HMs + "Draft de um tipo" + "Só bronze e prata". Assim são 7, um por dia da semana, e
os HMs dão a cara de Pokémon. O Fly na Rota (pular um caminho do mapa uma vez) pode virar item da Rota depois.

## Passos

1. O Miguel escolhe a lista inicial e os números.
2. `dailyModifier(day)` em `src/store/daily.ts`, com teste: mesma seed dá o mesmo modificador, sem repetir em dias
   seguidos.
3. Draft e recompensa leem o modificador; a partida recebe `modifier` no `MatchConfig` e aplica pela regra única de
   bônus (`src/engine/modifiers.ts`, carta = campo).
4. Tela do modificador, cabeçalho e Compartilhar; prints em 320/390/deitado/1440.
5. Simulação com `npm run calibrate` por modificador (a vitória média não pode mudar mais que uns pontos) e prévia jogada.
6. No ar numa segunda de fim de janeiro, com o News.
