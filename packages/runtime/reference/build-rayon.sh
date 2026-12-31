#!/usr/bin/env bash
# Run from packages/runtime. The full LOOM source is for live and offline references only.
set -euo pipefail
root=$(cd ../.. && pwd)
. ./loom.sh
v="$root/vendor/fm1-loom"
out=${1:?provide output wasm path}
mode=${2:-offline}
case "$mode" in
  offline) source=reference/rayon-probe.c; exports=_start,_prepare,_render,_reference_buffer,_extracted_buffer,_strike,_release,_brightness,_voice_tap; define=-DRAYON_OFFLINE ;;
  live) source=reference/rayon-live.c; exports=_init,_note_on,_note_off,_brightness,_width,_render; define= ;;
  *) echo "unknown mode: $mode" >&2; exit 2 ;;
esac
tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT
export PYTHONDONTWRITEBYTECODE=1
python3 "$v/tools/gen_presets.py" "$tmp/presets.h"
python3 "$v/tools/gen_wavetables.py" "$tmp/wavetables.h"
emcc -O2 -std=gnu11 -ffp-contract=off -ffunction-sections -fdata-sections \
  -include string.h -include fastmath.h '-DAPP_VERSION="offline"' -DPLAT_HOST \
  $define -DLOOM_DIAG=0 -DSMP_FACT_MOVED "-DLOOM_SYNTH=\"$v/app/dsp/synth.c\"" \
  -I"$base" -I"$v/app" -I"$root/docs/research/loom" -I"$tmp" \
  "$source" "$v/app/dsp/"{efx,drumline,d909,digisophie,sample,bass303}.c \
  --no-entry -sSTANDALONE_WASM -sFILESYSTEM=0 \
  -sEXPORTED_FUNCTIONS="$exports" -o "$out"
