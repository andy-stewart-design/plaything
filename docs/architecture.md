# Plaything architecture

Plaything is a programmable music environment for the browser. Today, both demos use TypeScript to edit an instrument and its sequencer. SLOOP renders the audio and keeps musical time. The open question is how to keep feeding that sequencer new music as a composition evolves.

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

## What runs today

```text
Main thread                                  Audio thread
Demo → @plaything/sloop → state / commands → AudioWorklet → SLOOP WASM → stereo output
Demo ← @plaything/sloop ← positions / load ← AudioWorklet
```

The [sound check](../apps/sloop-poc/README.md) sends live notes and drum hits. The [sequencer demo](../apps/sloop-sequencer/README.md) also writes concrete steps for three synth tracks and one drum track. The [TypeScript API](../packages/sloop/README.md) sends edits to the worklet. Once a pattern is loaded, the firmware can repeat it without a JavaScript callback for every note. On synth tracks it can also [arpeggiate sequenced chords](../packages/sloop/README.md#sequenced-arpeggiator) at a separate rate.

The JavaScript scratchpad prepares a complete [score](../packages/sloop/README.md#applying-a-complete-score) in memory. While playing, the worklet can hold one replacement until the next global bar. The browser firmware reports the crossing before the first block of the new bar; the worklet applies the differences there and acknowledges the swap.

The return path is for observation. A playhead update tells the UI which steps the firmware has already reached. It is **not** a signal to schedule those steps. A one-step loop can repeat without a position change at all.

## Proposed SLOOP 3 migration

[ADR 009](decisions/009-sloop-3-migration.md) proposes replacing the current SLOOP 2 backend, not adding a second instrument. The grid would edit individually timed notes and drum hits. The native sequencer would still own playback, but the browser host would split its clock advance at the bar boundary so a queued score can take over without restarting independent loops.

The [SLOOP 3 build and sync workflow](../README.md#sloop-3-firmware-migration-branch) now produces a separate set of browser assets. Neither demo nor the public API selects them yet. The phase-preserving timing experiment is not part of that build.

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
