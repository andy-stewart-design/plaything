# 008 — Generate successive patterns during playback

**Status:** Proposed · [Architecture](../architecture.md)

## Problem

Give a hi-hat a 60% chance of playing on each eighth note. Rolling once when the user presses Run produces a random groove that repeats exactly. Rolling again for each bar produces an evolving part. A deterministic rule, such as adding a fill every fourth bar, needs the same ability to advance without another Run.

## Proposal

Let TypeScript prepare the next interval while SLOOP plays the current one. A generator could use the musical position and an optional seed to produce concrete steps. The existing [score buffer](006-pattern-buffering.md) would handle the swap; the [native sequencer](004-sequencer-architecture.md) would still time the notes.

The worklet currently acknowledges a queued swap. It does not report every bar. A generator needs enough notice to prepare the next pattern, even when the current pattern repeats unchanged.

## Alternatives

- Precompute a longer pattern. This works for short cycles but eventually repeats the same choices.
- Add probability to firmware steps. This handles individual hits but puts more complex rules, such as choosing one of several fills, in the audio engine.

## Open questions

- How far ahead should generation run, and what signals that the next interval is needed?
- If a result misses its intended bar, should we skip it or play it late? How do edits and transport restarts invalidate outstanding work?
- Should variation follow the global bar or each track’s loop? How do a seed and musical position reproduce the same choices after a restart?

Test these choices with a repeating groove, a seeded variation and a deliberately late result before committing to a generator API.
