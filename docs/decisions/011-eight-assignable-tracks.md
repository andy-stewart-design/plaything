# 011 — Make eight instrument tracks freely assignable

**Status:** Accepted · [Architecture](../architecture.md)

## Problem

With a single dedicated drum track, all 16 pads share one clock. A second kit with a five-step loop should be able to play against a sixteen-step kick without a second transport. The [eight-track experiment](../research/eight-track-experiment.md) demonstrated this on SLOOP 3's existing eight mixer strips.

## Decision

For the [SLOOP 3 migration](009-sloop-3-migration.md), address **eight stable slots**, numbered 1–8 in TypeScript and 0–7 in firmware. Start with seven synths and a kit on track 8. No slot is permanently reserved. A kit is one instrument with 16 lanes, not 16 tracks.

The [browser host](../../vendor/sloop3-fm1/browser/README.md) implements this layout; hardware retains its original five sequencer tracks. The following are implications for the proposed API, editor and score migration, not features of the current SLOOP 2 apps:

- `track.instrument()` inspects the current `Synth | Drums` without changing it. `track.instrument("synth")` and `track.instrument("drums")` select the kind and return the corresponding typed handle. Requesting the current kind is idempotent: no preset reload, event removal or reset of sound edits.
- The track owns the pattern; the instrument determines how to edit it. A synth exposes `engine(name, preset?)`, `preset(name)`, parameters and `step(i).note(...)`. Drums expose `kit(name)` and `step(i).hit(...)`. Invalidate old instrument and step handles on reassignment. TypeScript distinguishes the two interfaces but cannot detect a change made through another handle.
- Each slot retains its handle, mixer level, pan, mute, length, division and clock phase across role changes. Report playheads in slot order. All slots share one voice budget.
- On a live switch between kinds, clear that slot's sounding voices, events (including hidden steps) and incompatible locks. Load the new kind's default sound and use its send defaults wherever the track has no override. The editor should confirm a destructive change. Changing sounds within a kind preserves compatible events.
- **Sounds supply send defaults; tracks own overrides.** Resolve chorus, delay and reverb independently. An explicit number, even zero or the current default, survives sound reloads, preset or kit changes, and kind changes regardless of call order. Omitted keys retain their overrides on a track edit; `null` releases one key or the entire map. Temporary step locks take priority over resolved base sends. See [track send overrides](../instrument-api.md#track-send-overrides).
- For a [complete score replacement](006-pattern-buffering.md), validate the incoming role and events together. Load changed sounds **before** installing the incoming pattern and final settings. Copy incoming send overrides wholesale, including for queued snapshots; do not merge them with live overrides. Do not clear or restart unaffected tracks.

## Alternatives and consequences

Letting preset loads overwrite sends made the result depend on whether a caller configured the track or selected the sound first. Keeping only the resolved numbers also loses the difference between following a default and explicitly choosing that same value. Keep that distinction in the score; only the resolved numbers need to reach the audio thread.

Four synths plus drums matched the original SLOOP 3 host. Seven plus a fixed kit would be simpler but still precludes independent kit clocks. Per-lane clocks are a separate feature. Eight slots cost more sequencer memory and do not guarantee more simultaneous voices.

## Open questions and when to revisit

The [new interface](../instrument-api.md) uses explicit slots. Whether to retain the old `.drums` alias for saved scripts is a migration question. Never silently retarget it to another kit or convert a synth just to inspect it. Verify editor selection, held-key ownership, kit audition and boundary swaps with zero, one and multiple kits. Revisit the layout if dense arrangements or staged scores exceed the audio budget.
