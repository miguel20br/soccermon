#!/usr/bin/env bash
# Lance da semana #3 (01/12): grava as 3 opções quadro a quadro (scripts/trailer-capture.mjs, 9:16 seguindo a bola e
# cortando pra quem fez o gol, sem textos nem nomes do jogo). Precisa do servidor de dev (BASE_URL) e do CHROME_PATH.
#   scripts/pesado.sh trailer/curtas/lance-03/gravar.sh <pasta> [jiggly|bicuda|slowpoke ...]
# Jigglypuff: &k=4 (busca-jiggly.mjs: rival a ~1,4 m dela no gol, o rabisco sai); câmera lenta no rabisco e no olhar.
# Bicuda: o ?demo=bicuda (Charizard chuta o N3, o Charmander capitão segura e devolve no gol do outro lado), em dois
# pedaços (o chute e a defesa; a bicuda e o gol), sem a cutscene do meio. Slowpoke: câmera lenta do "!" ao pulo.
set -euo pipefail
OUT=${1:?pasta}; shift
SO=" ${*:-jiggly bicuda slowpoke} "
CAP="node $(dirname "$0")/../../../scripts/trailer-capture.mjs"
if [[ $SO == *" jiggly "* ]]; then
  $CAP --demo "comemoracao&sp=39&k=4" --ate +9 --vertical 528 --sem-borda --lento "153.75:155.0:0.45" --out "$OUT/jiggly"
fi
if [[ $SO == *" bicuda "* ]]; then
  $CAP --demo bicuda --de 14.9 --ate 16.8 --vertical 1047 --sem-borda --out "$OUT/bicuda-a"
  $CAP --demo bicuda --de 29.8 --ate 34.5 --vertical 1047 --sem-borda --out "$OUT/bicuda-b"
fi
if [[ $SO == *" slowpoke "* ]]; then
  $CAP --demo "comemoracao&sp=79" --ate +8.5 --vertical 528 --sem-borda --lento "153.0:153.95:0.4" --out "$OUT/slowpoke"
fi
