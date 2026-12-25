# 012 — Represent modulation as a parameter value

**Status:** Accepted · [Architecture](../architecture.md)

## Problem

A musician should be able to change a static cutoff into a sweep without finding a free LFO slot or scheduling JavaScript updates. Two parameters may move independently or use the same motion with different ranges.

## Decision

Give each parameter **one assigned value**: a number or a plain description of a signal. The [imperative interface](../instrument-api.md#2-sounds-and-parameter-values) reads and writes the same representation. No separate modulation getter, hidden base value to restore, or helper constructors.

```ts
synth.set({
  scan: { type: "lfo", wave: "sine", range: [20, 100], bars: 4 },
  cutoff: { type: "lfo", wave: "sine", range: [110, 40], bars: 4 },
});
other.set("cutoff", synth.get("cutoff")); // copy the description, not a sample
synth.set("cutoff", 80); // replaces only this synth's cutoff motion
```

- `get()` returns the current parameter map, so another compatible synth can take it in one `set` call. Validate every target, value and timing field before committing. Copy nested data; never retain a caller-owned range array. Each signal is a complete value, not a bag of fields to merge into an old signal.
- A range maps normalized 0 and 1 to two endpoints. Reversing them inverts the output; no separate flag. For an envelope they mean rest and attack destination, with sustain a fraction between them. Note-off releases from the current value.
- Keep **rate**, **time origin** and **phase** independent. Specify either bars per cycle or Hz. Transport restarts on Play, free runs continuously and note mode starts independently per trigger. Phase rotates the waveform by a fraction of a cycle. Equal rates and phase offsets on a shared clock align controls without shared mutable state. Evaluate on the audio thread.
- [Scores](006-pattern-buffering.md) contain the assigned values, never phase counters or voice ages. Reapplying an equal description should not restart motion. An explicit number must suppress any preset route, including when it matches the preset's static knob setting. Loading the preset again restores its motion.
- The [Jacquard experiment](../research/modulation.md) used fluent builders and exposed a static base separately. Those were prototype choices. A future [Fluid evaluator](005-fluid-and-intermediate-representation.md) can translate its own syntax into the same plain values.

A [step lock](013-preserve-sounding-gestures.md) is a numeric playback override, not an assigned value. It wins after modulation without clearing the route or resetting phase or voice age. The lock is stored separately in the score; `get` still reads the assignment.

## Firmware implications

The [detached score](../../packages/sloop/README.md#detached-sloop-3-scores) validates and copies descriptions. The [browser host](../../vendor/sloop3-fm1/browser/README.md#lfos) implements all six clock/rate combinations on Jacquard Scan, Bend, Ripple, Cut and Res. The [live adapter](../../packages/sloop/src/sloop3/commands.ts) compares descriptions by value and sends changes to the worklet.

The host tracks elapsed frames and bars. Bar rates follow native sequencer time while playing and the current tempo while stopped. Play resets only the transport clock. Each triggered voice captures its own start time, which survives note-off and the voice-stealing fade. Pitch-only legato doesn't retrigger. Rewriting a route doesn't move any clock.

The `lfo` command uses a rising saw. Legacy `modulate` and factory recipes retain the falling saw. The TypeScript catalog already reverses the endpoints when reading those recipes; send the resulting range to `lfo` as-is. The worklet tests compare GROWL across multiple wraps.

## Alternatives and consequences

Numbered LFO slots expose a particular hardware allocation. Main-thread timers make motion depend on UI scheduling. Rendering signals natively instead requires explicit target support and bounded work. Validate capacity before applying edits; don't silently drop a source. This is not a promise of unlimited modulation or support for every parameter.

## Open questions and when to revisit

How should other forms of automation interact with an assigned signal? Should changing a rate preserve the current phase? What needs explicit source identity rather than a common clock? Revisit one source per target if combining envelopes and LFOs on the same parameter becomes a common musical requirement.
