---
name: feedback-trailer-frenetico
description: 07/12 trailer da 0.11: gravação de tela "qualidade extremamente inferior", 2.5D (Mode 7) rejeitado, quer cena montada top-down FRENÉTICA
metadata:
  type: feedback
---

Em 07/12/2026, no trailer da 0.11 (Natal), o Miguel reprovou três versões:
- v1 gravada da tela do jogo: "qualidade extremamente inferior" (Pokémon minúsculos, interface ocupando metade, ampliação borrada).
- Cena montada com Pokémon andando em fila: "muito comportado e pouco frenético".
- 2.5D estilo Mode 7 (quadra em perspectiva, sprites em pé): "não curti esse 2.5D".

Ele aprovou o conceito: o Tauros faz o gol, a porta "0.11" bate (com close na cara de susto do Tauros, retrato PMD) e estoura, e cada parte da atualização entra com o nome grande, ENCHENDO a quadra.

**Why:** a régua de vídeo é energia (trailer v2/v3). Câmera de cinema que só desliza e ritmo igual entre as partes ficam mornos.

**How to apply:** cena montada em canvas com os sprites da quadra, vista de cima, ampliada sem suavizar (fonte em `trailer/natal-011/`, branch `trailer-011`). A música vem primeiro e os cortes caem na batida. Use montagem que acelera (mínimo 0,4 s por corte), coisas arremessadas e não andando, nome que bate como carimbo e impacto em tudo. Liga com [[feedback-video-sem-inspiracao]].

**Fim (07/12, 16h37):** depois de mais duas versões (frenética com história; a família do Tauros, 35 s, caixinhas de fala PMD), o Miguel desistiu: "não curti, podemos ficar sem trailer". A 0.11 saiu sem trailer. A fonte ficou na branch `trailer-011` (`trailer/natal-011/`, peça `trailer-011.mjs`), e os vídeos foram apagados. Antes de propor um trailer de novo, pergunte se ele quer um, e mostre um quadro parado do estilo antes de animar qualquer coisa.
