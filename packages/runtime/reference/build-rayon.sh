#!/usr/bin/env bash
# Run from packages/runtime. The full LOOM source is used only by this offline probe.
set -euo pipefail
root=$(cd ../.. && pwd)
. ./loom.sh
v="$root/vendor/fm1-loom"
out=${1:?provide output wasm path}
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export PYTHONDONTWRITEBYTECODE=1
python3 "$v/tools/gen_presets.py" "$tmp/presets.h"
python3 "$v/tools/gen_wavetables.py" "$tmp/wavetables.h"
emcc -O2 -std=gnu11 -ffp-contract=off -ffunction-sections -fdata-sections \
  -include string.h -include fastmath.h '-DAPP_VERSION="offline"' -DPLAT_HOST \
  -DLOOM_DIAG=0 -DSMP_FACT_MOVED "-DLOOM_SYNTH=\"$v/app/dsp/synth.c\"" \
  -I"$base" -I"$v/app" -I"$root/docs/research/loom" -I"$tmp" \
  reference/rayon-probe.c "$v/app/dsp/"{efx,drumline,d909,digisophie,sample,bass303}.c \
  --no-entry -sSTANDALONE_WASM -sFILESYSTEM=0 \
  -sEXPORTED_FUNCTIONS=_start,_prepare,_render,_reference_buffer,_extracted_buffer,_strike,_release,_brightness,_voice_tap -o "$out"
