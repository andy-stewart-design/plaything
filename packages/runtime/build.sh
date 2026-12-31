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
  0|2)
    if [ "$#" -eq 2 ] && [ "$1" = --reference ]; then
      out=$2
      exports='["_init","_init_bank","_tempo","_note_on","_note_off","_cutoff","_render"]'
      set -- reference/probe.c "$v/app/presets.c" "$v/app/preset_data.c" "$v/browser/jacquard.c" "$v/browser/modulation.c"
      for f in sound fx master common va drum drumkits fm lofi pd wheel noise voice trio phys fm6 fm6_patches sample grain slice slice_scan trackfx texture engines; do
        set -- "$@" "$v/engine/$f.c"
      done
    else
      define=
      if [ "$#" -eq 2 ]; then
        [ "$1" = --full-diagnostic ] || { echo "invalid option: $1" >&2; exit 2; }
        out=$2; define=-DFULL_DIAGNOSTIC
      else
        out=assets/runtime.wasm
      fi
      exports='["_load","_load_analog","_analog_voice","_analog_param","_analog_param_min","_analog_param_max","_note_on","_note_off","_cutoff","_brightness","_width","_tap","_render","_full_init","_full_voice_bus","_full_render","_full_limiter","_full_mix","_full_filter","_full_sends","_full_panic"]'
      if [ -n "$define" ]; then exports=$(printf '%s' "$exports" | sed 's/]$/,"_full_diagnostic_taps"]/'); fi
      . ./loom.sh
      tmp=$(mktemp -d)
      trap 'rm -rf "$tmp"' EXIT
      # Only the extracted LOOM voices need the base math headers.
      for voice in rayon knit; do
        emcc -O2 -std=gnu11 -ffp-contract=off -DPLAT_HOST -I"$base" -c "native/$voice.c" -o "$tmp/$voice.o"
      done
      set -- native/runtime.c "$v/engine/va.c" "$v/engine/common.c" "$v/engine/fx.c" "$v/engine/master.c" "$v/engine/trackfx.c" "$v/engine/texture.c" "$v/engine/drum.c" "$v/engine/drumkits.c" "$v/engine/sample.c" "$tmp/rayon.o" "$tmp/knit.o"
    fi
    ;;
  *) echo 'usage: build.sh [--reference OUTPUT.wasm | --full-diagnostic OUTPUT.wasm]' >&2; exit 2 ;;
esac
emcc ${define:-} -O2 -std=c11 -ffp-contract=off -DSLOOP_BROWSER -I"$v" "$@" \
  -sSTANDALONE_WASM=1 --no-entry -sFILESYSTEM=0 -sSUPPORT_LONGJMP=0 \
  -sINITIAL_MEMORY=1048576 -sALLOW_MEMORY_GROWTH=0 \
  -sEXPORTED_FUNCTIONS="$exports" \
  -lm -o "$out"
