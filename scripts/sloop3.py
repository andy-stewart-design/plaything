#!/usr/bin/env python3
# SPDX-License-Identifier: GPL-3.0-only
"""Package or verify the SLOOP 3 browser port, separately from the live SLOOP 2 assets."""
import argparse
import json
import os
from pathlib import Path
import sys
import tempfile

ROOT = Path(__file__).resolve().parent.parent
FORK = ROOT / 'vendor/sloop3-fm1'
TARGET = ROOT / 'packages/sloop/assets/sloop3'

# Use the same engine sources and compiler flags as the fork's native tests.
if not (FORK / 'browser/build.py').is_file():
    sys.exit('Missing SLOOP 3 browser port. Check out the pinned vendor/sloop3-fm1 submodule.')
sys.dont_write_bytecode = True
sys.path.insert(0, str(FORK))
from browser.build import BROWSER, WASM, build_native, run


def catalog():
    with tempfile.TemporaryDirectory() as temp:
        exporter = Path(temp) / 'export-presets'
        build_native(exporter, '-I', BROWSER, FORK / 'app/engdesc.c', ROOT / 'scripts/export-sloop3-presets.c')
        data = run(exporter, capture_output=True).stdout

    sounds = json.loads(data)
    engines = sounds['engines']
    presets = [p for engine in engines for p in engine['presets']]
    kits = sounds['kits']
    references = [(e['name'], p['name'], p['id']) for e in engines for p in e['presets'] if p.get('reference')]
    jacquard = [p for e in engines if e['name'] == 'JACQUARD' for p in e['presets']]
    if (len(engines) != 14 or len(presets) != 172 or len(kits) != 37 or
            references != [('ANALOG', 'INIT', 194)] or
            [p['id'] for p in jacquard] != list(range(195, 209)) or
            sorted(p['id'] for p in presets + kits) != list(range(209))):
        sys.exit('Unexpected SLOOP 3 catalog. Check the factory, reference and Jacquard IDs.')
    for p in presets + kits:
        if len(p['sends']) != 3 or not all(0 <= level <= 127 for level in p['sends']):
            sys.exit(f"Invalid sends for {p['name']}")
    voice_ranges = ((0, 3), (1, 32), (0, 127), (0, 1), (0, 2), (0, 127))
    for p in presets:
        voice = p.get('voice')
        if (not isinstance(voice, list) or len(voice) != len(voice_ranges) or
                not all(type(value) is int and low <= value <= high
                        for value, (low, high) in zip(voice, voice_ranges))):
            sys.exit(f"Invalid voice settings for {p['name']}")
    if [p['id'] for p in kits if 'patch' in p] != list(range(158, 190)):
        sys.exit('Unexpected SLOOP 3 synth kit IDs.')
    for p in kits:
        if 'patch' not in p:
            continue
        patch = p['patch']
        if (len(patch) != 356 or patch[1:4] != [0, 0, 0] or
                not all(type(byte) is int and 0 <= byte <= 255 for byte in patch)):
            sys.exit(f"Invalid packed drum patch for {p['name']}")
    for p in jacquard:
        targets = set()
        for route in p['routes']:
            if len(route) != 10 or route[0] not in range(1, 6) or route[0] in targets:
                sys.exit(f"Invalid Jacquard modulation route for {p['name']}")
            targets.add(route[0])
    return data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('command', choices=['sync', 'test'])
    args = parser.parse_args()
    if not WASM.is_file():
        sys.exit('Run pnpm firmware:sloop3:build first.')

    # Read the complete set and validate the catalog before touching installed assets.
    assets = {
        'sloop3.wasm': WASM.read_bytes(),
        'worklet.mjs': (BROWSER / 'worklet.mjs').read_bytes(),
        'CREDITS-SAMPLES.txt': (FORK / 'assets/CREDITS-SAMPLES.txt').read_bytes(),
        'LICENSE.txt': (FORK / 'LICENSE').read_bytes(),
        'LOOM-NOTICE.txt': (BROWSER / 'LOOM-NOTICE.txt').read_bytes(),
        'MPL-2.0.txt': (BROWSER / 'MPL-2.0.txt').read_bytes(),
        'factory.json': catalog(),
    }
    if args.command == 'sync':
        TARGET.mkdir(parents=True, exist_ok=True)
        for name, data in assets.items():
            (TARGET / name).write_bytes(data)
        print(f'Updated {TARGET.relative_to(ROOT)}/')
        return

    stale = [name for name, data in assets.items()
             if not (TARGET / name).is_file() or (TARGET / name).read_bytes() != data]
    if stale:
        sys.exit('Missing or stale: ' + ', '.join(stale) + '. Run pnpm firmware:sloop3:sync.')

    # The WASM compared to native C is byte-identical to the packaged one.
    run(sys.executable, BROWSER / 'test_native.py')
    run(sys.executable, BROWSER / 'test_jacquard.py')
    run('node', '--test', BROWSER / 'test_worklet.mjs', BROWSER / 'test_swap.mjs',
        env={**os.environ, 'SLOOP3_WASM': str(TARGET / 'sloop3.wasm'),
             'SLOOP3_WORKLET': str(TARGET / 'worklet.mjs')})


if __name__ == '__main__':
    main()
