#!/bin/sh
# Serves the page and opens it in a browser window with WebGPU switched on, which Chromium browsers on Linux leave off.
# The window has its own profile in .browser/, so your normal browser and its settings stay as they are.
set -eu
cd "$(dirname "$0")/.."
port="${1:-8090}"
[ -f dist/demo.wasm ] || sh scripts/build-web.sh
for b in "${BROWSER_BIN:-}" google-chrome-stable chromium brave microsoft-edge-stable; do
  [ -n "$b" ] && command -v "$b" >/dev/null && break
  b=
done
[ -n "$b" ] || { echo "No Chromium browser found. Set BROWSER_BIN to one." >&2; exit 1; }
if ! curl -fsI "http://127.0.0.1:$port/demo.wasm" >/dev/null 2>&1; then
  python3 -m http.server "$port" --bind 127.0.0.1 --directory dist >/dev/null 2>&1 &
  server=$!
  trap 'kill $server' EXIT
  sleep 1
fi
"$b" --user-data-dir="$PWD/.browser" --no-first-run --no-default-browser-check --ignore-gpu-blocklist \
  --enable-unsafe-webgpu --enable-features=Vulkan --use-angle=vulkan --app="http://127.0.0.1:$port/"
