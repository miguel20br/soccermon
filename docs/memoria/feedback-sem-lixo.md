---
name: feedback-sem-lixo
description: Miguel acha que geramos lixo demais (03/12/2026); agentes limpam rascunhos ao terminar, só vídeo final + capa ficam, prints de QA até o lançamento
metadata:
  type: feedback
---

Em 03/12/2026 o Miguel reclamou do lixo ("sinto que a gente gera lixo demais") e aprovou apagar ~13 GB: pastas temporárias de sessões antigas, worktrees já juntadas, versões velhas de vídeo e prints de QAs passados.

**Why:** cada rodada de vídeo deixava v1…v11 + folhas + wav, e cada agente deixava builds e capturas no scratchpad (4,7 GB numa sessão).
**How to apply:** todo brief de agente termina com "apague seus rascunhos do scratchpad e pare os servidores que abriu"; de cada vídeo postado fica só o mp4 final, o -celular e a -capa da última versão (script no estilo `finais.py`: maior -vN por nome); prints de QA da versão saem depois do lançamento dela; worktrees juntadas saem assim que a branch entra na de integração. Confirmar antes de apagar coisa fora do scratchpad. Ver [[feedback-autoqa]].
