#!/usr/bin/env bash
# Fila pesada (regra 7 do CLAUDE.md): roda o comando na vez dele no cadeado da máquina, um pesado por vez
# (vitest, build, Playwright, calibrate, ffmpeg, render do HyperFrames, outros projetos).
#   scripts/pesado.sh ffmpeg -i entrada.mp4 ...       npm run pesado -- npx vitest run --maxWorkers=2
# Alias pra usar de qualquer pasta: alias pesado=~/Projects/soccermon/scripts/pesado.sh
# Já dentro da fila (SOCCERMON_PESADO=1)? Roda direto: dois flock no mesmo cadeado travariam um ao outro.
if [ -n "$SOCCERMON_PESADO" ]; then exec "$@"; fi
export SOCCERMON_PESADO=1
lock=/tmp/soccermon-heavy.lock prio=/tmp/soccermon-heavy.prio
# Vídeo tem hora pra ir ao ar: render/ffmpeg (ou SOCCERMON_PRIORIDADE=1) segura o cadeado de prioridade enquanto
# espera, e o resto só entra na fila quando não há vídeo esperando (01/12: simulações em série seguraram um render 2 h).
case " $* " in
*ffmpeg* | *hyperframes* | *render*) SOCCERMON_PRIORIDADE=1 ;;
esac
if [ -n "$SOCCERMON_PRIORIDADE" ]; then exec flock -s "$prio" flock "$lock" "$@"; fi
flock -x "$prio" true
exec flock "$lock" "$@"
