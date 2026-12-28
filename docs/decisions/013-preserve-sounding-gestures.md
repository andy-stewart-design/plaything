# 013 — Replace what plays next without cutting sounding gestures

**Status:** Accepted · [Architecture](../architecture.md)

## Problem

An immediate edit or next-bar score swap should replace future events, not restart the instrument. But letting everything from the old pattern continue would also leave stale locks and could invent a slide from an event that never sounded.

## Decision

- **Locks belong to the current nominal step.** Reconcile them immediately against the installed pattern, including on rests and in one-step loops. Do not wait for a trigger, another step, or a playhead report. A numeric lock overrides the rendered value after modulation without replacing the assignment or resetting its phase. Removing it reveals the current assignment and motion, not a cached sample. Strip targets retain their normal smoothing during playback.
- **Play initializes quiet tracks.** On stopped → Play, start each unoccupied track at its effective level, pan, sends and strip filter, including step-zero locks. Keep smoothing on a track with a live voice, release, fading voice or running local effect. Old and new voices share that strip: a new attack can hear the ramp, but the existing sound isn't cut. Shared effect returns do not occupy a track.
- **Already-triggered gates and ratchets belong to the sounding gesture.** Keep their latched deadlines on unchanged sounds across immediate edits and queued swaps, including division and swing changes or removal of their source event. Deadlines are in sequencer time, so they still follow tempo. Loading a preset, changing kind, changing synth voice mode or changing the effective unison stack size cuts that slot's voices and cancels its repeats; sequence mute and Stop release sequenced gates and cancel repeats, and Panic also silences tails and effects. These are not requests to keep every voice alive: normal retriggering and voice stealing still apply.
- **Voice allocation changes are local.** A change of mode or effective unison size invalidates the old held-note and slide bookkeeping. Keep the pattern, locks, sends and clock intact. A polyphony limit change instead governs future allocations. Glide, priority, detune and inactive settings don't restart notes. See [synth voice](../typescript-api.md#synth-voice).
- **Slides combine a sounding source with an incoming destination.** Keep outgoing slide intent only while the owning sequenced mono voice is eligible under its latched gate. A destination must actually trigger, using the installed pattern's event and condition. Never infer a source from a preceding step in the incoming pattern, a skipped trigger, a live key or a released or stolen voice. An incoming event's `slide` describes its own outgoing intent, not how it arrives.

The [imperative API](../instrument-api.md) describes an instrument, not app policy. Its callers decide what to edit, when to queue a score and how to present destructive operations. Audition is a separate live action, not a pattern edit or a source of sequenced slide intent. The apps are proofs of concept; the direction is code-first, not fidelity to either demo's UI. [ADR 009](009-sloop-3-migration.md) remains proposed.

## Consequences and alternatives

Releasing every voice on every edit is simpler but makes pattern editing interrupt the performance. Retaining the old pattern until every gesture finishes delays unrelated edits and makes rests and locks stale. Instead the browser host keeps bounded runtime gesture state alongside the editable pattern. The score contains neither pending repeats nor sounding voice identity. The [source note](../research/sloop3-articulation.md) describes the implementation, not a new timing measurement. Revisit if another articulation needs more history than the sounding gesture and the incoming event.
