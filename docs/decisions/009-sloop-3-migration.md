# 009 — Move Plaything to SLOOP 3 events

**Status:** Proposed · [Architecture](../architecture.md)

## Problem

The [current sequencer](004-sequencer-architecture.md) cannot hold C for seven steps and add G on step five with its own release. A tie extends the whole group. Two drum hits on one step can have different velocities but not different timing or conditions. These are limits of the pattern representation, not of the editor.

## Proposal

Replace SLOOP 2 behind `@plaything/sloop`. Keep [one instrument](001-sloop-as-the-audio-engine.md), the [framework-independent API](003-typescript-api-boundary.md) and the native clock. Store **one event per pitch or pad**, not one record per step. The grid and scratchpad edit the same events. This is a concrete, playable `Score`, not the proposed [Fluid IR](005-fluid-and-intermediate-representation.md).

### Firmware boundary

The [isolated POC revision](https://github.com/andy-stewart-design/sloop3-fm1/tree/c49c4b94cb1934c33ade4a68c4936be85817d72d) is the base of the [SLOOP 3 fork](https://github.com/andy-stewart-design/sloop3-fm1) at `vendor/sloop3-fm1`. The [side-by-side firmware build](../../README.md#sloop-3-firmware-migration-branch) follows [ADR 002](002-firmware-integration.md). The packaged browser host now implements [eight assignable tracks](011-eight-assignable-tracks.md) and a [native Jacquard engine](010-extensible-synthesis-engines.md). The temporary subpath provides a [detached score](../../packages/sloop/README.md#detached-sloop-3-scores) and [live playback](../../packages/sloop/README.md#live-sloop-3-playback) with immediate replacement. Bar-aligned replacement and app migration remain proposals.

The fork owns the browser host, WASM build and worklet. Plaything owns catalog export, musical validation and asset sync. Pin the published browser-port commit and ship its matching WASM, worklet, catalog and required sample credits. Neither sibling checkout is a build dependency. Keep the SLOOP 2 pin and assets usable until the replacement passes both demos; don't ship a runtime engine selector.

### Editing a score

See the [imperative instrument API design](../instrument-api.md) for the complete interface. Score edits work without an audio context:

```ts
import { Score } from "@plaything/sloop/sloop3";

const score = new Score();
score.set("bpm", 108);
const track = score.track(1);
track.set({ length: 7, division: "1/16" });
const keys = track.instrument("synth");
keys.engine("digital", "Rhodes");
keys.step(0).note(60, { duration: 7 });
keys.step(4).note(67, { duration: 2 });

const drums = score.track(8).instrument("drums");
drums.kit("909");
drums.step(0).hit([36, 42]);
drums.step(0).hit(42, { velocity: 72, nudge: 0.1, condition: { chance: 60 } });
// Pass this to the live SLOOP 3 player with sloop.apply(score).
```

- [Stable slots](011-eight-assignable-tracks.md) own timing, pattern storage, mixer and sends. Typed instruments expose the appropriate step operations. Only live instruments can audition notes and hits.
- Key events by zero-based step and MIDI pitch or GM pad. `note` and `hit` accept one pitch or an array. Add missing events and patch only named fields on existing ones. Other pitches survive. Use `step.read()`, `read(midi)`, `remove(midi)` and `clear()` for inspection and deletion. During playback a repeated pitch retriggers; overlap depends on the patch and available voices.
- Express duration (synth only, default 1) and nudge (default 0) in **fractional local steps**. Division scales both; loop length does not. The adapter converts to 96 ticks per step, duration 1–12,288 ticks and nudge −47…+47 ticks. The score retains the requested fraction. Convert at the playback boundary to the nearest tick, with ties away from zero: 1.5 steps is 144 ticks and −0.1 step becomes −10 ticks. Reject out-of-range values rather than wrapping into a different step. An early step-zero hit plays near the end of the loop.
- Velocity is 1–127. SLOOP evaluates one [condition](../instrument-api.md#duration-and-nudge-are-measured-in-steps) per event, not per chord. Pads in one kit share a clock; separate kits can run at different divisions.
- [Native capacity](https://github.com/andy-stewart-design/sloop3-fm1/blob/c49c4b94cb1934c33ade4a68c4936be85817d72d/seq/seq.h): 1–128 steps and **128 events total** per pattern. Hidden events count; editing an existing pitch at capacity does not consume another event. Validate the whole array before writing anything. Up to 32 locks are stored separately as step/parameter pairs, not per-hit overrides.

### Replacing a playing score

Today `apply(score)` copies a complete score and submits the differences as one ordered batch. The worklet applies it between renders. The native pattern loader releases that slot's sequenced notes on changed event data.

For bar-aligned replacement, keep [ADR 006](006-pattern-buffering.md)'s observable behaviour. `apply(score)` is immediate; the scratchpad requests `apply(score, { quantize: "bar" })` by default. Neither starts playback. Stage one complete, validated snapshot on the audio thread. Latest successful Run wins; failed evaluation changes nothing. Compare with the actual live state, including intervening edits. Restore omitted settings and clear omitted events and locks. Acknowledge swaps by version so stale edits cannot undo them. Immediate cancels a queued score. Stop and Panic apply the pending score without restarting playback.

Change **where** the swap happens. The [native queue](https://github.com/andy-stewart-design/sloop3-fm1/blob/c49c4b94cb1934c33ade4a68c4936be85817d72d/seq/seq.c) resets track origins. Polling after a render can miss the downbeat. Instead, in the browser host:

1. Split the crossing block's **sequencer advance** at the next global bar (1,536 global ticks). Advance the old score up to but excluding that tick.
2. Install changed data across all eight slots without restarting transport. Apply role and preset changes before restoring the snapshot's final parameter values, sends and events. Compare [motion descriptions](012-modulation-as-parameter-values.md) by value, not object identity; don't restart unchanged modulation. On unchanged sounds, let existing notes finish at their scheduled ends; a retrigger can still replace them. Preserve elapsed phase: at the first bar a seven-step sixteenth loop reaches index 2; changing length to five gives index 1. Remap division changes on the native grid.
3. Advance the remainder with the new events, carrying fractional clock time. Use the new tempo for the next block. Acknowledge the applied version; never schedule from UI playheads.

A temporary WASM experiment checked which score supplied the downbeat at every integer tempo from 40 to 240 BPM. Waiting until after the crossing block played the old score’s downbeat at 39 tempos. Splitting the advance passed at all 201 tempos and in a separate test of all 100 division transitions. Letting already-triggered notes finish on unchanged sounds produced sample-identical output to an uninterrupted reference phrase at ten tempos. This proves event ordering, **not** sample-accurate changes within a 64-frame render or full score parity.

### Compatibility and first checks

- Verify immediate edits and complete score readback without a UI. Include grouped writes, both orders of preset and send edits, fractional timing, and invalidating old instrument handles on a role change.
- For bar replacement, reproduce the timing experiment as packaged worklet/WASM tests. Include one-step loops, overlapping releases, changed tempo, a hit just before the bar, late replacement and queue cancellation. Repeat these checks with eight active tracks, including a kit becoming a synth while another kit continues. Test changed sounds, mixer and locks at the boundary separately: a preset reload can cut voices. Do not reload unchanged patches or release a whole track on every pattern write.
- Port both demos against the same API. Verify preset names and controls, kit audition without changing the sequence, mixer units, swing, ratchets, slide, accent and existing lock targets including rests. The POC's gain, meters and catalog are useful references, not evidence of SLOOP 2 parameter or waveform parity.
- Preserve saved JavaScript as text; never auto-run or silently rewrite it. Update examples to use durations instead of ties. Give an actionable evaluation error for unsupported calls. Defer sequenced arp and strum until the core port works; do not treat keyboard effects as equivalent.

## Alternatives and when to revisit

Backporting independent events would require replacing much of SLOOP 2's scheduler. Keeping both engines behind a shared abstraction would obscure the differences we need to expose. Revisit the port if ordinary arrangements exhaust the event budget, the full swap cannot meet the audio deadline, or the compatibility cost outweighs independent timing. [SLOOP 3 vs LOOM-8](../research/sloop-vs-loom.md) explains the event-model tradeoff. Further guest engines and broader [modulation support](012-modulation-as-parameter-values.md) need not block migration. MIDI, continuous generation and a composition language remain separate decisions.
