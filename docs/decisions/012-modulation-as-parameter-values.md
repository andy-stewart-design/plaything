# 012 — Represent modulation as a parameter value

**Status:** Proposed · [Architecture](../architecture.md)

## Problem

A musician should be able to change a static cutoff into a sweep without finding a free LFO slot or scheduling JavaScript updates. Two parameters may move independently or use the same motion with different ranges.

## Proposal

Let an eligible parameter accept **a number or a description of a signal** through the same setter. This example works in the [standalone Jacquard experiment](../research/modulation.md), not in today's `@plaything/sloop`:

```ts
const movement = sine().slow(4);
pad.scan(movement.range(20, 100));
pad.cutoff(movement.range(110, 40));
pad.cutoff(80); // replace the cutoff motion; scan keeps moving
```

- The [instrument API](003-typescript-api-boundary.md) validates the target, bounds and timing, then stores detached data. Expose the base value and signal description separately. A number removes motion, even if it equals the previous base.
- A future [Fluid evaluator](005-fluid-and-intermediate-representation.md) could lower expressions to these descriptions. Don't send executable closures or language syntax to the worklet.
- Evaluate signals on the audio thread. Distinguish musical time, elapsed audio time and the age of a note. Reusing a tempo-synced description should align phase; reusing a note envelope should not couple separate notes.
- Include signal descriptions in a [score replacement](006-pattern-buffering.md), not live phase counters or voice state. Preserve unchanged motion and held notes where possible. Omitted overrides should restore preset behavior.

The [SLOOP 3 browser host](../../vendor/sloop3-fm1/browser/README.md) already accepts encoded LFO and envelope routes on five Jacquard controls. That establishes a firmware capability, not the public signal API or its behavior across score swaps.

## Alternatives and consequences

Numbered LFO slots expose a particular hardware allocation. Main-thread timers make motion depend on UI scheduling. Rendering signals natively instead requires explicit target support and bounded work. Validate capacity before applying edits; don't silently drop a source. This is not a promise of unlimited modulation or support for every parameter.

## Open questions and when to revisit

How should manual edits, locks and automation interact with a signal? Should changing a rate preserve the current phase? What needs explicit source identity rather than a common clock? Revisit one source per target if combining envelopes and LFOs on the same parameter becomes a common musical requirement.
