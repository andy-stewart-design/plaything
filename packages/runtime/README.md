# @plaything/runtime

Private [runtime experiment](../../docs/runtime-plan.md), step 1. One dry SLOOP ANALOG `TRAP PLUCK` part. Not a public player, a Sound Lab option or a replacement for `@plaything/instrument`.

## Verify

From the repository root with Node 24 and the pinned pnpm:

```sh
pnpm --filter @plaything/runtime test      # checked-in WASM; no compiler or firmware needed
pnpm --filter @plaything/runtime wasm      # explicitly rebuild assets/runtime.wasm
pnpm --filter @plaything/runtime compare   # build a temporary original-engine probe and compare
```

The last two commands require the clean pinned SLOOP checkout and `emcc` on PATH. Neither runs during app builds. [Comparison results and limits](../../docs/research/integrated-runtime.md#step-1-dry-analog-comparison).

## Internal playback contract

Load [assets/worklet.mjs](assets/worklet.mjs) with its relative `renderer.mjs` import intact. Register once per 44,100 Hz context. Construct `plaything-runtime` with zero inputs, one output, `outputChannelCount: [2]` and `processorOptions: { module }` containing the compiled `assets/runtime.wasm` module. **Route through a low monitor gain**: no limiter, track strip, returns, matching or other playback gain. The original mono generator writes equally to both channels here.

Send `{ type: "on", note, velocity }`, `{ type: "off", note }`, `{ type: "cutoff", value }` or `{ type: "reset" }`. Notes are literal MIDI pitches 0–127, velocity 1–127, cutoff 0–127. Use explicit note-off, not zero velocity. One keyboard owner, eight voices; the same pitch retriggers its existing voice, even during release. Additional pitches are ignored when full. No stealing, unison, glide, other presets, sequencer or event timestamps yet. Reset clears voices, restores the recipe and drops buffered audio. Other messages affect the next unrendered 64-frame block. A 128-frame worklet callback renders two blocks. The [offline comparison](reference/compare.mjs) uses the same renderer without Web Audio.

## Source and build record

The native adaptation and resulting WASM use SLOOP 3 `74f5a832059032be4c7ca046991bbf6dbd070312`, **GPL-3.0-only**. Retain the [license](../../vendor/sloop3-fm1/LICENSE), original source notices and matching source, changes and build instructions with any distribution. This private workspace is not a standalone source distribution.

- [native/runtime.c](native/runtime.c) includes [engine/sound.c](../../vendor/sloop3-fm1/engine/sound.c) for patch defaults/ranges, `seg_k`, `mix32` and `env_run`. The linker discards unused code. The runtime adapts the polyphonic note lifecycle and per-block envelope, velocity accent, filter modulation and gain from that file, using one `gb_track` and bounded voices rather than a `gb_sound`, full registry or native mixer. The [TRAP PLUCK row](../../vendor/sloop3-fm1/app/preset_data.c#L19) and [application rules](../../vendor/sloop3-fm1/app/presets.c#L40-L67) supply the fixed fixture, including gain 2.108 and default trim 0 dB. Its original sends are omitted. No generated preset bank or samples.
- [build.sh](build.sh) compiles unmodified [va.c](../../vendor/sloop3-fm1/engine/va.c) and [common.c](../../vendor/sloop3-fm1/engine/common.c) with the vendor headers. It pins the checkout and lists all sources and flags. Both builds use the browser's `-O2 -std=c11 -ffp-contract=off -DSLOOP_BROWSER` math configuration, standalone reactor, 1 MiB fixed memory and no filesystem. Measured with Emscripten 7.0.5-git. Reserved memory is not a per-part cost.
- [reference/probe.c](reference/probe.c) links the original engine, preset loader, bank and browser engine dependencies, including [Jacquard notices](../../vendor/sloop3-fm1/browser/LOOM-NOTICE.txt), **only** for comparison. It copies track 0 immediately after `snd_render_voices`, before calling `snd_mix` to advance the native block state. No processed output is compared. The reference WASM is temporary and never loaded by the worklet.
