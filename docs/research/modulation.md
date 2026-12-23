# Modulation: what moves a parameter, and when?

[Research](README.md) · [Jacquard experiment](jacquard-experiment.md) · [Parameter-value proposal](../decisions/012-modulation-as-parameter-values.md)

A static value answers “where is the knob?” A signal also answers “which clock or note moves it?” That distinction matters when a player holds C, adds G later and changes the tempo.

## Source inspection

- [SLOOP 3](https://github.com/isod89/sloop3-fm1/blob/c49c4b94cb1934c33ade4a68c4936be85817d72d/engine/engine.h#L59-L99) has a track LFO with multiple destinations, including pitch, filter, shape and amplitude. Several knobs can move, but those depths use one oscillator. Engine support for the modulation inputs varies.
- [Loom](https://github.com/charlesvestal/fm1-loom/blob/1e1f17d47823bc87426d99e4fcecba262779bdd7/docs/MANUAL.md#L458-L490) has one track LFO with selectable behavior and target, an amp envelope, a separate filter envelope and two assignable modulation envelopes. The second LFO **page** isn't a second oscillator. A [shared LFO](https://github.com/charlesvestal/fm1-loom/blob/1e1f17d47823bc87426d99e4fcecba262779bdd7/docs/MANUAL.md#L1219-L1224) can move one target across selected tracks.
- Of [14 Jacquard recipes](https://github.com/charlesvestal/fm1-loom/blob/1e1f17d47823bc87426d99e4fcecba262779bdd7/tools/presets/jacquard.py), all specify a filter and 11 specify sends. Wobble moves Scan, not cutoff. Morph Pad gives Scan and cutoff separate envelopes. Porting just the oscillator would lose both gestures.

## Observed in the POC

This runs against the standalone `src/sloop.ts`, **not** Plaything's current package:

```ts
import { Sloop, envelope, sine, triangle } from "./src/sloop.ts";

const pad = new Sloop().track(1);
pad.engine("jacquard");
pad.preset("Vowel Pad");

const sweep = sine().slow(4);
pad.scan(sweep.range(20, 100));
pad.cutoff(sweep.range(110, 40));
pad.resonance(triangle().hz(0.3).range(5, 45));
pad.set("bend", envelope({ attack: 0.2, decay: 1, sustain: 0.4 }).range(0, 55));
```

The first two signals follow the same clock in opposite directions. Sharing here means **equal phase from equal timing**, not a mutable oscillator object or a guarantee that the engine evaluates it only once. Each new note gets its own Bend envelope. A later note doesn't restart the first note's attack.

| Source        | Timing in the experiment                                                                                                                                                                                     |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Number        | Replaces the signal. Even `pad.cutoff(pad.get("cutoff"))` removes motion. `get` returns the static base; `modulation` returns a description, not the instantaneous output.                                   |
| Bar LFO       | `slow(4)` means four 4/4 bars per cycle, not four cycles per bar. Follows the native clock and tempo, restarts on Play and continues at the current tempo for stopped auditions.                             |
| Hz LFO        | Cycles per second of rendered audio, independent of tempo and transport restart. Equal frequencies use a common time origin.                                                                                 |
| Note envelope | Per-voice attack, decay, sustain and release. Loop repeats attack, decay to sustain, and release without a sustain hold. Note-off releases from the current value. The amp envelope still limits audibility. |

**Limits:** One source each for Scan, Bend, Ripple, Cut and Res on Jacquard, not an unbounded modulation graph. Sine, triangle, falling saw and square support 0.01–32 bars per cycle or Hz. Range endpoints are absolute 0–127 integers and can be reversed. Envelope times are 0–10 seconds; sustain is 0–1. Loading or resetting a preset restores its routes. Other synth engines still accept only numbers for their controls.

`src/signal.ts` converts the description to plain data. `native/modulation.c` evaluates it on the audio thread once per 64 frames. The voice interpolates controls inside the block. Tests covered tempo changes, independent note releases, looping, canceling motion and five simultaneous destinations. They did not test a queued whole-score replacement.

## What remains open

A **lock** sets a value at a step. An **automation lane** follows a passage, not a note. A [pattern generator](../decisions/008-continuous-pattern-generation.md) produces future events. None needs to run a JavaScript callback on every LFO tick. Before combining them, decide which source wins on a manual edit or lock, how a rate change affects phase, and whether a note already ringing should keep its old envelope on a score swap.
