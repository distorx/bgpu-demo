#!/bin/sh
# Builds the page into dist/. Needs Blood, and Clang and wasm-ld for the linking.
set -eu
cd "$(dirname "$0")/.."
export BLOOD_TOOLCHAIN="${BLOOD_TOOLCHAIN:-local}"
[ -f vendor/bgpu/workspace.blood ] || git submodule update --init --depth 1
mkdir -p dist
blood build demo_web.run --release --target wasm32-unknown-unknown --emit cdylib -o dist/demo.wasm
cp site/* vendor/bgpu/pkg/bgpu-hal/web/bgpu.js vendor/bgpu/pkg/bgpu-window/web.js dist/
cp vendor/bgpu/LICENSE dist/LICENSE-bgpu.txt
cp vendor/bgpu/THIRD-PARTY-NOTICES.md dist/THIRD-PARTY-NOTICES-bgpu.md
ls -l dist/demo.wasm
