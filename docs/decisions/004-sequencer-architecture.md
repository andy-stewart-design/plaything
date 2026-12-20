# 004 — Coordinate TypeScript composition with the native sequencer

**Status:** Proposed · [Architecture](../architecture.md)

## Proposal

**Fluid decides what to play. SLOOP decides precisely when to play it.**

The native sequencer already plays the demo. The proposal is to keep it responsible for timing when we add programmable composition, rather than introduce another sequencer.

TypeScript would evaluate musical expressions, resolve randomness and compile a bounded interval into concrete steps. SLOOP would advance each track against rendered audio frames and execute note gates, ties, slides, ratchets and parameter locks. The arpeggiator operates on held notes, so it needs an explicit input model rather than being treated as another step flag.

## Alternatives considered

| Approach                                              | Benefit                                             | Tradeoff                                                                                                |
| ----------------------------------------------------- | --------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Main-thread lookahead with timestamped worklet events | Flexible note onsets and durations                  | Needs a new event queue, sufficient lookahead and a way to invalidate scheduled events after live edits |
| Custom sequencer inside the worklet                   | Full control over musical timing and representation | Reimplements native playback behavior and adds work under the audio deadline                            |
| Generate everything inside SLOOP                      | Keeps composition close to playback                 | Moves programmable transformations and random choices into firmware                                     |

A lookahead scheduler can be just as precise if events arrive in time. The reason to prefer SLOOP is to reuse its musical behavior without depending on timely main-thread callbacks for each note.

## Where the model fits and where it breaks

Earlier Fluid work already derived step grids from patterns before compiling timed events. The issue is whether SLOOP can represent the resulting timing, not whether a grid is inherently too restrictive.

- Current capacity: 1–64 steps per track, four notes per synth step, 24 distinct step/parameter locks per track. These are potential firmware changes, not promises to expand the limits.
- A chord shares step timing. A tie extends the preceding group. Holding C for seven steps while adding G on step five with its own independent release is **not** equivalent to a sequence of chord steps and ties. Switching the synth to polyphonic mode does not fix this.
- The [transport reports](../../packages/sloop/README.md#transport-and-state) show what has already rendered. They are useful for display, not for triggering notes or detecting every loop boundary.

## Open questions and reasons to revisit

Which subdivisions and gate lengths must compile exactly? What should happen when an expression cannot be represented without retriggering notes or changing timing? Revisit native sequencing if common musical phrases require those compromises. The [buffering proposal](006-pattern-buffering.md) addresses piece length, not independent note durations.
