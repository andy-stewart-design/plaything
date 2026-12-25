# 006 — Buffer one score for the next global bar

**Status:** Accepted · [Architecture](../architecture.md)

## Problem

A live edit changes the active pattern immediately. Sending a replacement early can change the current bar; waiting for a playhead report can miss the next bar’s first note. Track loops also need not wrap together.

## Decision

Keep one pending [score](../../packages/sloop/README.md#applying-a-complete-score) in the audio worklet, separate from the active [native sequencer](004-sequencer-architecture.md) state.

1. The scratchpad evaluates the whole program immediately against a fresh score. A successful **Next bar** run during playback sends a complete snapshot. A newer successful run replaces the pending one; a failed evaluation leaves both scores alone.
2. Between render blocks, the worklet checks the firmware clock for a global 4/4 bar crossing. Before rendering the new bar’s first events, it applies only the differences from the **current live state**, including any intervening grid edits.
3. The worklet acknowledges the swap so the UI can update. No main-thread callback is needed on the downbeat.

## SLOOP 3 implementation

The decision above describes the SLOOP 2 scratchpad path. The separate [SLOOP 3 player](../../packages/sloop/README.md#live-sloop-3-playback) uses `apply(score, { quantize: "bar" })` and reports queue state through `change` and `queued`. Its versioned worklet splits the native sequencer advance within the crossing block rather than waiting for the next render. See [ADR 009](009-sloop-3-migration.md#replacing-a-playing-score). Both apps now use the temporary SLOOP 3 player. The sequencer scratchpad defaults to **Next bar** while playing; the package root still exposes SLOOP 2. [ADR 013](013-preserve-sounding-gestures.md) specifies how SLOOP 3 handles locks and sounding gestures at either an immediate edit or a queued boundary.

## Consequences

- The transport keeps running. A seven-step bass loop continues in phase across a sixteen-step drum bar instead of restarting at step zero.
- A score that misses the boundary waits for the next one. **Immediate** supersedes any queued score. While stopped, replacements apply immediately. Stop and Panic also apply a waiting score without starting playback.
- The worklet’s previous snapshot is a comparison baseline, not a second playable pattern. Keeping a separate pending snapshot avoids duplicating the firmware sequencer.

## When to revisit

Revisit the single slot if we need to queue several future changes, target a specific bar or follow individual track wraps. [Continuous pattern generation](008-continuous-pattern-generation.md) is a separate proposal about how to prepare successive scores.
