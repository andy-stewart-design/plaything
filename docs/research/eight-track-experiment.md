# Eight tracks in one SLOOP 3 instance

[Research](README.md) · Standalone experiment · [Track-layout proposal](../decisions/011-eight-assignable-tracks.md)

**Result:** All eight tracks could play synths, kits or a mixture, with independent clocks. No second DSP, JavaScript scheduler or larger voice pool was needed. This was the pre-Jacquard build of `sloop3-poc`, not Plaything's packaged firmware.

## What changed

The [DSP already had eight strips](https://github.com/isod89/sloop3-fm1/blob/c49c4b94cb1934c33ade4a68c4936be85817d72d/engine/engine.h#L7-L18). The [native sequencer](https://github.com/isod89/sloop3-fm1/blob/c49c4b94cb1934c33ade4a68c4936be85817d72d/seq/seq.h#L21-L28) allocated five tracks and the [preset loader](https://github.com/isod89/sloop3-fm1/blob/c49c4b94cb1934c33ade4a68c4936be85817d72d/app/presets.c#L42-L62) refused to cross the drum/synth boundary. The POC's `scripts/build.py` copied firmware sources to a temporary directory, raised `SEQ_NTRK` to eight and removed that guard there. Native tests and WASM used the same overlay.

The browser adapter also had to change. It validates events against the current instrument, routes live hits by track and lane, and reports eight playheads. On startup the preset must arrive **before** pattern data: changing kind clears the old pattern. Otherwise a synth note could be interpreted as a drum lane, or a newly uploaded pattern could be erased.

Switching kind cleared only that slot's voices and events, including hidden steps. The sequence handle, clock phase, length, division, level, pan and mute survived. Same-kind preset changes kept the events. Each kit's 16 pads still share a clock. The editor confirmed destructive switches and routed shortcuts to the selected or most recently selected available kit.

## Measured

Chromium AudioWorklet, 44.1 kHz, 64-frame firmware blocks. The first three runs covered about eight bars at 108 BPM. The stress runs triggered four simultaneous notes or hits per track for about 5.5 seconds. The synth stress case used ANALOG INIT, not the most expensive patch on every strip.

| Workload                              | Mean render budget | Peak reported voices | Reported overruns |
| ------------------------------------- | -----------------: | -------------------: | ----------------: |
| Original five-track build, five parts |               1.1% |                   10 |                 0 |
| Eight-track build, same five parts    |               1.1% |                   10 |                 0 |
| Seven synths and 909 drums            |               1.8% |                   15 |                 0 |
| Eight synths                          |               8.0% |                   32 |                 0 |
| Eight kits                            |               5.9% |                   32 |                 0 |

These are local estimates from a coarse millisecond clock, not system CPU or proof of glitch-free playback. The meter groups short renders and excludes ambiguous overrun timings. Thirty-two voices are **shared**; a full pool can steal notes even with ample CPU headroom.

- Replaying the five-part commands offline produced identical stereo samples on both builds. The eight-part arrangement added Soft Pad, Muted Gtr and Glass Bell and rebalanced the mix.
- 773 native/WASM cases passed with zero PCM difference, including multiple kits, hat choking, reassignment and independent clocks. All 26 TypeScript tests passed at this point.
- WASM grew from 351,354 to 352,454 bytes. Linear memory stayed fixed at 1 MiB. This does not measure the cost of a pending complete score.

## Repeating the comparison

The local POC saved the original and experimental builds under `compare.local/five/` and `compare.local/eight/`, each with a built `site/` and `source.tar.gz`. The two demo buttons in the newer app compare **arrangements on one engine**, not binaries. Use the saved builds for a binary comparison.

Before migrating, test [bar-aligned replacement](../decisions/006-pattern-buffering.md) with eight active slots, changes of instrument kind and long releases. Immediate POC edits did not establish those semantics.
