# Sourced from packages/runtime by the WASM and offline reference builds.
loom=../../vendor/fm1-loom
base=$loom/base/include
if [ ! -f "$base/fastmath.h" ] ||
   [ "$(git -C "$loom" rev-parse HEAD)" != 052be23ee0eec5adaa0196c2691715b8cbaf1493 ] ||
   [ "$(git -C "$loom/base" rev-parse HEAD)" != 3d3fb891c18234ad376cbc5086ec130f2c811c25 ] ||
   [ -n "$(git -C "$loom" status --porcelain --ignore-submodules=none)" ]; then
  echo 'Need clean LOOM 052be23 including its pinned fm1-base 3d3fb89' >&2
  exit 1
fi
