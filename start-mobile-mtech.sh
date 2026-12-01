#!/bin/sh
set -eu
cd "$(dirname "$0")/mobile"
sh ../scripts/check-dependencies.sh
npm run build
export HOST="${HOST:-0.0.0.0}" PORT="${PORT:-5175}"
export BODY_SIZE_LIMIT="${BODY_SIZE_LIMIT:-8M}"
exec node --env-file-if-exists=.env build/index.js
