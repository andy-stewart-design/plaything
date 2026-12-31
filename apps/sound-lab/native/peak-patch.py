#!/usr/bin/env python3
"""Add lab bypasses to temporary copies of PEAK 044211b, after modulation."""
from pathlib import Path
import sys


def patch(name, replacements):
    path = Path(sys.argv[1]) / name
    text = path.read_text()
    for old, new in replacements:
        if text.count(old) != 1:
            raise SystemExit(f"Unexpected PEAK source: {name}: {old}")
        text = text.replace(old, new)
    path.write_text(text)


flags = ('#include "fx.h"', 'extern int lab_peak_bypass[5];\n#include "fx.h"')
patch("engine.c", [
    flags,
    ("    {\n        float g = 1.0f + drv * drv * 14.0f",
     "    if (!lab_peak_bypass[0]) {\n        float g = 1.0f + drv * drv * 14.0f"),
    ("if (pd > 0.004f)", "if (!lab_peak_bypass[0] && pd > 0.004f)"),
])

# All routes ask awake() whether to run chorus, delay and reverb.
# Skip the processor without resetting its internal state.
patch("fx.c", [
    flags,
    ("if (g <= 0.0f)", "if (lab_peak_bypass[1] || g <= 0.0f)"),
    ("int awake(int k, float lev)\n{",
     "int awake(int k, float lev)\n{\n    if (lab_peak_bypass[2 + k]) return 0;"),
])
