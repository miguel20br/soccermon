---
name: project-backlog-features
description: "23/11/2026 — Miguel aprovou as 19 features do backlog único (docs/planos/backlog.md, branch pauta-1711) e deixou a ordem com o Claude"
metadata:
  node_type: memory
  type: project
  originSessionId: a4439d22-cef9-4ba5-bb9b-f0fd2959e6af
  modified: 2026-11-23T14:34:39.168Z
---

Em 23/11/2026 o Miguel perguntou "e features mesmo? não temos um backlog?" (não tinha: as ideias estavam espalhadas em ~15 planos). Juntei em `docs/planos/backlog.md` (branch `pauta-1711`, ainda fora da main): 19 features em Copa/draft, Partida, UT, Perfil e 2027. Resposta dele: "apoio TODAS essas. mas a ordem você que decide".

**Why:** ele quer feature de verdade toda segunda, não só polimento; o Natal (30/11, 07/12, 14/12) vai junto.

**How to apply:** seguir a tabela "Ordem" do backlog.md (0.9.54: itens 1–4 + Natal 1; 0.9.55: sinergias secretas; 0.9.56: animações + Caminho do treinador; janeiro: revanche, desafios, quadras, escolher golpes). Aprovar a feature não dispensa: número de motor/equilíbrio e visual de carta continuam passando por ele antes de entrar ([[feedback-pode-subir-so-o-aprovado]]). Manter o backlog.md atualizado em vez de criar outra lista.

**Meta da 0.9.54 (23/11, o Miguel):** "TODAS as features menos o Modo História" na segunda 30/11, junto com o Natal 1 ("o que der a gente upa, o que não der não fazemos", pra medir o potencial). Gen 2 fica fora ("não faremos Gen 2 agora"). Ele autorizou agentes em paralelo (máx. 3, um pesado por vez, branch de integração `v0954`) e deixou ordem e método comigo. Domingo 29/11 à noite ele joga a prévia e diz, feature por feature, o que sobe.

**0.10 (24/11):** o Miguel pediu uma atualização "GRANDE, a 0.10 ou talvez a 1.0" e disse "continue" sem escolher; fui com a minha sugestão. Branch `v010` = v0954 + Draft do UT (`feat-ut-draft`, atrás de bandeira) + Natal completo (`feat-natal-completo`: Copa de Natal 24–25/12, gorro na Home) + Perfil fase 2 (`feat-perfil-fase2`). CI verde. Sinergias fase 2 esperam o ok dele nos números (`sinergias-secretas-fase2.md`). Ainda não decidido se a de 30/11 vira 0.10.0.
