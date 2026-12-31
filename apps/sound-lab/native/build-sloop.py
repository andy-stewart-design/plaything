#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
"""Use the pinned browser build inputs, substituting the lab adapter only."""
import json
import os
from pathlib import Path
import sys
import tempfile

HERE = Path(__file__).resolve().parent
sys.dont_write_bytecode = True
sys.path.insert(0, str(HERE.parents[2] / "vendor/sloop3-fm1/browser"))
import build

exports = build.EXPORTS + "control_min control_max control_value control_edit control_hz control_ms strip_filter".split()
with tempfile.TemporaryDirectory() as tmp:
    out = Path(tmp) / "sloop.wasm"
    build.sample_include(out.parent)
    build.run(os.environ.get("EMCC", "emcc"), *build.CFLAGS, "-I", tmp,
              *build.sources(), build.ROOT / "seq/seq.c", HERE / "sloop.c",
              "--no-entry", "-sSTANDALONE_WASM=1", "-sFILESYSTEM=0", "-sALLOW_MEMORY_GROWTH=0",
              "-sINITIAL_MEMORY=1048576", "-sSUPPORT_LONGJMP=0",
              "-sBINARYEN_EXTRA_PASSES=--remove-exports=__indirect_function_table",
              "-sEXPORTED_FUNCTIONS=" + json.dumps(["_" + e for e in exports]), "-lm", "-o", out)
    (HERE.parent / "assets/sloop.wasm").write_bytes(out.read_bytes())
