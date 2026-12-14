---
name: reference-postar-pelo-buffer
description: Postar nas 3 redes pelo Buffer (API), sem Chrome: script, ids dos canais, onde hospedar o vídeo, pegadinha da conta de marca do YouTube
metadata:
  type: reference
---

Desde 27/10/2026 os posts saem pelo Buffer (plano grátis, API GraphQL), não pelo Claude in Chrome.

- Script: `scripts/buffer.mjs` (`canais`, `tipo <Tipo>`, `postar <canal> <url> <legenda.txt> <ISO|fila|agora> [metadata]`, `CAPA_MS=` pro quadro da capa). Chave `BUFFER_API_KEY` no `.env.local` (o Miguel trocou em 17/11/2026; a validade só aparece em publish.buffer.com/settings/api, a API não mostra).
- Canais: YouTube "Soccermon" `6ae012e82f1f5ed648e3c7d8`, TikTok `6adfc5252f1f5ed648df904e`, Instagram `6adfc4952f1f5ed648df8ab1`. Metadata: YouTube `{"youtube":{"title":…,"privacy":"public","categoryId":"20","madeForKids":false}}`; Instagram `{"instagram":{"type":"reel","shouldShareToFeed":true}}`.
- Vídeo por link direto: repo público github.com/miguel20br/soccermon-midia (criado com o ok do Miguel), URL raw.githubusercontent.com/miguel20br/soccermon-midia/main/<arquivo>.
- Pegadinha: o canal Soccermon é a CONTA DE MARCA "miguel20br" dentro da conta Google secundária do Miguel (a "08"); no Google, escolher "miguel20br · YouTube", não o e-mail (que leva a um canal pessoal vazio).
- Primeiro post: EP 2 "Escalaram um Magikarp no gol", 27/10 00h01 (YT shorts/iPDKL_k1zrk, TikTok 7701177387957882132, IG reel De-2FB9BtYj).

Ver [[reference-postar-pelo-chrome]] (o jeito antigo) e [[feedback-social-media-em-lote]].

**20/11/2026, contas BR/EN:** a conta atual virou a BR. Instagram @soccermonbr ("Soccermon BR") e YouTube @soccermonbr ("Soccermon BR", bio igual à do IG + link soccermon.com) já trocados; @soccermongame fica reservado 14 dias (até ~04/12). TikTok ainda @soccermongame: no Chrome o TikTok está logado em outra conta (pascaledits.mp4), não mexer nela. Conta EN nova ainda não criada (@soccermon ocupado no IG e no YT). Saí do Buffer principal no Chrome (a API segue funcionando); o 2º Buffer (EN, no e-mail da conta Google "08") só cria com senha, fica com o Miguel. Buffer avisou "Issue Publishing YouTube Posts" em 20/11.

**01/12/2026, conta EN criada pelo Miguel: @playsoccermon.** Kit (nome, bio, foto = public/assets/ui/icon-512.png) em ~/Vídeos/soccermon-postar/conta-en/KIT.md. Falta saber em quais redes e o 2º Buffer (chave `BUFFER_API_KEY_EN` no .env.local). 1º post EN: Vestiário ep. 3 "Secret Santa", sex 04/12.

**02/12/2026, só Instagram:** o Miguel decidiu ficar só com 2 contas no Instagram, @soccermonbr (BR) e @playsoccermon (EN). TikTok e YouTube abandonados (30 dias: IG 116 sessões, TikTok 2, YT 1). Ele desconecta TikTok/YT e conecta @playsoccermon no Buffer; até lá, post EN fica parado. Não agendar mais nada em TikTok/YT.

**03/12/2026, Buffer agora:** Instagram EN @playsoccermon `6b1171e28541f09ecb2ff1b8`, Instagram BR `6adfc4952f1f5ed648df8ab1`, TikTok BR `6adfc5252f1f5ed648df904e` (YouTube saiu do Buffer). 1º post EN: Vestiário ep. 3 agendado pra 04/12 19h.
