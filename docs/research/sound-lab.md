# Can we play the references in real time?

[Research](README.md) · [Run Sound Lab](../../apps/sound-lab/README.md) · [Listening plan](sound-inventory.md)

**Yes, one instrument at a time on the test machine.** The [phase 1 app](../../apps/sound-lab/) produced nonzero audio from six presets each on Plaything / SLOOP 3 `74f5a83`, LOOM-8 `052be23` and PEAK `044211b`. These were live note commands, not playback of offline takes. Chromium was muted. We did not judge the sounds or test two simultaneous instruments.

## Block size affects the sound

The first LOOM host rendered 128 frames per call. It played, but didn't match the [offline reference](loom.md). LOOM's [native block](../../vendor/fm1-loom/app/app.h#L22-L24) is 256 frames. Some [returns](../../vendor/fm1-loom/app/dsp/fx.h#L46-L52) use the preceding block's sends. In particular the block lag contributes to Lush S pre-delay. Halving the block shortened that lag by 128 samples (~2.9 ms).

The [live host](../../apps/sound-lab/native/loom.c) now renders 256 frames, returning the two halves in successive browser callbacks. Input arriving between halves affects the next native render. That can add one quantum of latency, and a whole 256-frame render must fit in the refill callback. [PEAK](../../apps/sound-lab/native/peak.c) renders 128 frames directly.

**Measured:** 24/24 captures matched the corresponding native float output byte for byte in the [Node worklet test](../../apps/sound-lab/test/reference.test.mjs). Six presets per reference, each played with MIDI 60 and with 60/64/67 at velocity 100. Fresh instance, original processing, release and capture at the [LOOM](loom.md) and [PEAK](peak.md) probe boundaries. This compares processor output before the app's playback gain, not audio-device output. It doesn't cover every patch or arbitrary live event timing.

## Muted browser check

Production Vite build served from intercepted requests under a nested HTTPS path in headless Chromium 153.0.8010.12. A temporary harness loaded the worklet bytes via blob URLs, inspected output with an analyser and tested held keys, overlapping input, chords, blur, panic, switching, startup cancellation, processor failure and failed download/retry. No server or audio playback through speakers. Apple M5 Max, macOS 26.6.2, Node 24, Emscripten 7.0.5-git.

For a separate timing check the harness wrapped each real processor's `process()` with `Date.now()` and accumulated the differences. One held 60/64/67 chord per source, velocity 100, after 300 ms warmup. 4,096 callbacks per source × 128 frames at 44.1 kHz (~11.9 seconds). All 64-callback windows had nonzero finite RMS.

| Source    | Patch           | Sum of coarse callback times |
| --------- | --------------- | ---------------------------: |
| Plaything | ANALOG Supersaw |                       254 ms |
| LOOM-8    | Knit Dusty Pad  |                       257 ms |
| PEAK      | Super Wide      |                       389 ms |

The largest reported interval in this run was 1 ms against a 2.90 ms quantum. A preliminary run with the earlier 128-frame LOOM host saw one 6 ms interval; the cause wasn't isolated. Single-run millisecond wall-clock deltas are a **smoke check**, not a deadline guarantee. They exclude scheduling delays outside `process()`, module startup, preset replacement and device latency. Before relying on seamless A/B, test simultaneous sources, changes during playback, longer tails and slower devices. No production architecture change follows from this experiment; see [ADR 010](../decisions/010-extensible-synthesis-engines.md).
