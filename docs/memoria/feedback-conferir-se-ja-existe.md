---
name: feedback-conferir-se-ja-existe
description: "Antes de listar sugestão de amigo ou ideia como \"ainda não tem\", procurar no código e nas Novidades; Miguel cobrou memória ruim"
metadata:
  node_type: memory
  type: feedback
  originSessionId: a4439d22-cef9-4ba5-bb9b-f0fd2959e6af
  modified: 2026-11-20T07:34:52.498Z
---

Em 20/11/2026 listei ideias dos amigos (WhatsApp) como "ainda não está no jogo" e várias já existiam: nomes únicos (migração 22/10), sinergia dos 3 pássaros (+10% com os 3, +6% com 2), Metas na Sede, walkout das edições especiais. O Miguel perguntou se eu estava "com a memória ruim".

**Why:** o jogo muda todo dia e a memória não guarda a lista de features; afirmar sem olhar faz ele perder tempo e confiança.

**How to apply:** para cada item, `git grep` em `origin/main` (src e `src/ui/patch-notes.ts`) antes de dizer que falta; se não deu pra confirmar, escrever "não achei" em vez de "não existe". Separar a lista em "já tem", "falta (conferido)" e "não consegui confirmar". Ver [[feedback-texto-sem-cara-de-ia]].
