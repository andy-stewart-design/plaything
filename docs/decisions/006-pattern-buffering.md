# 006 — Prepare upcoming patterns ahead of playback

**Status:** Proposed · [Architecture](../architecture.md)

## Problem

A finite step pattern can repeat indefinitely, but it repeats the same decisions. Suppose a hi-hat has a 60% chance of playing on each eighth note. Rolling once when the program is evaluated produces one fixed groove. Rolling again for each bar produces an evolving part.

SLOOP’s arpeggiator has random behavior, but ordinary pattern steps do not have independent per-drum-hit probability. We want variation without adding every generator to the firmware.

## Proposed handoff

| When                | TypeScript                                            | Firmware                                                          |
| ------------------- | ----------------------------------------------------- | ----------------------------------------------------------------- |
| During bar N        | Evaluate the next interval, including random choices  | Play the active pattern                                           |
| Before the boundary | Send a complete replacement for the intended interval | Stage it without changing the active steps                        |
| At the boundary     | No callback is required at this instant               | Switch to the prepared data before firing the first affected step |

This is a double-buffering model. A bar is an example, not a decision about the unit of exchange. The [composition IR](005-fluid-and-intermediate-representation.md) could generate many such intervals without storing an entire piece in the firmware.

## What the scratchpad tests today

For direct edits, the [worklet](../../packages/sloop/assets/preview-worklet.js) compares the latest snapshot with its previous one and writes differences into the **active** tracks. The previous snapshot is for detecting changes, not a second playable pattern. Sending the next bar early could change the current bar; waiting until the playhead reports step zero could miss its first note.

For explicit [score replacements](../../packages/sloop/README.md#applying-a-complete-score), the worklet now holds one pending snapshot separately. It checks the firmware clock between render blocks and applies the latest score before the first events of the next global bar. The main thread gets an acknowledgement, not a recurring bar callback. This tests manual replacement, not continuous generation of evolving parts.

## Open questions and reasons to revisit

- Should swaps follow a shared bar, each track’s loop, or an explicit musical position? A seven-step bass loop need not restart with a sixteen-step drum loop.
- How far ahead should we prepare? If data is late, should the current pattern repeat? How should stale results be discarded after an edit or restart?
- Which state crosses the boundary, especially held notes, ties, active locks and arpeggiator state?

Before adopting this approach, verify that a late main-thread update cannot cause a partial pattern, a missed first hit or an unintended retrigger. Revisit double buffering if one pending interval cannot provide enough lead time.
