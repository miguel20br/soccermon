---
name: feedback-qa-visual-automatico
description: "05/12 — problema visual que se vê no print (texto cortado, sobreposição, menu cobrindo, seleção apagada) tem que ser pego automaticamente, não pelo Miguel nem pelo coordenador"
metadata:
  node_type: memory
  type: feedback
  originSessionId: 7cb1ac87-2344-41a1-a937-85c22e987dba
  modified: 2026-12-05T20:02:14.531Z
---

Em 05/12/2026, depois de eu achar nos prints do Elenco do UT nomes cortados ("Charmand…"), um selo encostado no rótulo, o menu da carta em lista cobrindo a quadra e a vaga marcada sumindo, o Miguel disse: "essas coisas que você pegou nos prints deveriam ter sido pegas automaticamente".

**Why:** o agente que construiu disse "olhei todos" e não pegou; quem acha é ele ou eu, tarde demais. Visual errado chegando nele contradiz o foco no autoQA ([[feedback-autoqa]]).

**How to apply:** (1) o runner de fluxos (`teleporte`) também faz lint visual (texto cortado, sobreposição, letra < 12 px, alvo < 44 px, rolagem lateral, palavras fixas > ~12, seleção sem contraste) e roda no CI; (2) quem constrói não aprova o próprio visual: antes de relatar ao Miguel, um segundo olhar (agente revisor ou eu) confere os prints contra as ADRs 0010/0011 com checklist; (3) relatório de agente com visual só chega nele depois dessa revisão. Relacionado: [[feedback-menos-caixa-mais-emocao]], [[project-direcao-do-jogo]].
