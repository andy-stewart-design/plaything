#!/usr/bin/env bash
# From the Plaything root. Requires Python 3, Emscripten and pinned base headers.
set -euo pipefail
v=vendor/fm1-loom
lab=apps/sound-lab
base=${LOOM_INCLUDE:-$v/base/include}
test -f "$base/fastmath.h" || { echo "Need LOOM's pinned fm1-base/include; see docs/research/loom.md" >&2; exit 1; }
out=$(mktemp -d)
trap 'rm -rf "$out"' EXIT
export PYTHONDONTWRITEBYTECODE=1
python3 "$v/tools/gen_presets.py" "$out/presets.h"
python3 "$v/tools/gen_wavetables.py" "$out/wavetables.h"

# Reuse the offline probe's empty sample metadata; embed no media.
emcc -O2 -std=gnu11 -ffp-contract=off -ffunction-sections -fdata-sections \
    -include string.h -include fastmath.h '-DAPP_VERSION="sound-lab"' -DPLAT_HOST \
    -DLOOM_DIAG=0 -DSMP_FACT_MOVED -I"$base" -I"$v/app" -Idocs/research/loom -I"$out" \
    "$lab/native/loom.c" "$v/app/project.c" "$v/app/seq/"{seq,pattern}.c \
    "$v/app/dsp/"{synth,fx,efx,drumline,d909,digisophie,sample,bass303}.c -lm \
    --no-entry -sSTANDALONE_WASM -sFILESYSTEM=0 -sALLOW_MEMORY_GROWTH=0 \
    -sEXPORTED_FUNCTIONS=_init,_tempo,_note_on,_note_off,_render,_edit,_control_id,_control_group,_control_slot_param,_control_return_param,_control_slot_type,_control_insert_choice,_control_insert_name,_control_value,_control_min,_control_max,_control_name,_control_choice,_control_text,_control_fx_label,_control_bypass -o "$out/loom.wasm"
# Strip toolchain-only exports. The reactor initializer is empty for this build.
"$(em-config BINARYEN_ROOT)/bin/wasm-opt" "$out/loom.wasm" --all-features \
    --remove-empty-function-exports --remove-exports=__indirect_function_table \
    --remove-exports=setThrew --remove-exports=_emscripten_stack_restore \
    --remove-exports=emscripten_stack_get_current --remove-unused-module-elements \
    -o "$out/loom-public.wasm"
install -m 644 "$out/loom-public.wasm" "$lab/assets/loom.wasm"
