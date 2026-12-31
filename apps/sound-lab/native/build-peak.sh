#!/usr/bin/env bash
set -euo pipefail

vendor=vendor/peak-fm1
src=$vendor/app/dsp
inc=${PEAK_INCLUDE:-$vendor/fm1-base/include}
if [[ ! -f "$inc/plat.h" || ! -f "$inc/plat_uid.h" || ! -f "$inc/fastmath.h" ]]; then
    echo 'Set PEAK_INCLUDE to the pinned fm1-base include directory (6701f09), or initialize the nested submodule.' >&2
    exit 1
fi

app=apps/sound-lab
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT

cp "$src/engine.c" "$src/fx.c" "$out/"
python3 "$app/native/peak-patch.py" "$out"

# No reactor startup or JS runtime; init handles all DSP initialization.
emcc -O2 -ffp-contract=off -std=gnu99 -DPLAT_HOST -I"$inc" -I"$src" \
    "$app/native/peak.c" "$out"/{engine,fx}.c "$src"/{params,presets,seq,wave}.c -lm \
    --no-entry -nostartfiles -Wl,--no-entry -sSUPPORT_LONGJMP=0 \
    -sFILESYSTEM=0 -sMALLOC=none -sINITIAL_MEMORY=2097152 -sSTACK_SIZE=65536 \
    -sEXPORTED_FUNCTIONS=_init,_note_on,_note_off,_render,_edit,_tempo,_control_value,_control_min,_control_max,_control_key,_control_kind,_control_choice,_control_id -o "$out/peak.wasm"

# Emscripten exports its internal function table by default; keep it private.
"$(em-config BINARYEN_ROOT)/bin/wasm-opt" --enable-bulk-memory --enable-nontrapping-float-to-int \
    --remove-exports=__indirect_function_table "$out/peak.wasm" -o "$out/peak-public.wasm"
install -m 644 "$out/peak-public.wasm" "$app/assets/peak.wasm"
