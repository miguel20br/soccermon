---
name: project-modo-jogavel
description: 23/11/2026 — prévia do modo jogável (?lab=jogavel) na branch feat-modo-jogavel, fora da 0.9.54; depois de testar o Miguel viu "MUITO potencial" e mandou pro backlog, com mais complexidade
metadata:
  type: project
---

Em 23/11/2026 saiu na `v0954` a prévia do modo jogável: `?lab=jogavel` (só dev e prévias), `PlayScene` enxuta, `src/engine/controllers/human-input.ts` (`HumanDriver`, `inputCommands`) transformando teclado/toque em Commands, motor e IA intactos (teste `jogavel.test.ts`). Resposta do Miguel: "não sei se vou querer… afinal é um autobattler a essência do jogo. Salve ele como conhecimento, mas não quero seguir em frente com a ideia. Talvez poderíamos incorporar de alguma maneira"; ele ia testar no celular.

**Why:** o jogo é um autobattler; controlar jogador muda a essência.

**How to apply:** está no backlog (item 19); retomar quando a fila chegar nele, com as mudanças que ele pediu. A visão "modo jogável" do CLAUDE.md fica em espera. Relacionado: [[project-backlog-features]].

**Atualização (23/11, depois de testar):** "vi MUITO potencial… teria que deixar as coisas mais complexas: mais dribles, chutes, partida mais curta… consigo ver funcionando eventualmente. Coloque no backlog." Saiu da `v0954` (revertido), o código fica na branch `feat-modo-jogavel`. Quando voltar: mais tipos de drible e chute, partida mais curta.
