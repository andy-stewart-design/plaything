#!/bin/sh
# Run from the repository root; requires emcc and the pinned vendor checkouts.
set -eu
root=$(pwd)
cd packages/runtime
sh build.sh --reference "$root/apps/sound-lab/assets/dry-sloop.wasm"
bash reference/build-rayon.sh "$root/apps/sound-lab/assets/dry-loom.wasm" live
