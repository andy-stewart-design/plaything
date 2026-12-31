#!/bin/sh
set -eu
cd "$(dirname "$0")"
v=../../vendor/sloop3-fm1
pin=74f5a832059032be4c7ca046991bbf6dbd070312
if [ "$(git -C "$v" rev-parse HEAD)" != "$pin" ] || [ -n "$(git -C "$v" status --porcelain)" ]; then
  echo "Expected clean SLOOP 3 checkout at $pin" >&2
  exit 1
fi

# Use the browser build's math flags and ABI for both sides of the comparison.
case "$#" in
  0)
    out=assets/runtime.wasm
    exports='["_load","_note_on","_note_off","_cutoff","_brightness","_width","_tap","_render"]'
    . ./loom.sh
    tmp=$(mktemp -d)
    trap 'rm -rf "$tmp"' EXIT
    # Only the extracted LOOM voices need the base math headers.
    for voice in rayon knit; do
      emcc -O2 -std=gnu11 -ffp-contract=off -DPLAT_HOST -I"$base" -c "native/$voice.c" -o "$tmp/$voice.o"
    done
    set -- native/runtime.c "$v/engine/va.c" "$v/engine/common.c" "$tmp/rayon.o" "$tmp/knit.o"
    ;;
  2)
    [ "$1" = --reference ] || exit 2
    out=$2
    exports='["_init","_note_on","_note_off","_cutoff","_render"]'
    set -- reference/probe.c "$v/app/presets.c" "$v/app/preset_data.c" "$v/browser/jacquard.c" "$v/browser/modulation.c"
    for f in sound fx master common va drum drumkits fm lofi pd wheel noise voice trio phys fm6 fm6_patches sample grain slice slice_scan trackfx texture engines; do
      set -- "$@" "$v/engine/$f.c"
    done
    ;;
  *) echo 'usage: build.sh [--reference OUTPUT.wasm]' >&2; exit 2 ;;
esac
emcc -O2 -std=c11 -ffp-contract=off -DSLOOP_BROWSER -I"$v" "$@" \
  -sSTANDALONE_WASM=1 --no-entry -sFILESYSTEM=0 -sSUPPORT_LONGJMP=0 \
  -sINITIAL_MEMORY=1048576 -sALLOW_MEMORY_GROWTH=0 \
  -sEXPORTED_FUNCTIONS="$exports" \
  -lm -o "$out"
