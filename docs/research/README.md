# Plaything research

Research records **what we learned**. The [architecture index](../architecture.md) records **what we decided** and which proposals are still open. A successful experiment is not an accepted decision.

| Question                                                                 | Start here                                                                                                                              |
| ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------- |
| How can we listen to the integrated runtime alongside original voices?   | [Live dry comparison](integrated-runtime.md#step-4-sound-lab-runtime-ab) · [Listening guide](../../apps/sound-lab/README.md#runtime-ab) |
| What prevents independent instruments sharing one WASM instance?         | [Integrated runtime investigation](integrated-runtime.md)                                                                               |
| Which native sound and modulation controls are missing in Sound Lab?     | [Native control audit](sound-lab-controls.md)                                                                                           |
| How close are preset levels after fixed trim?                            | [Sound Lab calibration](../../apps/sound-lab/CALIBRATION.md)                                                                            |
| Can we play the three instruments in real time?                          | [Sound Lab feasibility and limits](sound-lab.md)                                                                                        |
| What should we compare first across Plaything, LOOM-8 and PEAK?          | [Sound inventory and listening tests](sound-inventory.md)                                                                               |
| Which LOOM-8 sounds rely on stereo synthesis, inserts or shared returns? | [LOOM-8 factory bank, effects and render tests](loom.md)                                                                                |
| How does PEAK make its sounds, and can we audition them in a browser?    | [PEAK architecture, factory bank and render tests](peak.md)                                                                             |
| Why not switch to Loom for eight tracks and its instruments?             | [SLOOP 3 vs LOOM-8](sloop-vs-loom.md)                                                                                                   |
| How far did one SLOOP instance stretch?                                  | [Eight-track experiment](eight-track-experiment.md)                                                                                     |
| What would it take to bring across another voice?                        | [Loom synthesis engines](loom-synthesis-engines.md)                                                                                     |
| Which sounds and performance features could we reuse?                    | [Loom effects and other features](loom-effects-and-features.md)                                                                         |
| What matched Loom, and what sounds different?                            | [Jacquard experiment](jacquard-experiment.md)                                                                                           |
| What does it mean to give a parameter a signal?                          | [Modulation](modulation.md)                                                                                                             |
| How does unison stack size affect level and velocity?                    | [Unison gain](unison-gain.md)                                                                                                           |
| What survives a live edit or queued score swap?                          | [SLOOP 3 articulation](sloop3-articulation.md)                                                                                          |

## Which implementation?

- **Plaything apps:** the [sound check](../../apps/sound-check/README.md) and [sequencer](../../apps/sequencer/README.md) use the same [live player](../../packages/instrument/README.md#live-playback). The sequencer scratchpad evaluates a [detached score](../../packages/instrument/README.md#detached-scores).
- **Packaged SLOOP 3 firmware:** the [browser build](../../README.md#firmware) has eight assignable tracks, Jacquard with filters and modulation, and effects sends. The [browser host](../../vendor/sloop3-fm1/browser/README.md) lives in the submodule. Both apps load the packaged assets.
- **Sound Lab references:** `vendor/peak-fm1` and `vendor/fm1-loom` are pinned for comparison, not production dependencies. The [Sound Lab app](../../apps/sound-lab/README.md) includes two isolated reference builds. The [PEAK study](peak.md) and [LOOM-8 study](loom.md) include optional, isolated renderer comparisons. Each uses its own pinned base headers. Earlier Loom research uses the revision listed below.
- **Standalone SLOOP 3 POC:** a separate local project, `sloop3-poc`. The experiments below describe that project's original measurements. Their firmware changes were subsequently integrated into the browser fork. Paths like `compare.local/` in the experiment notes are relative to that project, not files required to build Plaything.

## Reading and updating the evidence

**Source inspection** describes code at a specific revision: [SLOOP 3 `c49c4b9`](https://github.com/isod89/sloop3-fm1/blob/c49c4b94cb1934c33ade4a68c4936be85817d72d/README.md) and [LOOM-8 `1e1f17d`](https://github.com/charlesvestal/fm1-loom/blob/1e1f17d47823bc87426d99e4fcecba262779bdd7/README.md) unless noted. **Measured** results apply to the specified build and workload. **Ideas and estimates** are unverified; use them to choose the next experiment, not as a delivery plan.

Keep notes short enough to answer a question. When repeating a test, record the build, workload, comparison method and limitations. Keep earlier results identifiable. Link to the relevant ADR rather than duplicating its status or turning a research note into a requirement.
