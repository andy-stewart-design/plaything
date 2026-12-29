# Plaything Sound Lab

Browse, compare and curate **551 playable synth presets**: 158 from SLOOP 3, 138 media-independent LOOM-8 sounds and 255 from PEAK, including both INIT entries. Jacquard is represented only by the LOOM originals. Kits and the 38 LOOM presets that need sample media aren't in this bank. This is a research app, not another backend for `@plaything/instrument`.

## Try it

From the repository root with Node 24 and workspace dependencies installed:

```sh
pnpm --filter sound-lab dev
```

Use localhost or HTTPS with AudioWorklet and WebAssembly. Normal use and builds need no vendor checkout or firmware compiler.

1. Click **Start audio**. A starts on LOOM **dirty reese**, B on PEAK **REESE**. Lower the octave twice for bass. Hold a key, then press **1** or **2** to switch the monitored slot without retriggering. Both slots keep playing, including release tails.
2. Choose the slot you want to replace. Click a result or use **Prev** / **Next**. That slot starts the new sound with any held pitches and their original velocities; the other slot is untouched. Search by name, role, source, engine or notes. Enter loads the first result. Filters combine.
3. **Matched** starts on. Compare with **Raw** at a low listening level: PEAK Reese, for example, gets considerably louder. Raw retains factory effects and removes all [matching corrections](CALIBRATION.md). Use **Fine trim** in Matched mode to fix remaining differences by ear. This adjustment follows the preset, not the slot.
4. Play white keys with **A S D F G H J K**, black keys with **W E T Y U**, or use touch or mouse. **Hold C major** sends three notes. Octave and velocity apply to new on-screen and computer-keyboard attacks. Typing in form fields won't play notes.
5. Optional **Connect MIDI** requests input access. Connected devices use their own pitches and velocities. Note-off, sustain, all notes off and hotplug are supported. No MIDI output, clock, recording or SysEx. **Esc** cuts both slots; **Stop audio** closes the session and disconnects MIDI.
6. Star a sound, write notes, or type a new or existing collection name and press **Add**. Use the library filter to revisit those sounds. Removing the last member removes the collection. The library and manual trims are local to this browser and origin (`sound-lab:library:v1`), not synced. Clearing site data removes them. Slot choices and listening level reset on reload.

## How it runs

- The lab creates one 44.1 kHz context, compiles three modules and starts two independent [processors](assets/reference.mjs). They receive the same note events; the [monitor](src/audio.ts) fades between their stereo outputs. Messages are not guaranteed to land on the same sample. Loading a different preset replaces only its instance, not the other slot's clock or DSP.
- SLOOP uses the [packaged renderer](../../packages/instrument/assets/worklet.mjs) directly, with track 1 and master 1, so the comparison gain is **after** its limiter. This is a deliberate internal dependency of this lab, not a public API. [Phase 1](../../docs/research/sound-lab.md) used `Plaything.create()`, which owns its context and destination.
- LOOM and PEAK use [independent C hosts](native/). LOOM renders its native 256 frames across two 128-frame browser quanta. PEAK runs its eight-voice configuration serially and disables arp latch so key-up releases the sound. The [sound inventory](../../docs/research/sound-inventory.md) describes the differences to listen for.

## Verify and rebuild

```sh
pnpm --filter sound-lab test
pnpm --filter sound-lab build
```

The [processor tests](test/reference.test.mjs) exercise the actual lab renderer with a stub Node message port. For optional byte comparisons and catalog regeneration, compile the [LOOM](../../docs/research/loom.md) and [PEAK](../../docs/research/peak.md) research probes, then set absolute paths to the **native executables**:

```sh
export LOOM_PROBE=/path/to/loom/probe PEAK_PROBE=/path/to/peak/probe
pnpm --filter sound-lab test
pnpm --filter sound-lab catalog
pnpm --filter sound-lab calibrate
```

[Catalog generation](scripts/catalog.mjs) uses native preset IDs, not display numbers. SLOOP roles are assigned by hand; LOOM and PEAK loader categories are grouped for browsing. Treat roles as starting points, not evidence of synthesis equivalence. Regenerate catalog before calibration after a bank change. Review any native ID reassignment before using existing libraries.

For native changes only, use Bash, Python 3 and Emscripten with its Binaryen tools. From the root on a fresh checkout:

```sh
git submodule update --init vendor/fm1-loom vendor/peak-fm1
git -C vendor/fm1-loom submodule update --init base
git -C vendor/peak-fm1 submodule update --init fm1-base
pnpm --filter sound-lab references:build
```

Or set `LOOM_INCLUDE` and `PEAK_INCLUDE` to the `include/` directories from their respective pinned `fm1-base` revisions. They are **not** interchangeable. The scripts regenerate `assets/loom.wasm` and `assets/peak.wasm` only. Keep these files, the vendor pins, [sound IDs](assets/catalog.json) and [notices](public/NOTICES.txt) in sync. Normal builds never rebuild firmware.

## Distribution

Local research only for now. The Vite build includes [firmware credits](public/NOTICES.txt) and the four instrument notices, not a source archive. Before sharing binaries, supply version-matched source alongside them, including the pinned firmware and base headers, generator inputs, [empty LOOM sample metadata](../../docs/research/loom/samples.h), lab hosts and build scripts. The linked LOOM module is GPL-3.0-only even without the sample bank; see its [licensing inventory](../../vendor/fm1-loom/LICENSING.md). PEAK is MPL-2.0. Retain the covered source, licenses and attribution; verify provenance before distribution.
