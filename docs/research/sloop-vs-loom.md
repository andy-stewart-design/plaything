# SLOOP 3 vs LOOM-8

[Research](README.md) · Source comparison · [Migration proposal](../decisions/009-sloop-3-migration.md)

**The decisive difference is how the sequencer represents a note, not the number of tracks.** Loom offers eight instrument tracks and expressive pattern transformations out of the box. SLOOP 3 can give two notes starting on the same step different release times. The [eight-track experiment](eight-track-experiment.md) showed that Plaything need not give up that representation to get eight tracks.

## Source inspection

These are firmware capabilities, not a list of features exposed by the TypeScript API.

|                  | SLOOP 3                                                                             | LOOM-8                                                                                                      |
| ---------------- | ----------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Tracks           | Four synths and drums in the sequencer; eight DSP strips                            | Eight assignable instrument tracks, plus control tracks                                                     |
| Voice allocation | 32 shared voices, eight extra fade tails                                            | 16 shared synth voices; up to three kit units with eight hit voices each                                    |
| Patterns         | 1–128 steps, 128 events total per pattern; a chord consumes one event per pitch     | Up to 256 steps; four pitches per melodic step; long patterns draw from shared storage                      |
| Timing           | 96 ticks per local step. Start, length, velocity and condition per event            | Melodic pitches on one step share length, offset, velocity and condition. Gates can overlap later steps     |
| Drums            | 16 lanes per kit. Hits can have different timing and conditions but share one clock | 11 pads per kit. Per-sound velocity, tuning, conditions and tricks are possible, not independent hit clocks |
| Sound library    | 13 synth engines, 157 factory synth presets and 37 kits in the browser catalog      | Nine synths plus sample, break, grain, kit and MIDI; 176 factory presets across instruments                 |
| Browser path     | Standalone WASM reactor and worklet in the fork                                     | Browser emulator and offline export; not the Plaything worklet protocol                                     |

Source: SLOOP [voice and mixer layout](https://github.com/isod89/sloop3-fm1/blob/c49c4b94cb1934c33ade4a68c4936be85817d72d/engine/engine.h#L7-L18), [sequencer limits](https://github.com/isod89/sloop3-fm1/blob/c49c4b94cb1934c33ade4a68c4936be85817d72d/seq/seq.h#L21-L74) and [event playback](https://github.com/isod89/sloop3-fm1/blob/c49c4b94cb1934c33ade4a68c4936be85817d72d/seq/seq.c#L643-L690); Loom [pattern storage](https://github.com/charlesvestal/fm1-loom/blob/1e1f17d47823bc87426d99e4fcecba262779bdd7/app/seq/pattern.h#L12-L185), [synth limits](https://github.com/charlesvestal/fm1-loom/blob/1e1f17d47823bc87426d99e4fcecba262779bdd7/app/dsp/synth.h#L18-L51), [kit allocation](https://github.com/charlesvestal/fm1-loom/blob/1e1f17d47823bc87426d99e4fcecba262779bdd7/app/engine.c#L81-L89) and [instrument list](https://github.com/charlesvestal/fm1-loom/blob/1e1f17d47823bc87426d99e4fcecba262779bdd7/README.md). A slot count is not a polyphony guarantee: patches can be mono, use unison or have their own resource limits.

## Why the representation matters

Play C and G together, let C ring for seven steps and release G after two. In SLOOP 3 those are two events at tick zero with lengths 672 and 192. In Loom a single chord step supplies one gate length. Playing more voices doesn't fix the shared gate; splitting the chord across tracks would spend an extra track.

Both engines have native clocks. Neither stock pattern switch is a complete, phase-preserving score replacement. [SLOOP's queue](https://github.com/isod89/sloop3-fm1/blob/c49c4b94cb1934c33ade4a68c4936be85817d72d/seq/seq.c#L832-L867) resets track origins. [Loom's scene switch](https://github.com/charlesvestal/fm1-loom/blob/1e1f17d47823bc87426d99e4fcecba262779bdd7/app/seq/seq.c#L2294-L2377) restarts changed patterns, even though live edits can resync against an existing origin. Restarting a grid is not the same as cutting every held note. The [timing experiment](../decisions/009-sloop-3-migration.md#replacing-a-playing-score) isolated those two concerns.

## What could cross the boundary?

- **Measured:** [Jacquard](jacquard-experiment.md) runs as a voice inside SLOOP. That demonstrates one port, not equivalence between the two mixers.
- **Untested reverse direction:** SLOOP's [synthesized drum model](https://github.com/isod89/sloop3-fm1/blob/c49c4b94cb1934c33ade4a68c4936be85817d72d/engine/drum.c) and [kit definitions](https://github.com/isod89/sloop3-fm1/blob/c49c4b94cb1934c33ade4a68c4936be85817d72d/engine/drumkits.c) could supply individual sounds to [Loom Drumline](https://github.com/charlesvestal/fm1-loom/blob/1e1f17d47823bc87426d99e4fcecba262779bdd7/app/dsp/drumline.h). Keeping all 16 lanes would favor a separate kit instrument. Choke, retrigger tails, kick routing and sampled kits are separate from generating one drum sound.
- **Licensing:** Both distribute GPL-3.0-only builds. Loom also has file-level MPL and third-party licenses. Check the [Loom provenance notes](https://github.com/charlesvestal/fm1-loom/blob/1e1f17d47823bc87426d99e4fcecba262779bdd7/LICENSING.md) and [SLOOP sample credits](https://github.com/isod89/sloop3-fm1/blob/c49c4b94cb1934c33ade4a68c4936be85817d72d/assets/CREDITS-SAMPLES.txt) before copying code or assets. Permission for a firmware release is not necessarily permission to redistribute its sample collection elsewhere.
