# 010 — Extend SLOOP with individual synthesis engines

**Status:** Accepted · [Architecture](../architecture.md)

## Problem

We want sounds from other instruments without losing SLOOP's event timing, drums or voice management. A second firmware runtime would bring another clock, mixer and representation of a pattern. The [Jacquard experiment](../research/jacquard-experiment.md) showed that a wavetable voice can run inside SLOOP instead.

## Decision

Add selected synthesis algorithms to the SLOOP 3 fork as **native engines in one instrument**, consistent with [ADR 001](001-sloop-as-the-audio-engine.md). Register them at build time. Keep one allocator, track mixer, sequencer and AudioWorklet. An engine owns how a voice sounds and the state it needs. SLOOP owns when the voice starts, releases or is stolen.

- Preserve existing IDs and sounds. Export controls, ranges and presets through the [firmware integration](002-firmware-integration.md); callers shouldn't need a second API for a guest engine.
- Share filters, envelopes and [modulation](012-modulation-as-parameter-values.md) when their semantics match. Allow a voice to supply its own articulation. Extract common code when a second instrument demonstrates the need.
- Before distribution, record upstream revisions, licenses, modifications, asset provenance and required notices. Keep the port buildable from the pinned fork without sibling checkouts.
- Compare the raw generator against its source, then audition complete patches at matched levels. Test sustained notes, retriggers, stolen tails, memory and worst-case render load. Document deliberate differences.

The [browser build](../../vendor/sloop3-fm1/browser/README.md) registers Jacquard this way under `SLOOP_BROWSER`. Its nine wavetables, filters and 14 adapted patches are built from the fork. The [experiment](../research/jacquard-experiment.md) remains the reference for fidelity and deliberate differences. No other guest engines or general plugin interface are implied.

## Alternatives and consequences

A second WASM instrument would preserve more of Loom's effects chain but require coordinating two instruments. A generic plugin interface would commit us to contracts for stereo output, parameter layouts and voice state before we've tested them. Native integration avoids those costs but makes us responsible for maintaining each port. Copying a preset's knob values does not guarantee its sound.

## Open questions and when to revisit

Can a second mono engine reuse Jacquard's voice processing? Does a stereo instrument justify an optional stereo voice path? Revisit this approach if the [candidate engines](../research/loom-synthesis-engines.md) repeatedly depend on a different mixer or allocator, or if we cannot preserve the sounds that motivated the port.
