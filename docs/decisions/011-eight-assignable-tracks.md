# 011 — Make eight instrument tracks freely assignable

**Status:** Accepted · [Architecture](../architecture.md)

## Problem

With a single dedicated drum track, all 16 pads share one clock. A second kit with a five-step loop should be able to play against a sixteen-step kick without a second transport. The [eight-track experiment](../research/eight-track-experiment.md) demonstrated this on SLOOP 3's existing eight mixer strips.

## Decision

For the [SLOOP 3 migration](009-sloop-3-migration.md), address **eight stable slots**, numbered 1–8 in TypeScript and 0–7 in firmware. Start with seven synths and a kit on track 8. No slot is permanently reserved. A kit is one instrument with 16 lanes, not 16 tracks.

The [browser host](../../vendor/sloop3-fm1/browser/README.md) implements this layout; hardware retains its original five sequencer tracks. The following are implications for the proposed API, editor and score migration, not features of the current SLOOP 2 apps:

- Select a synth with `track.engine(name)` or drums with `track.kit(name)`. Inspect the current kind before auditioning. Reject incompatible commands rather than interpreting a MIDI pitch as a lane.
- Each slot retains its handle, mixer level, pan, mute, length, division and clock phase across role changes. Report playheads in slot order. All slots share one voice budget.
- On a live switch between kinds, clear that slot's sounding voices, events (including hidden steps) and incompatible locks. The editor should confirm a destructive change. Changing sounds within a kind preserves compatible events.
- For a [complete score replacement](006-pattern-buffering.md), validate the incoming role and events together. Install the new pattern **after** changing roles. Do not clear or restart unaffected tracks.

## Alternatives and consequences

Four synths plus drums matched the original SLOOP 3 host. Seven plus a fixed kit would be simpler but still precludes independent kit clocks. Per-lane clocks are a separate feature. Eight slots cost more sequencer memory and do not guarantee more simultaneous voices.

## Open questions and when to revisit

The prototype aliases `.drums` to slot 8, even when it becomes a synth. Should Plaything keep that fixed alias with a clear wrong-kind error or require an explicit slot? Never silently retarget saved code to another kit. Verify editor selection, held-key ownership, kit audition and boundary swaps with zero, one and multiple kits. Revisit the layout if dense arrangements or staged scores exceed the audio budget.
