# 005 — Evaluate Fluid into a composition IR

**Status:** Proposed · [Architecture](../architecture.md)

## Proposal

Have Fluid describe a composition as data before changing the instrument. The intermediate representation (IR) would preserve musical intent: parts, sounds, patterns and transformations. A runtime would evaluate the appropriate interval, assign parts to tracks and apply changes through the [imperative API](003-typescript-api-boundary.md).

For example, this is a sketch of the authoring experience, **not a shipped API**:

```ts
$.synth("analog").preset("Acid 303").cutoff(80).notes([36, 36, 39, 43]).push();
```

The result would describe an analog part with a factory patch, a cutoff override and a repeating pitch pattern. It would not have to allocate a track or start playing during evaluation.

## Why

Calling SLOOP directly from every fluent method would be simpler for a single evaluation. It would also make it easy for re-evaluation to reload a preset, erase edits or restart a phrase unnecessarily.

With a composition IR, changing only `.cutoff(80)` to `.cutoff(40)` could produce just one parameter edit on the existing track. A visual editor could inspect the same musical description without interpreting a sequence of side effects.

## Consequences

Keep three representations distinct:

1. **Composition:** what the program describes, including rules that may produce different results on each iteration.
2. **Evaluated pattern:** concrete notes, rests and control values for a particular interval.
3. **Firmware state:** the [existing worklet payload](../../packages/instrument/src/commands.ts), with SLOOP-specific parameter IDs and packed events.

A composition can retain a random expression even after the next pattern has been evaluated. The firmware need not understand the expression language.

## Open questions and reasons to revisit

How do we identify a part across evaluations? How should a code edit interact with a manual knob change or an already prepared pattern? What owns the seed and iteration for reproducible variation? Test the design against live edits before committing to an IR schema.
