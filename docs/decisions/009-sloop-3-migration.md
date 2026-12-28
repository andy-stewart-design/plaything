# 009 — Move Plaything to SLOOP 3 events

**Status:** Accepted · [Architecture](../architecture.md)

## Problem

The previous firmware could not hold C for seven steps and add G on step five with its own release. A tie extended the whole group. Two drum hits on one step could have different velocities but not different timing or conditions. These are limits of the pattern representation, not of the editor.

## Decision

Use SLOOP 3 as the only firmware. Expose one API at `@plaything/instrument`, with no runtime selector or compatibility layer. Keep [one instrument](001-sloop-as-the-audio-engine.md), the [framework-independent API](003-typescript-api-boundary.md) and the native clock. Store **one event per pitch or pad**, not one record per step. The grid and scratchpad edit the same events. This is a concrete, playable `Score`, not the proposed [Fluid IR](005-fluid-and-intermediate-representation.md).

### Firmware boundary

The [isolated POC revision](https://github.com/andy-stewart-design/sloop3-fm1/tree/c49c4b94cb1934c33ade4a68c4936be85817d72d) is the base of the [SLOOP 3 fork](https://github.com/andy-stewart-design/sloop3-fm1) pinned at `vendor/sloop3-fm1`. The fork owns the browser host, WASM build and worklet. Plaything owns catalog export, musical validation and asset sync. The [firmware workflow](../../README.md#firmware) follows [ADR 002](002-firmware-integration.md): ship matching WASM, worklet, catalog and required notices, with no sibling checkout required.

Both apps use `@plaything/instrument`, which exports [detached `Score`](../../packages/instrument/README.md#detached-scores) and [live `Plaything`](../../packages/instrument/README.md#live-playback). The browser host implements [eight assignable tracks](011-eight-assignable-tracks.md) and a [native Jacquard engine](010-extensible-synthesis-engines.md).

### Editing a score

See the [imperative instrument API design](../instrument-api.md) for the complete interface. Score edits work without an audio context:

- [Stable slots](011-eight-assignable-tracks.md) own timing, pattern storage, mixer and sends. Typed instruments expose the appropriate step operations. Only live instruments can audition notes and hits.
- Key events by zero-based step and MIDI pitch or GM pad. `note` and `hit` accept one pitch or an array. Add missing events and patch only named fields on existing ones. Other pitches survive. Use `step.read()`, `read(midi)`, `remove(midi)` and `clear()` for inspection and deletion. During playback a repeated pitch retriggers; overlap depends on the patch and available voices.
- Express duration (synth only, default 1) and nudge (default 0) in **fractional local steps**. Division scales both; loop length does not. The adapter converts to 96 ticks per step, duration 1–12,288 ticks and nudge −47…+47 ticks. The score retains the requested fraction. Convert at the playback boundary to the nearest tick, with ties away from zero: 1.5 steps is 144 ticks and −0.1 step becomes −10 ticks. Reject out-of-range values rather than wrapping into a different step. An early step-zero hit plays near the end of the loop.
- Velocity is 1–127. SLOOP evaluates one [condition](../instrument-api.md#duration-and-nudge-are-measured-in-steps) per event, not per chord. Pads in one kit share a clock; separate kits can run at different divisions.
- [Native capacity](https://github.com/andy-stewart-design/sloop3-fm1/blob/c49c4b94cb1934c33ade4a68c4936be85817d72d/seq/seq.h): 1–128 steps and **128 events total** per pattern. Hidden events count; editing an existing pitch at capacity does not consume another event. Validate the whole array before writing anything. The API also exposes [locks and articulation](../instrument-api.md#locks-and-articulation).

### Replacing a playing score

The live player implements [ADR 006](006-pattern-buffering.md)'s observable behaviour. `apply(score)` is immediate and cancels a waiting score. `apply(score, { quantize: "bar" })` is immediate while stopped and queues a copied snapshot while playing. The latest accepted snapshot wins; master and fill stay independent. Stop and Panic promote a waiting score without restarting playback. Callers observe `change` and the boolean `queued`; the player publishes a bar swap on acknowledgement.

The worklet stages patterns and updates the diff against the active state as live edits arrive. Queue and replacement messages carry versions. The worklet acknowledges applied versions and guards against stale score edits and new triggers, without blocking master, fill or note-offs. Immediate changes and staged commits share the native pattern installer. [ADR 013](013-preserve-sounding-gestures.md) specifies immediate lock reconciliation and the preservation of sounding gestures.

The browser host uses the native clock but not the [native queue](https://github.com/andy-stewart-design/sloop3-fm1/blob/c49c4b94cb1934c33ade4a68c4936be85817d72d/seq/seq.c), which resets track origins. Polling after a render can miss the downbeat. Instead it:

1. Splits the crossing block's **sequencer advance** at the next global bar (1,536 global ticks), advancing the old score up to but excluding that tick.
2. Installs changed data across all eight slots without restarting transport. Preset or kind changes cut only the affected slot's voices before the final parameters, sends and events are installed. The diff compares [motion descriptions](012-modulation-as-parameter-values.md) by value. On unchanged sounds, notes keep their scheduled ends even when the division changes; a retrigger can still replace them. The native clock retains elapsed phase and remaps division changes onto the new grid.
3. Advances the remainder with the new events, carrying fractional clock time and using the new tempo from the next block. The worklet acknowledges the applied version; UI playheads never schedule the swap.

A temporary WASM experiment checked which score supplied the downbeat at every integer tempo from 40 to 240 BPM. Waiting until after the crossing block played the old score’s downbeat at 39 tempos. Splitting the advance passed at all 201 tempos and in a separate test of all 100 division transitions. Letting already-triggered notes finish on unchanged sounds produced sample-identical output to an uninterrupted reference phrase at ten tempos. This proves event ordering, **not** sample-accurate changes within a 64-frame render or full score parity.

### App boundary

Saved scratchpad JavaScript stays text; opening it does not execute or rewrite it. Only an explicit Run evaluates it. Sequenced arp and strum remain deferred; keyboard effects are not substitutes. The [sequencer checks](../../apps/sequencer/README.md#verification) cover detached scratchpad evaluation, not browser audition.

## Alternatives and when to revisit

Backporting independent events would require replacing much of the previous scheduler. Keeping both engines behind a shared abstraction would obscure the differences we need to expose. Revisit the design if ordinary arrangements exhaust the event budget or a full swap cannot meet the audio deadline. [SLOOP 3 vs LOOM-8](../research/sloop-vs-loom.md) explains the event-model tradeoff. MIDI, continuous generation and a composition language remain separate decisions.
