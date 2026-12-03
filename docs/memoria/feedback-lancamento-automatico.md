---
name: feedback-lancamento-automatico
description: Timer de lançamento: deploy da liga precisa de --yes, PC dormindo atrasa, e alguém tem que vigiar a hora marcada
metadata:
  type: feedback
---

0.10.0 (30/11/2026) era pra subir às 18h pelo timer e subiu às 19h08–19h15: o PC estava suspenso às 18h (o `Persistent=true` só disparou quando acordou) e o script não tinha `--yes` no `supabase functions deploy liga` (o CLI novo pede confirmação e, sem terminal, recusa), então a main subiu e a Liga ficou travada até eu fazer na mão. A 0.9.53 já tinha falhado no timer (sem rede às 9h).

**Why:** o teaser dizia "hoje às 18h"; quem entrou às 18h viu a versão velha, e eu só percebi quando o Miguel perguntou.
**How to apply:** em script de lançamento, `--yes` no deploy da liga e um teste a seco de cada comando antes de armar; e marcar um despertador (ScheduleWakeup/Monitor) pra conferir o log 5 min depois da hora, em vez de confiar que vai dar certo. Avisar o Miguel que o PC precisa estar acordado na hora. Relacionado: [[retomar-frentes-21-10]].
