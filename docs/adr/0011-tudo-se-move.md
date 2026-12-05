---
description: Nada aparece, some, corta ou pula sem movimento, em qualquer parte do jogo (não só troca de tela); o teleporte cobra no CI.
status: aceito
data: 2026-12-05
---

# 0011. Tudo se move

## Contexto

A ADR 0004 (nada teleporta) cobria troca de tela e menus. Em 05/12/2026 o Miguel viu a revelação da evolução cortar
seco pro Resultado e pediu a regra pro jogo inteiro: "nada simplesmente corta ou se teleporta. Tudo se transiciona,
se movimenta, tudo é fluido, nada simplesmente some ou aparece. Animações e transições são essenciais." O `npm run
teleporte` só visitava uma lista de menus e não rodava no CI, então os fluxos (fim de partida, recompensa, draft,
UT, folhas, avisos) escapavam.

## Decisão

Vale pra todo elemento, em toda tela e fluxo (menus, partida, fim de jogo, draft, UT, folhas, avisos, listas, chips):
1. **Entrar e sair**: nada monta nem desmonta seco; entra e sai com movimento (200–300 ms; momento grande pode durar
   mais) e de onde faz sentido (vem de quem causou, vai pra onde fica).
2. **Trocar**: tela por tela é transição (TV/fade); estado por estado é morph ou crossfade, nunca troca de conteúdo no
   mesmo lugar sem passagem.
3. **Números contam**: placar, Fichas, ₽, nota, contador e barra sobem/descem animados, nunca pulam.
4. **Reduzir movimento**: troca o movimento por fade curto, nunca por corte.
5. **Cobrança**: o `npm run teleporte` cobre os fluxos inteiros (não só a lista de menus) e roda no CI; tela nova só
   entra com ele limpo.

## Consequências

Mais trabalho por tela e mais cuidado com desempenho no celular (animar transform/opacity, nunca layout). O que ainda
corta seco vira backlog em `docs/planos/nada-teleporta.md` e é consertado em ondas. Junto com a ADR 0010 (tela limpa,
momento que se mexe, movimento que guia).
