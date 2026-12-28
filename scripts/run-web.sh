#!/bin/sh
# Builds the page if it is not there and serves it on this computer only. A browser wants localhost or HTTPS for WebGPU.
set -eu
cd "$(dirname "$0")/.."
[ -f dist/demo.wasm ] || sh scripts/build-web.sh
port="${1:-8090}"
echo "http://127.0.0.1:$port"
exec python3 -m http.server "$port" --bind 127.0.0.1 --directory dist
