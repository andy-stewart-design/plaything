# @plaything/runtime

Private [runtime experiment](../../docs/runtime-plan.md). The default two dry SLOOP ANALOG parts and one LOOM Rayon part share one worklet, one WASM instance and one stereo mix. Available in [Sound Lab Runtime A/B](../../apps/sound-lab/README.md#runtime-ab), not a public player or replacement for `@plaything/instrument`. The [ANALOG milestone](../../docs/analog-plan.md#completion-checklist) adds a captured bank and single-part Dry and Full comparisons for all 22 factory presets plus browser `INIT`.

## Verify

From the repository root with Node 24 and the pinned pnpm:

```sh
pnpm --filter @plaything/runtime test      # checked-in WASM; no compiler or firmware needed
pnpm --filter @plaything/runtime wasm      # explicitly rebuild assets/runtime.wasm
pnpm --filter @plaything/runtime compare   # build temporary original-engine probes and compare
```

The last two commands require clean pinned SLOOP and LOOM checkouts (including `vendor/fm1-loom/base`) and `emcc` on PATH. Comparison also needs Bash and Python 3 for LOOM's generated headers. Neither runs during app builds. [ANALOG comparison results and limits](../../docs/research/integrated-runtime.md#analog-phases-a-and-b).

The longer reference audit is explicit. From the repository root, build the temporary diagnostic reactor, regenerate the captured header, and check gain and native PCM against the shipped reference:

```sh
scratch=$(mktemp -d)
python3 -B packages/runtime/reference/build-full.py "$scratch/sloop.wasm"
fnm exec --using=24 node packages/runtime/reference/bank.mjs "$scratch/sloop.wasm"
fnm exec --using=24 node packages/runtime/reference/browser-full.mjs "$scratch/sloop.wasm"
```

`bank.mjs` writes `native/va-bank.h`; a rebuild at the same pin should leave that header unchanged. The regular `compare` command includes the Full PCM endpoint. To inspect pre-strip and post-track taps too, build the diagnostic runtime and compare it with the browser diagnostic above:

```sh
sh packages/runtime/build.sh --full-diagnostic "$scratch/runtime.wasm"
fnm exec --using=24 node packages/runtime/reference/full-compare.mjs "$scratch/sloop.wasm" "$scratch/runtime.wasm"
# Check all 23 factory/reference entries against both shipped lab references, plus stage taps:
fnm exec --using=24 node packages/runtime/reference/full-compare.mjs --bank "$scratch/sloop.wasm" "$scratch/runtime.wasm"
```

## Internal playback contract

Load [assets/worklet.mjs](assets/worklet.mjs) with its relative `renderer.mjs` import intact. Register once per 44,100 Hz context. Construct `plaything-runtime` with zero inputs, one output, `outputChannelCount: [2]` and `processorOptions: { module }` containing the compiled `assets/runtime.wasm` module. **Route through a low monitor gain**: no limiter, track strip, returns, matching or other playback gain. All three dry fixtures are centered mono sounds.

Part 0 starts with `TRAP PLUCK`, part 1 with `WARM PAD`, part 2 with `rayon`, all at generation 1. Example messages to the worklet port (or `Renderer.apply` offline):

```text
{ type: "on", part: 0, generation: 1, note: 60, velocity: 100 }
{ type: "on", part: 1, generation: 1, note: 60, velocity: 80 }
{ type: "on", part: 2, generation: 1, note: 67, velocity: 100 }
{ type: "cutoff", part: 0, generation: 1, value: 90 }
{ type: "brightness", part: 2, generation: 1, value: 97 }
{ type: "off", part: 0, generation: 1, note: 60 }
{ type: "replace", part: 0, generation: 1, preset: "WARM PAD" }
```

- Use literal MIDI pitches 0–127, velocity 1–127, explicit note-off and native control values 0–127. ANALOG accepts `cutoff`, Rayon accepts `brightness`. The wrong control for a part reports `invalid`.
- Each part has one keyboard owner. ANALOG reserves up to 32 voices and eight 96-frame steal tails; the factory poly limit is eight. It preserves mono priority and key fallback, same-pitch poly retriggering and glide. Edited legato and unison (2–8 copies) are supported; the extra copies use the original phase spread and equal-power output gain. Rayon releases that pitch and starts a new voice. Both prefer older, released voices at capacity. **Rayon replaces a stolen voice immediately** instead of using LOOM's delayed start and steal fade; this may click under pressure.
- Notes and live controls accept an optional absolute `frame` since startup. Round up to a 64-frame block boundary, FIFO within each boundary. Late or untimed commands target the next unrendered block. No sample-accurate message arrival guarantee. One 128-frame callback advances the timeline twice, not once per part. Global `{ type: "tempo", bpm: 120 }` sets 40–240 BPM for the shared clock; no current recipe uses tempo sync.
- Replace any slot with `dusty pad` for LOOM Knit. Use `width` (0–127, default 100). [knit.c](native/knit.c) adapts four saws per note, six voices, LP24 and the free filter LFO from LOOM `052be23` without Tape or sends. [Shared voice math](native/loom_dsp.h) also serves Rayon. Retain the [NuSaw MIT notice](../../vendor/fm1-loom/LICENSING.md#L122-L144).
- Untimed `reset` restores the current preset, `retire` leaves an empty slot and `replace` loads a named fixture, including across engines. Offline callers can also replace with `{ type: "replace", part: 0, generation: 1, engine: "analog", preset: 194 }` (browser `INIT` at this pin). The qualified numeric ID is a SLOOP source ID, not a slot or a legacy recipe index. All captured factory/reference entries can load by ID. The three-part Lab Dry menu retains the original four named fixtures; the one-part comparison offers the entire ANALOG bank. Each lifecycle change requires the current part and generation, advances that generation and cancels its queued commands. An invalid replacement changes nothing. No change can erase already-rendered samples in a partial block.
- The worklet replies to lifecycle changes and failures with `{ status, part, generation, frame }` (next unrendered frame). Use the new generation when addressing a reused slot. Stale, invalid and retired commands are rejected. Each part has its own 128-entry queue. When full, notes and control changes report `full`; a release instead resets just that part and reports `overflow-reset` so no pending note is left stuck.
- The [offline comparison](reference/compare.mjs) calls `render(left, right, taps)` with caller-owned float buffers. Optional `taps` are three unscaled dry stereo pairs before summing. The dry mix uses 0.25 per part and the lab applies the same attenuation when monitoring raw solos. This leaves headroom but doesn't guarantee against clipping. This coefficient does not belong in a native full-path comparison. This three-part mix is Dry only, with its existing small set of exposed edits. There is no sequencer.

## Full comparison internals

A fresh instance runs one ANALOG part and one native rack. The runtime allocator supplies the pre-strip bus and the rack owns track control and smoothing. `snd_mix` advances the native clock and controls exactly once per block. Its output is converted from native 24-bit PCM without the Dry coefficient. The experimental build links the pinned `fx.c`, `master.c`, `trackfx.c`, `texture.c` and their initialization dependencies (`drum.c`, `drumkits.c`, `sample.c`); it does not load a sample bank or run the browser host, sequencer or original allocator in B. Native mixer statics are explicitly confined to one rack per instance. Full uses a fresh comparison on restart, not a hot-swapped rack. Optional stage taps compile out of the shipped asset.

### Editable ANALOG ABI

`analog_param(part, nativeId, value)` applies a native direct edit; bounds come from `analog_param_min` / `analog_param_max` (`-32768` for unsupported IDs). `analog_voice(part, mode, voices, glide, glideMode, priority, detune)` applies voice settings as a unit. Mode and effective unison-count changes cut that owner’s voices and steal tails without clearing shared returns; a poly-limit change governs future allocation. `full_mix`, `full_filter` and `full_sends` smooth track level/pan, DJ filter and returns. The native DSP path uses the original slicer, distortion and insert implementations. The worklet’s grouped UI IDs and bypass preferences live in Sound Lab, not in the runtime or a preset format.

## Source and build record

The native adaptation and resulting WASM use SLOOP 3 `74f5a832059032be4c7ca046991bbf6dbd070312`, **GPL-3.0-only**. Retain the [license](../../vendor/sloop3-fm1/LICENSE), original source notices and matching source, changes and build instructions with any distribution. This private workspace is not a standalone source distribution.

- [native/runtime.c](native/runtime.c) includes [engine/sound.c](../../vendor/sloop3-fm1/engine/sound.c) for patch defaults/ranges, `seg_k`, `mix32` and `env_run`. The linker discards unused code. The runtime adapts the mono/poly note lifecycle, local stealing, glide, envelope and native modulation paths, velocity accent and gain from that file. Each ANALOG part owns a `gb_track`, allocation age and bounded voices rather than a `gb_sound`, full registry or native mixer. The [generated bank](native/va-bank.h) captures the 22 ANALOG factory presets compiled through the pinned [loader](../../vendor/sloop3-fm1/app/presets.c#L40-L73) plus browser `INIT`, with binary32 values and native IDs. Send targets are captured, not applied in Dry. No samples or full app registry are linked into the integrated runtime.
- [build.sh](build.sh) compiles unmodified [va.c](../../vendor/sloop3-fm1/engine/va.c) and [common.c](../../vendor/sloop3-fm1/engine/common.c) with the vendor headers. It pins the checkout and lists all sources and flags. Both SLOOP compilations use the browser's `-O2 -std=c11 -ffp-contract=off -DSLOOP_BROWSER` math configuration, standalone reactor, 1 MiB fixed memory and no filesystem. Measured with Emscripten 7.0.5-git. Reserved memory is not a per-part cost.
- [reference/probe.c](reference/probe.c) links the original engine, preset loader, bank and browser engine dependencies, including [Jacquard notices](../../vendor/sloop3-fm1/browser/LOOM-NOTICE.txt), **only** for comparison. It copies track 0 immediately after `snd_render_voices`, before calling `snd_mix` to advance the native block state. No processed output is compared. The offline comparison builds a temporary probe. The lab also builds this reference separately for the A side of Runtime A/B; it is never linked into the experimental runtime.

### LOOM inputs

[LOOM-8 `052be23`](../../vendor/fm1-loom/LICENSING.md) and [fm1-base `3d3fb89`](../../vendor/fm1-loom/base/LICENSING.md), Copyright (C) 2026 Charles Vestal. The extracted files retain [MPL-2.0](../../vendor/fm1-loom/LICENSE) coverage. Include matching modified source and notices when distributing the combined GPL-3.0-only build. [loom.sh](loom.sh) verifies both pins.

- [rayon_fm.h](native/rayon_fm.h) adapts [the two-operator FM path](../../vendor/fm1-loom/app/dsp/synth.c#L607-L747), including phase stepping, polynomial sine, feedback, ratio mapping, velocity/key sensitivity, index fall and tine decay. [rayon.h](native/rayon.h) contains the owned state and no vendor includes. Only [rayon.c](native/rayon.c) is compiled with the base [fastmath.h](../../vendor/fm1-loom/base/include/fastmath.h), `-DPLAT_HOST -O2 -std=gnu11 -ffp-contract=off`.
- The [factory recipe](../../vendor/fm1-loom/tools/presets/rayon.py#L19-L22) supplies bright/ratio/edge/tine 58/0/0/70, fall/floor/key scale 62/30/50, volume 87, amp 0/94/0/70 and key-tracked LP12. [Voice preparation](../../vendor/fm1-loom/app/dsp/synth.c#L5128-L5300) runs in 64-frame chunks. Amplitude and gain ramps use [16-frame steps](../../vendor/fm1-loom/app/dsp/synth.c#L5335-L5401). No active filter-envelope depth, LFO, modulation envelopes or inserts on this patch. The dry version omits the return send. No Stack, Layer or imported LOOM project runtime.
- Only [the original-engine probes](reference/build-rayon.sh) include the original synth and its other dependencies. The script generates preset and wavetable headers in a temporary directory and uses empty sample metadata. [rayon-dry.c](reference/rayon-dry.c) supplies the original voice tap to both [live](reference/rayon-live.c) and offline references. [rayon-probe.c](reference/rayon-probe.c) compares the original and extracted generators at identical prepared inputs, then provides an unbussed dry reference using the decoded preset. [The driver](reference/rayon-compare.mjs) compares that reference against the actual packaged WASM.
