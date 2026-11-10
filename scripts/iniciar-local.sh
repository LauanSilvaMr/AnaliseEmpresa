#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")/.."

if [[ ! -f .env.docker ]]; then
  echo "Erro: .env.docker não encontrado."
  exit 1
fi

set -a
source .env.docker
set +a

export DB_HOST=127.0.0.1
export DB_PORT=55434
export DB_NAME=adtis
export DB_CA_PATH="$PWD/.local/docker-tls/server.crt"
export DB_TLS_SERVERNAME=db

export NODE_ENV=development
export DEMO_MODE=true

export APP_ORIGIN="${APP_ORIGIN:-http://10.0.0.63:3000}"
export HOST=0.0.0.0
export PORT=3000

exec npm start
