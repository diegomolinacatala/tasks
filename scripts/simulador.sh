#!/usr/bin/env bash
# La app en un iPhone simulado de GitHub, con capturas de pantalla (aquí no hay Mac). En Git Bash:
#   bash scripts/simulador.sh        prueba lo que hay en la carpeta, sin commit
#   bash scripts/simulador.sh ver    baja las capturas de la última prueba a sim/capturas/
set -euo pipefail
cd "$(dirname "$0")/.."

if [ "${1:-}" = ver ]; then
  git fetch -q origin +simulador-capturas:refs/remotes/origin/simulador-capturas
  rm -rf sim/capturas
  mkdir -p sim/capturas
  git archive origin/simulador-capturas | tar -x -C sim/capturas
  git log -1 --format='%s · %cd' origin/simulador-capturas
  ls sim/capturas
  exit
fi

# Un commit suelto con los ficheros tal como están, sin tocar la rama ni lo preparado. Lo que git no
# conoce todavía no viaja (el repo es público): un fichero nuevo necesita antes su `git add`.
index="$(git rev-parse --git-path index)"
export GIT_INDEX_FILE="$index.simulador"
trap 'rm -f "$GIT_INDEX_FILE"' EXIT
cp "$index" "$GIT_INDEX_FILE"
git add -u
commit="$(git commit-tree "$(git write-tree)" -p HEAD -m 'prueba en el simulador')"
git push -q --force origin "$commit:refs/heads/simulador"
echo "Lanzada: https://github.com/diegomolinacatala/tasks/actions/workflows/simulador.yml (tarda unos 20 minutos)"
