---
name: project-ideias-repositor
description: "27/11 Miguel aprovou aplicar TODAS as ideias do playtester Repositor Supremo (WhatsApp, lidas em 20/11); onde cada uma está"
metadata:
  node_type: memory
  type: project
  originSessionId: 3e991e41-91f6-4d91-8d08-83cdde6d1c58
  modified: 2026-12-08T20:23:57.561Z
---

Em 27/11/2026 o Miguel mandou aplicar todas as ideias do Repositor Supremo (playtester; conversa de WhatsApp lida em 20/11). Antes disso só a Eviolite (0.9.53) e a troca de capitão no Duelo melhor de 3 tinham entrado; as ideias nunca foram pro backlog de 23/11.

- Bugs (branch `fix-repositor`): goleiro preso na animação da habilidade, contador "faltam 11 golpes" com 2 Pokémon faltando, gol que foi pro rival (18/11, clipe no medal.tv), golpe máximo na prorrogação.
- Pequenas (branch `feat-repositor`, Novidades 0.10.1 de 07/12): Ditto disfarçado no pacote, selo "nunca jogou", progresso das conquistas na partida, pacote ganho com abertura dramática + entrada de shiny/Evento, escolher recompensa no Duelo md3.
- Grandes (plano em ~/Vídeos/soccermon-postar/repositor/plano-itens-e-copa.md): itens ativos na partida (Poção, X Attack, Red Card, Toxic/Flame Orb; motor e números com ele) e copa longa com eventos (pacotes melhorando, copinha de pré-evoluções, carrinho/patrocinador misterioso).

**08/12 (conversa relida pelo Claude in Chrome, WhatsApp Web, contato "(Ex) Repositor Supremo"):** novos desde 27/11: bug do walkout da carta de Natal mostrando a tela do tipo Gelo (`WalkoutStage.tsx` usa `themeTypeOf`; a carta não dá sinergia de Gelo); stickers estilo Balatro por dificuldade (= maestria/Ascensão do backlog); modo fantasy (bracket PvP, draft disputado, pontos por lance); farm de Evolução no UT (ele não quer sistema de energia). Já resolvidos: recusar evolução (Pedra Eterna 0.11), objetivo de Fixo/goleiro e próxima forma na Evolução (0.11), título novo na contagem.


**09/12 (05h):** passivas inúteis (44/151 podem sortear passiva sem efeito), trocar os 4 golpes por 1 habilidade ativa, animação de status. Miguel aprovou a ordem: 1) momento de status (conceito carimbo x aura em `?lab=status`, branch `status-impacto`), 2) passivas (tabela antes/depois), 3) habilidade ativa vira os itens ativos. Já no backlog.

**Why:** ideia de playtester que não vira backlog some; ele cobrou "quantas você aderiu?".
**How to apply:** ideia aprovada de playtester vai pro `docs/planos/backlog.md` na hora. Relacionado: [[retomar-frentes-21-10]], [[project-backlog-features]].
