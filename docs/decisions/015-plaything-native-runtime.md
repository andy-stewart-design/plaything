# 015 — Let Plaything own the playback runtime

**Status:** Proposed · [Architecture](../architecture.md) · [Source investigation](../research/integrated-runtime.md) · [Experiment plan](../runtime-plan.md)

## Problem

We want to play two instances of the same synth with different patches, modulation and processing alongside instruments from other sources. Sound Lab gets independent state by giving each slot its own WASM instance. The [source investigation](../research/integrated-runtime.md#extraction-boundaries) found persistent state outside each firmware's obvious synth object. Some sounds also depend on stereo or processing that a SLOOP-style mono voice doesn't supply.

## Proposal

Evaluate a private `@plaything/runtime` alongside `@plaything/instrument`. Plaything would own a single audio timeline, event delivery and stereo mix. An engine would provide synthesis code; each playable part would own the mutable state needed to sound independently. Keep native voice management, modulation and effects where they define the sound. Extract common services incrementally, starting with a second working use, not a general plugin interface.

Keep [the imperative API boundary](003-typescript-api-boundary.md). The new package would be an internal implementation detail, not a second public player, a runtime selector or a Fluid evaluator. The plan does not require a new sequencer, a particular public modulation syntax or an immediate switch of production assets.

## Alternatives and consequences

- **Keep adding engines to the SLOOP fork.** Already demonstrated by Jacquard. Prefer this if most new sounds fit its voice, mixer and processing model without substantial changes.
- **Give each instrument its own WASM instance.** Good for fidelity comparisons and isolates firmware globals. Doesn't demonstrate independently allocated instruments inside one runtime or let us directly share native state and resources.
- **Link complete hosts first.** Renaming conflicting symbols still leaves one mutable firmware world per host. Duplicating every subsystem or rebuilding all shared infrastructure up front would obscure the cost of the first playable part.

The proposed approach adds a second build to maintain while experimenting. It also makes us responsible for initialization, resource limits, adaptation and provenance of any extracted code. Keep the references until we can identify and accept differences by ear.

## Decision gate

[ADRs 001](001-sloop-as-the-audio-engine.md), [009](009-sloop-3-migration.md) and [010](010-extensible-synthesis-engines.md) still govern production. Revisit them only after same-engine isolation, cross-engine rendering, stereo fidelity and cost have been demonstrated, and there is a credible path to preserve scheduling, gestures and saved state. Adoption would require explicitly identifying which parts of those decisions change. If the experiment fails, retain the existing instrument and record why. No production decision is superseded here.
