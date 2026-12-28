# Plaything architecture

Plaything is a programmable music environment for the browser. Today, two proof-of-concept apps use the instrument from TypeScript. The direction is code-first; the apps do not define instrument policy. SLOOP renders the audio and keeps musical time. The open question is how to keep feeding that sequencer new music as a composition evolves.

## Decision records

| Record                                                                                       | Status   | Question                                                                        |
| -------------------------------------------------------------------------------------------- | -------- | ------------------------------------------------------------------------------- |
| [001 · SLOOP as the audio engine](decisions/001-sloop-as-the-audio-engine.md)                | Accepted | Why build around one firmware?                                                  |
| [002 · Firmware integration](decisions/002-firmware-integration.md)                          | Accepted | How do we change the firmware without requiring a compiler for app development? |
| [003 · TypeScript API boundary](decisions/003-typescript-api-boundary.md)                    | Accepted | What belongs in the instrument API, and what belongs in its callers?            |
| [004 · Sequencer architecture](decisions/004-sequencer-architecture.md)                      | Accepted | Who decides what plays, and who decides when?                                   |
| [005 · Fluid and the composition IR](decisions/005-fluid-and-intermediate-representation.md) | Proposed | What should evaluating a musical program produce?                               |
| [006 · Pattern buffering](decisions/006-pattern-buffering.md)                                | Accepted | How does a prepared score take effect on the next downbeat?                     |
| [007 · MIDI integration](decisions/007-midi-integration.md)                                  | Proposed | How should external MIDI devices connect to the instrument and sequencer?       |
| [008 · Continuous pattern generation](decisions/008-continuous-pattern-generation.md)        | Proposed | How can a pattern vary on each pass without another Run?                        |
| [009 · SLOOP 3 migration](decisions/009-sloop-3-migration.md)                                | Proposed | How do we give notes independent timing and keep loops in phase?                |
| [010 · Extensible synthesis engines](decisions/010-extensible-synthesis-engines.md)          | Accepted | How can we add instruments without adding another firmware runtime?             |
| [011 · Eight freely assignable tracks](decisions/011-eight-assignable-tracks.md)             | Accepted | Can any track play either a synth or a drum kit?                                |
| [012 · Modulation as parameter values](decisions/012-modulation-as-parameter-values.md)      | Accepted | How can a parameter accept either a number or a signal?                         |
| [013 · Preserve sounding gestures](decisions/013-preserve-sounding-gestures.md)              | Accepted | What should survive a live edit or a score swap?                                |
| [014 · Track-owned drum chokes](decisions/014-track-owned-drum-chokes.md)                    | Proposed | Should changing a drum kit reset its choke relationships?                       |

## Research

The [research index](research/README.md) separates source comparisons, measured experiments and open ideas. These are references, not implementation requirements.

- **Firmware choice:** [SLOOP 3 vs LOOM-8](research/sloop-vs-loom.md) and the [eight-track experiment](research/eight-track-experiment.md).
- **Sound design:** [Loom synthesis engines](research/loom-synthesis-engines.md), the [Jacquard port](research/jacquard-experiment.md) and [modulation](research/modulation.md).
- **Composition and performance:** [Loom effects and other features](research/loom-effects-and-features.md).

## What runs today

```text
Main thread                                  Audio thread
Demo → @plaything/sloop/sloop3 → state / commands → AudioWorklet → SLOOP WASM → stereo output
Demo ← @plaything/sloop/sloop3 ← positions / load ← AudioWorklet
```

The [sound check](../apps/sloop-poc/README.md) sends live notes and drum hits through SLOOP 3. The [sequencer demo](../apps/sloop-sequencer/README.md) edits individual synth notes and drum hits across eight assignable slots. The [TypeScript API](../packages/sloop/README.md) sends edits to the worklet. Once a pattern is loaded, the firmware can repeat it without a JavaScript callback for every note. Sequenced arp and strum are deferred in the SLOOP 3 apps.

An explicit Run in the sequencer’s JavaScript scratchpad prepares a fresh detached [score](../packages/sloop/README.md#detached-sloop-3-scores). Saved code is text and does not run on load. While playing, Run defaults to queuing one replacement until the next global bar; live grid edits are immediate until that replacement takes effect.

The return path is for observation. A playhead update tells the UI which steps the firmware has already reached. It is **not** a signal to schedule those steps. A one-step loop can repeat without a position change at all.

## Proposed SLOOP 3 migration

The [reviewed instrument API design](instrument-api.md) separates stable track slots from typed synth and drum handles. Callers edit settings with `get` and `set`, describe [modulation as plain values](decisions/012-modulation-as-parameter-values.md) and edit individual pitches or pads in fractional steps. During migration, `@plaything/sloop/sloop3` exports both the [detached score](../packages/sloop/README.md#detached-sloop-3-scores) and [live player](../packages/sloop/README.md#live-sloop-3-playback). Only `Sloop.create()` starts audio. The player sends changed settings, sounds and patterns in one worklet message per batch. It flushes edits before live input or transport commands. Both apps use the temporary subpath. The root entry point remains SLOOP 2 until retirement is agreed.

[ADR 009](decisions/009-sloop-3-migration.md) proposes replacing the current SLOOP 2 backend, not adding a second instrument. The sequencer grid now edits individually timed notes and drum hits. The temporary SLOOP 3 player already supports [next-bar replacement](instrument-api.md#applying-a-complete-score). Its versioned worklet stages one snapshot, then the browser host splits the native sequencer advance in the crossing block. The new score takes over at the global bar without restarting independent loops.

The [SLOOP 3 build and sync workflow](../README.md#sloop-3-firmware-migration-branch) now produces a separate set of browser assets. The packaged browser host now supports [eight assignable tracks](decisions/011-eight-assignable-tracks.md), [Jacquard](research/jacquard-experiment.md) with per-voice filters and modulation, and chorus, delay and reverb sends. Live edits and bar swaps replace upcoming events while preserving sounding gestures on unchanged sounds. Play initializes quiet tracks at their effective mix; tracks still carrying sound keep smoothing. Current-step locks reconcile immediately; scheduled releases and ratchets keep their timing across division changes. Preset, kind, voice mode or effective unison size changes cut voices on the affected slot. See [ADR 013](decisions/013-preserve-sounding-gestures.md) and the [source inspection](research/sloop3-articulation.md). This orders sequencer events at the boundary; it does not guarantee sample-accurate changes within a render block.

## Proposed composition path

```text
Fluid program → composition IR → evaluate a musical interval → compile SLOOP steps
                                                                   ↓
                                    firmware plays current pattern while next waits
```

For example, a program might give each hi-hat hit a 60% chance of playing. TypeScript could resolve those choices for the next bar while SLOOP plays this one. The worklet already handles a [single queued replacement](decisions/006-pattern-buffering.md). Fluid and [continuous pattern generation](decisions/008-continuous-pattern-generation.md) are proposals.

## Maintaining the records

**Accepted** decisions guide implementation. **Proposed** records describe a direction and its unresolved questions. **Rejected** records preserve an option we decided against. **Superseded** records point to the decision that replaced them.

For a significant change, add a numbered Markdown file in `decisions/` and link it above. Explain the problem, the choice, alternatives, consequences and what would make us revisit it. Keep the index and record status in sync. When replacing an accepted decision, link the old and new records rather than rewriting the original rationale.
