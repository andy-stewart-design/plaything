#!/usr/bin/env bash
# Research only. Run from the Plaything root; outputs go to the supplied scratch directory.
set -eu
out=${1:?provide a temporary output directory}
v=vendor/fm1-loom
base=${LOOM_INCLUDE:-$v/base/include}
probe=docs/research/loom
test -f "$base/fastmath.h" || { echo "Need LOOM's pinned fm1-base/include; see docs/research/loom.md" >&2; exit 1; }
export PYTHONDONTWRITEBYTECODE=1
python3 "$v/tools/gen_presets.py" "$out/presets.h"
python3 "$v/tools/gen_presets.py" --full "$out/presets_full.h"
python3 "$v/tools/gen_wavetables.py" "$out/wavetables.h"

# The host normally embeds samples. Use empty metadata instead and exclude those engines.
args=(-O2 -std=gnu11 -ffp-contract=off -ffunction-sections -fdata-sections
      -include string.h -include fastmath.h '-DAPP_VERSION="offline"' -DPLAT_HOST
      -DLOOM_DIAG=0 -DSMP_FACT_MOVED -I"$base" -I"$v/app" -I"$probe" -I"$out"
      "$probe/probe.c" "$v/app/project.c" "$v/app/seq/"{seq,pattern}.c
      "$v/app/dsp/"{synth,fx,efx,drumline,d909,digisophie,sample,bass303}.c -lm)
case $(uname -s) in
    Darwin) strip=-Wl,-dead_strip ;;
    *) strip=-Wl,--gc-sections ;;
esac
"${CC:-clang}" "${args[@]}" "$strip" -o "$out/probe"
emcc "${args[@]}" --no-entry -sMODULARIZE -sENVIRONMENT=web,node -sFILESYSTEM=0 \
  -sEXPORTED_FUNCTIONS=_take -sEXPORTED_RUNTIME_METHODS=HEAPU8 -o "$out/loom.mjs"
