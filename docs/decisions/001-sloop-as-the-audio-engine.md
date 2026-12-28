# 001 — SLOOP 3 as the audio engine

**Status:** Accepted · [Architecture](../architecture.md)

## Decision

Use [SLOOP 3](https://github.com/isod89/sloop3-fm1) as Plaything’s sole firmware, as specified in [ADR 009](009-sloop-3-migration.md). Compile its firmware DSP to WebAssembly and run it in an AudioWorklet. Design around its musical capabilities rather than a common interface for interchangeable firmware.

## Why SLOOP

We explored SHRUB and Felucca in four-track prototypes. SHRUB’s proprietary engine restricted reuse outside its intended setting. Felucca demonstrated that the browser approach worked. SLOOP offered a combination we wanted to build on: editable source, a dedicated drum synthesizer, multiple melodic engines, a sequencer and a browser adapter with direct DSP controls.

Building the instruments ourselves would make their design entirely ours to change, but would put synthesis, effects and sequencing work ahead of making music programmable. Supporting several engines behind one generic interface now would force us to decide which differences to hide before we know which ones matter.

## Consequences

- We can expose SLOOP-specific features such as slides, ratchets, factory patches and engine-dependent controls directly.
- We inherit the firmware’s voice budget, sequencing model and licensing obligations. Running in a browser removes some hardware constraints, but does not automatically remove limits encoded in the firmware.
- The [firmware integration](002-firmware-integration.md) lets us change those limits at the source when a musical use case justifies it.

## Revisit when

A concrete musical requirement cannot reasonably be met by extending SLOOP, or a second instrument gives us a reason to define a shared interface.
