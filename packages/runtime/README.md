# @plaything/runtime

Private [runtime experiment](../../docs/runtime-plan.md), step 2. Two dry SLOOP ANALOG parts share one worklet, one WASM instance and one stereo mix. Not a public player, a Sound Lab option or a replacement for `@plaything/instrument`.

## Verify

From the repository root with Node 24 and the pinned pnpm:

```sh
pnpm --filter @plaything/runtime test      # checked-in WASM; no compiler or firmware needed
pnpm --filter @plaything/runtime wasm      # explicitly rebuild assets/runtime.wasm
pnpm --filter @plaything/runtime compare   # build a temporary original-engine probe and compare
```

The last two commands require the clean pinned SLOOP checkout and `emcc` on PATH. Neither runs during app builds. [Comparison results and limits](../../docs/research/integrated-runtime.md#step-2-two-analog-parts).

## Internal playback contract

Load [assets/worklet.mjs](assets/worklet.mjs) with its relative `renderer.mjs` import intact. Register once per 44,100 Hz context. Construct `plaything-runtime` with zero inputs, one output, `outputChannelCount: [2]` and `processorOptions: { module }` containing the compiled `assets/runtime.wasm` module. **Route through a low monitor gain**: no limiter, track strip, returns, matching or other playback gain. The original mono generator writes equally to both channels here.

Part 0 starts with `TRAP PLUCK`, part 1 with `WARM PAD`, both at generation 1. Example messages to the worklet port (or `Renderer.apply` offline):

```text
{ type: "on", part: 0, generation: 1, note: 60, velocity: 100 }
{ type: "on", part: 1, generation: 1, note: 60, velocity: 80 }
{ type: "cutoff", part: 0, generation: 1, value: 90 }
{ type: "off", part: 0, generation: 1, note: 60 }
{ type: "replace", part: 0, generation: 1, preset: "WARM PAD" }
```

- Use literal MIDI pitches 0–127, velocity 1–127, cutoff 0–127 and explicit note-off. Each part has one keyboard owner, eight voices and eight steal tails. The same pitch retriggers its voice, including during release. At capacity the oldest released voice goes first, then the oldest held voice; stolen voices fade over 96 frames.
- Notes and cutoff accept an optional absolute `frame` since startup. Round up to a 64-frame block boundary, FIFO within each boundary. Late or untimed commands target the next unrendered block. No sample-accurate message arrival guarantee. One 128-frame callback advances the timeline twice, not once per part. Global `{ type: "tempo", bpm: 120 }` sets 40–240 BPM for both parts; neither recipe uses tempo sync.
- Untimed `reset` restores the current preset, `retire` leaves an empty slot and `replace` loads either recipe. Each requires the current part and generation, advances that generation and cancels its queued commands. An invalid replacement changes nothing. No change can erase already-rendered samples in a partial block.
- The worklet replies to lifecycle changes and failures with `{ status, part, generation, frame }` (next unrendered frame). Use the new generation when addressing a reused slot. Stale, invalid and retired commands are rejected. Each part has its own 128-entry queue. When full, notes and cutoff changes report `full`; a release instead resets just that part and reports `overflow-reset` so no pending note is left stuck.
- The [offline comparison](reference/compare.mjs) calls `render(left, right, taps)` with caller-owned float buffers. Optional `taps` are two dry stereo pairs before summing. The mix uses 0.25 per part, even when solo. This leaves headroom but doesn't guarantee against clipping. No processed factory sound, mono modes, unison, glide or sequencing yet.

## Source and build record

The native adaptation and resulting WASM use SLOOP 3 `74f5a832059032be4c7ca046991bbf6dbd070312`, **GPL-3.0-only**. Retain the [license](../../vendor/sloop3-fm1/LICENSE), original source notices and matching source, changes and build instructions with any distribution. This private workspace is not a standalone source distribution.

- [native/runtime.c](native/runtime.c) includes [engine/sound.c](../../vendor/sloop3-fm1/engine/sound.c) for patch defaults/ranges, `seg_k`, `mix32` and `env_run`. The linker discards unused code. The runtime adapts the polyphonic note lifecycle, local stealing, block-rate sine LFO, envelope, velocity accent, filter modulation and gain from that file. Each part owns a `gb_track`, allocation age and bounded voices rather than a `gb_sound`, full registry or native mixer. The [TRAP PLUCK and WARM PAD rows](../../vendor/sloop3-fm1/app/preset_data.c#L19-L22) and [application rules](../../vendor/sloop3-fm1/app/presets.c#L40-L67) supply the fixed fixtures (gain 2.108 and 0.562 respectively, default trim 0 dB). Original sends are omitted. No generated preset bank or samples.
- [build.sh](build.sh) compiles unmodified [va.c](../../vendor/sloop3-fm1/engine/va.c) and [common.c](../../vendor/sloop3-fm1/engine/common.c) with the vendor headers. It pins the checkout and lists all sources and flags. Both builds use the browser's `-O2 -std=c11 -ffp-contract=off -DSLOOP_BROWSER` math configuration, standalone reactor, 1 MiB fixed memory and no filesystem. Measured with Emscripten 7.0.5-git. Reserved memory is not a per-part cost.
- [reference/probe.c](reference/probe.c) links the original engine, preset loader, bank and browser engine dependencies, including [Jacquard notices](../../vendor/sloop3-fm1/browser/LOOM-NOTICE.txt), **only** for comparison. It copies track 0 immediately after `snd_render_voices`, before calling `snd_mix` to advance the native block state. No processed output is compared. The reference WASM is temporary and never loaded by the worklet.
