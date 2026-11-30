#!/usr/bin/env bash
set -euo pipefail

# ADTIS V3: sincroniza somente a branch de desenvolvimento, sem reset,
# stash automático, migrações, instalação de dependências ou deploy.
BRANCH="ADTIS-V3"
cd -- "$(dirname -- "${BASH_SOURCE[0]}")"

case "${1:-}" in
  ""|--demo) ;;
  -h|--help)
    printf 'Uso: ./atualizar-v3.sh [--demo]\n'
    printf 'Sem opção: atualiza ADTIS-V3. --demo: atualiza e abre a prévia visual.\n'
    exit 0
    ;;
  *)
    printf 'Opção desconhecida: %s\n' "$1" >&2
    exit 2
    ;;
esac

if [[ -n "$(git status --porcelain)" ]]; then
  printf '\nAtualização cancelada: existem alterações locais não salvas.\n' >&2
  printf 'Revise com: git status\n' >&2
  exit 1
fi

printf '\n[ADTIS V3] Buscando atualizações no GitHub...\n'
git fetch origin "refs/heads/${BRANCH}:refs/remotes/origin/${BRANCH}"

if git show-ref --verify --quiet "refs/heads/${BRANCH}"; then
  git switch "${BRANCH}"
else
  git switch --track -c "${BRANCH}" "origin/${BRANCH}"
fi

printf '\n[ADTIS V3] Aplicando apenas atualizações fast-forward...\n'
git merge --ff-only "origin/${BRANCH}"

printf '\n[ADTIS V3] Atualizado. Commit atual:\n'
git log -1 --format='%h — %s%nData: %ci'
printf '\nPrévia aprovada: npm run frontend:review (http://localhost:4173)\n'

if [[ "${1:-}" == "--demo" ]]; then
  printf '\n[ADTIS V3] Iniciando a demonstração original...\n'
  npm run frontend:review
fi
