#!/usr/bin/env bash
# Copia as memórias do Claude deste PC pra docs/memoria (o repo leva pros outros aparelhos). Rode antes de lançar.
set -euo pipefail
root=$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")
src="$HOME/.claude/projects/${root//\//-}/memory/"
[ -d "$src" ] || { echo "sem memórias em $src (outro aparelho?): nada a copiar"; exit 0; }
# repo público: memória com assunto privado (lista de padrões, um por linha, fora do repo) fica só no PC, e a linha dela
# sai do índice. Sem a lista não copia nada.
privado="$HOME/.config/soccermon/memoria-privado.txt"
[ -s "$privado" ] || { echo "falta $privado (padrões privados): nada copiado"; exit 1; }
skip=$(grep -rliE -f "$privado" --include='*.md' "$src" | xargs -rn1 basename | grep -vx 'MEMORY.md' || true)
# repo público: nenhum e-mail além do noreply
if grep -rnoE '[[:alnum:]._%+-]+@[[:alnum:].-]+\.[a-z]{2,}' "$src" | grep -v 'users.noreply.github.com' |
    grep -vF "$(printf '%s\n' $skip | sed 's|^|/|;s|$|:|')"; then
    echo "memória com e-mail acima: tire antes de copiar"; exit 1
fi
dst="$(git rev-parse --show-toplevel)/docs/memoria/"
rsync -a --delete --delete-excluded --exclude=MEMORY.md $(printf -- '--exclude=%s ' $skip) "$src" "$dst"
grep -viE -f "$privado" "$src/MEMORY.md" | grep -vF "$(printf '(%s)\n' $skip)" >"$dst/MEMORY.md"
[ -z "$skip" ] || echo "ficaram só no PC: $skip"
git status --short docs/memoria
