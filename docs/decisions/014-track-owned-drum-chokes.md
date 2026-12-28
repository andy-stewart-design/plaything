# 014 — Keep drum choke relationships on the track

**Status:** Proposed · [Architecture](../architecture.md)

## Problem

A choke tells one drum hit to cut short another sound that's still ringing. Switching from an 808 to a 909 should let a musician compare sounds without changing how the pattern plays.

SLOOP 3 currently hardcodes one directional rule: the closed hat (MIDI 42) and pedal hat (44) choke the open hat (46) on the same track, not the reverse. A second closed-hat attack from a ratchet can therefore cut off an open hat that started on the same step. See the [pad rules](../../vendor/sloop3-fm1/engine/drum.c) and [voice handling](../../vendor/sloop3-fm1/engine/sound.c). Programmable chokes are not yet implemented.

## Proposal

**The track owns its choke relationships, not the kit or pad patch.** Identify pads by their drum MIDI numbers. Loading or resetting a kit, including switching between synthesized and sampled kits, must preserve explicit rules. Resetting a pad's sound must not change them either.

- Keep the existing hat behaviour by default. An explicit choice to choke nothing is distinct from using the default.
- Support directional rules and mutual groups. For example, two kicks (35 and 36) can silence each other without changing the hat rules. A hit never chokes a pad on another track, even when both tracks use the same kit.
- Store the rules in the track's score data. A complete score replacement uses the incoming track's rules, not hidden state from the previous score. Changing a kit within a score is not a score replacement.
- Firmware applies the rules on each actual attack, including live auditions and ratchet repetitions. Editing a rule alone does not silence a sounding voice.

## Consequences and open questions

Two tracks can use the same sounds with different articulation. Storing rules in the kit would couple sound selection to performance and lose that independence. Preserving rules does not preserve voices across a kit load: [ADR 013](013-preserve-sounding-gestures.md) still applies.

The TypeScript syntax, how overlapping groups and directional edits combine, and whether rules survive a [switch to a synth and back](011-eight-assignable-tracks.md) remain open.
