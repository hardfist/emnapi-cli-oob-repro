#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

npm ci
if [[ "${REBUILD_WASM:-0}" == "1" ]]; then
  npm run build:wasm
fi
rm -rf /tmp/e
npm run repro
