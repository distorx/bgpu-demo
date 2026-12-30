#!/bin/sh
# Builds the desktop program, dist/bgpu-demo.
set -eu
cd "$(dirname "$0")/.."
export BLOOD_TOOLCHAIN="${BLOOD_TOOLCHAIN:-local}"
[ -f vendor/bgpu/workspace.blood ] || git submodule update --init --depth 1
mkdir -p dist
blood build demo_desktop.main --release -o dist/bgpu-demo
