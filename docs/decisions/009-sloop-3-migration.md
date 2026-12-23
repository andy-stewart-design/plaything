# 009 — Move Plaything to SLOOP 3 events

**Status:** Proposed · [Architecture](../architecture.md)

## Problem

The [current sequencer](004-sequencer-architecture.md) cannot hold C for seven steps and add G on step five with its own release. A tie extends the whole group. Two drum hits on one step can have different velocities but not different timing or conditions. These are limits of the pattern representation, not of the editor.

## Proposal

Replace SLOOP 2 behind `@plaything/sloop`. Keep [one instrument](001-sloop-as-the-audio-engine.md), the [framework-independent API](003-typescript-api-boundary.md) and the native clock. Store **one event per pitch or pad**, not one record per step. The grid and scratchpad edit the same events. This is a concrete, playable `Score`, not the proposed [Fluid IR](005-fluid-and-intermediate-representation.md).

### Firmware boundary

The [isolated POC revision](https://github.com/andy-stewart-design/sloop3-fm1/tree/c49c4b94cb1934c33ade4a68c4936be85817d72d) is the base of the [SLOOP 3 fork](https://github.com/andy-stewart-design/sloop3-fm1) at `vendor/sloop3-fm1`. The [side-by-side firmware build](../../README.md#sloop-3-firmware-migration-branch) follows [ADR 002](002-firmware-integration.md). The packaged host has four synth tracks and a dedicated drum track. The [eight-track experiment](../research/eight-track-experiment.md) goes further. This proposal targets [eight assignable tracks](011-eight-assignable-tracks.md); that layout, the public API and score replacement are not part of the packaged port.

The fork owns the browser host, WASM build and worklet. Plaything owns catalog export, musical validation and asset sync. Pin the published browser-port commit and ship its matching WASM, worklet, catalog and required sample credits. Neither sibling checkout is a build dependency. Keep the SLOOP 2 pin and assets usable until the replacement passes both demos; don't ship a runtime engine selector.

### Editing a score

Proposed API, **not runnable on the current branch**:

```ts
const score = new Score();
const keys = score.track(1);
keys.engine("digital");
keys.preset("Rhodes");
keys.configure({ length: 7, division: "1/16" });
keys.put(0, 60, { duration: 7 * ticksPerStep });
keys.put(4, 67, { duration: 2 * ticksPerStep });

const drums = score.track(8);
drums.kit("909");
drums.step(0).hit(36);
drums.step(0).hit(42, { velocity: 72, nudge: 6, condition: { chance: 60 } });
sloop.apply(score, "bar");
```

- Keep `Sloop.create()`, a detached `Score`, stable track handles, name-based sounds, live audition, `configure()`, `settings()` and transport. Address tracks 1–8 by slot, not instrument kind. Report eight positions in slot order. Start with seven synths and one kit; any slot can change role. See [ADR 011](011-eight-assignable-tracks.md) for role changes and the compatibility question around `.drums`. Master gain and metering belong to the live instrument, outside score replacement.
- Start with one loop per track. Store zero-based step, MIDI pitch or GM pad, velocity (1–127), signed nudge and one condition per event; synth notes also have duration. `put` updates one pitch at a step; `step(i).note(pitchOrChord)` still **replaces** the notes at that step. `hit` replaces only its pad. Return detached events for inspection. A chord is several events; repeated pitches retrigger. Overlap depends on the patch and available voices.
- Export `ticksPerStep = 96`. Duration defaults to one local step; nudge is −47…+47 local ticks. An early step-zero hit plays near the end of the physical loop, not at transport start. SLOOP evaluates always, fill, not-fill, chance (10–90% by tens) or A of B passes (B = 2–4) **per event**. Pads in a kit share that track's clock; two kits can run at different divisions.
- [Native capacity](https://github.com/andy-stewart-design/sloop3-fm1/blob/c49c4b94cb1934c33ade4a68c4936be85817d72d/seq/seq.h): 1–128 steps and **128 events total** per pattern. Shortening hides events; they still count. Reject invalid or over-capacity writes before mutating anything, including a whole chord. Up to 32 locks are stored separately as step/parameter pairs, not per-hit overrides.

### Replacing a playing score

Keep [ADR 006](006-pattern-buffering.md)'s observable behaviour. Stage one complete, validated snapshot on the audio thread. Latest successful Run wins; failed evaluation changes nothing. Compare with the actual live state, including intervening edits. Restore omitted settings and clear omitted events and locks. Acknowledge swaps by version so stale edits cannot undo them. Immediate cancels a queued score. Stop and Panic apply the pending score without restarting playback.

Change **where** the swap happens. The [native queue](https://github.com/andy-stewart-design/sloop3-fm1/blob/c49c4b94cb1934c33ade4a68c4936be85817d72d/seq/seq.c) resets track origins. Polling after a render can miss the downbeat. Instead, in the browser host:

1. Split the crossing block's **sequencer advance** at the next global bar (1,536 global ticks). Advance the old score up to but excluding that tick.
2. Install changed data across all eight slots without restarting transport. Apply role changes before interpreting pitches or pad lanes. On unchanged sounds, let existing notes finish at their scheduled ends; a retrigger can still replace them. Preserve elapsed phase: at the first bar a seven-step sixteenth loop reaches index 2; changing length to five gives index 1. Remap division changes on the native grid.
3. Advance the remainder with the new events, carrying fractional clock time. Use the new tempo for the next block. Acknowledge the applied version; never schedule from UI playheads.

A temporary WASM experiment checked which score supplied the downbeat at every integer tempo from 40 to 240 BPM. Waiting until after the crossing block played the old score’s downbeat at 39 tempos. Splitting the advance passed at all 201 tempos and in a separate test of all 100 division transitions. Letting already-triggered notes finish on unchanged sounds produced sample-identical output to an uninterrupted reference phrase at ten tempos. This proves event ordering, **not** sample-accurate changes within a 64-frame render or full score parity.

### Compatibility and first checks

- First reproduce the timing experiment as packaged worklet/WASM tests. Include one-step loops, overlapping releases, changed tempo, a hit just before the bar, late replacement and queue cancellation. Repeat these checks with eight active tracks, including a kit becoming a synth while another kit continues. Test changed sounds, mixer and locks at the boundary separately: a preset reload can cut voices. Do not reload unchanged patches or release a whole track on every pattern write.
- Port both demos against the same API. Verify preset names and controls, kit audition without changing the sequence, mixer units, swing, ratchets, slide, accent and existing lock targets including rests. The POC's gain, meters and catalog are useful references, not evidence of SLOOP 2 parameter or waveform parity.
- Preserve saved JavaScript as text; never auto-run or silently rewrite it. Update examples to use durations instead of ties. Give an actionable evaluation error for unsupported calls. Defer sequenced arp and strum until the core port works; do not treat keyboard effects as equivalent.

## Alternatives and when to revisit

Backporting independent events would require replacing much of SLOOP 2's scheduler. Keeping both engines behind a shared abstraction would obscure the differences we need to expose. Revisit the port if ordinary arrangements exhaust the event budget, the full swap cannot meet the audio deadline, or the compatibility cost outweighs independent timing. [SLOOP 3 vs LOOM-8](../research/sloop-vs-loom.md) explains the event-model tradeoff. Adding [guest synth engines](010-extensible-synthesis-engines.md) or [modulation values](012-modulation-as-parameter-values.md) is not a prerequisite for migrating the existing instrument. MIDI, continuous generation and a composition language remain separate decisions.
