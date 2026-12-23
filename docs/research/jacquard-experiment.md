# Jacquard inside SLOOP 3

[Research](README.md) · Standalone experiment · [Engine proposal](../decisions/010-extensible-synthesis-engines.md)

**The raw oscillator matched Loom. The complete instrument is an adaptation.** The distinction matters: an oscillator test can pass while a favorite pad moves differently, feeds a different reverb or has a different perceived level.

## What ran

The local `sloop3-poc` extended the [eight-track build](eight-track-experiment.md) with a fourteenth synth. The [original oscillator](https://github.com/charlesvestal/fm1-loom/blob/1e1f17d47823bc87426d99e4fcecba262779bdd7/app/dsp/synth.c#L521-L608) interpolates within and between frames. Scan picks the frame position, Bend warps phase, and Ripple applies phase modulation. The [nine banks](https://github.com/charlesvestal/fm1-loom/blob/1e1f17d47823bc87426d99e4fcecba262779bdd7/tools/gen_wavetables.py) are Shapes, Nasal, Grit, Vocal, Spiral, Fold, Octaves, Glass and Chirp. Each has eight 128-sample frames of signed bytes. No external or user wavetables are loaded.

- `native/loom/` holds the adapted oscillator, tables, filter primitives and portable math. `native/jacquard.c` integrates with SLOOP voice start, render, release and stealing. LP12, LP24, ladder or bypass are selectable per track and processed per voice. Continuous controls interpolate across 64-frame blocks; table and filter changes crossfade.
- `native/jacquard_presets.h` supplies 14 [adapted recipes](https://github.com/charlesvestal/fm1-loom/blob/1e1f17d47823bc87426d99e4fcecba262779bdd7/tools/presets/jacquard.py) at IDs 195–208 after ANALOG INIT (194). The catalog exports their default [modulation](modulation.md) and send levels. The normal WASM build needs no Loom checkout.
- SLOOP provides amp envelopes, gain, voice modes, chorus, delay and reverb. Tape is approximated with drive and chorus, drift with a triangle, and pitch gestures with SLOOP modulation. The port simplifies drive, caps high-cutoff ladder feedback and does not reproduce filter key tracking or Loom's full mixer.

## What to listen for

Choose **Try Jacquard** on a synth track and hold a chord. The local `compare.local/jacquard/index.html` pairs 14 Loom host renders with 14 POC WASM renders of the same audition phrases. The comparison attenuates the louder file to match full-phrase stereo RMS, including tails. It does not match perceptual loudness or guarantee identical note timing. The files are local listening aids, not Plaything assets.

| Patch                  | Comparison                                                                                                   |
| ---------------------- | ------------------------------------------------------------------------------------------------------------ |
| Vowel Pad              | Slow Scan LFO versus a fixed Scan. Turn reverb off to distinguish vowel movement from space.                 |
| Morph Pad              | Independent per-note sweeps of Scan and cutoff. Stagger the notes of a chord.                                |
| Wobble / Growl         | Quarter-note sine versus sixteenth-note saw. Growl also depends on ladder resonance and drive.               |
| Scan Pluck / Loop Scan | A fresh sweep on each strike versus a repeating envelope while held.                                         |
| Octave Pad             | Compare Loom Tape and Lush S to the approximation; don't diagnose this difference from the oscillator alone. |

## Measured results

| Comparison                                         | Result and scope                                                                                                                                                                      |
| -------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Original Loom oscillator vs extracted C primitives | All 9,216 table bytes matched; maximum difference **0** over 4,660,740 raw samples. No voice mixer, dynamic interpolation, envelopes or effects in this comparison.                   |
| Native POC adapter vs its WASM build               | 788 cases, maximum difference **0 PCM counts**. This compares two builds of the port, not complete Loom and SLOOP presets.                                                            |
| Regression against the prior eight-track build     | Replaying the original demo commands produced identical stereo PCM over 793,600 frames. All 32 TypeScript tests passed.                                                               |
| Eight Jacquard tracks in Chromium                  | Four notes and five simultaneous LFO targets per track, 32 voices. About 8.4% mean audio render budget, zero reported overruns over ~5 seconds. Coarse timer; not a device guarantee. |
| Gain at +2 dB master                               | Median one-second C4 RMS at velocity 100: −27.40 dBFS for Jacquard vs −28.07 for the 157 SLOOP sounds. The 14 Jacquard C4 and C-minor takes showed no limiter reduction.              |

## Reproduction and provenance

In the standalone POC, use Node 24, Python 3, clang and Emscripten with the read-only SLOOP checkout at `c49c4b9`. Run `pnpm firmware:build`, `pnpm test:native`, `pnpm test` and `pnpm levels`. The measured WASM was 369,390 bytes with fixed 1 MiB linear memory (SHA-256 `ff9b345957d1dc57bff9c1a2b5f4029b5eb2032543d87009e0f33a09a283b6b0`).

The independent reference check, `python3 scripts/test-jacquard.py /path/to/fm1-loom`, additionally needs Loom `1e1f17d` with its pinned `base` submodule. It compiles the original oscillator separately and regenerates the table bytes. The original full-patch comparison used Loom's [host render workflow](https://github.com/charlesvestal/fm1-loom/blob/1e1f17d47823bc87426d99e4fcecba262779bdd7/tools/render_presets.sh), not this raw check.

The port preserved MPL notices and license text alongside the GPL application. A move to the fork must include source, table provenance, recipes and notices, not just WASM. None of these POC paths are Plaything dependencies.
