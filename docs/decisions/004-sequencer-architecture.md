# 004 — Coordinate TypeScript composition with the native sequencer

**Status:** Accepted · [Architecture](../architecture.md)

## Decision

**TypeScript decides what to play. SLOOP decides when to play it.**

The grid and JavaScript scratchpad use the [instrument API](003-typescript-api-boundary.md) to prepare concrete steps. SLOOP’s native sequencer advances each track against rendered audio frames and executes note gates, ties, slides, ratchets and parameter locks. We use this clock for [bar-aligned score changes](006-pattern-buffering.md) too.

This division works without a second scheduler or a particular composition language. The proposed [Fluid composition IR](005-fluid-and-intermediate-representation.md) could produce the same steps.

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
- With the [sequenced arpeggiator](../../packages/sloop/README.md#sequenced-arpeggiator) enabled, each note step supplies a held chord to the native arp. Ties extend it and rests release it. This input is separate from live keys and the arp runs at its own subdivision of the firmware clock.
- The [transport reports](../../packages/sloop/README.md#transport-and-state) show what has already rendered. They are useful for display, not for triggering notes or detecting every loop boundary.

## Open questions and reasons to revisit

Which subdivisions and gate lengths must compile exactly? What should happen when an expression cannot be represented without retriggering notes or changing timing? Revisit native sequencing if common musical phrases require those compromises. [Pattern buffering](006-pattern-buffering.md) changes when a score takes effect, not which note durations it can express.
