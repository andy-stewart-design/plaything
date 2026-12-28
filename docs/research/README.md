# Plaything research

Research records **what we learned**. The [architecture index](../architecture.md) records **what we decided** and which proposals are still open. A successful experiment is not an accepted decision.

| Question                                                     | Start here                                                      |
| ------------------------------------------------------------ | --------------------------------------------------------------- |
| Why not switch to Loom for eight tracks and its instruments? | [SLOOP 3 vs LOOM-8](sloop-vs-loom.md)                           |
| How far did one SLOOP instance stretch?                      | [Eight-track experiment](eight-track-experiment.md)             |
| What would it take to bring across another voice?            | [Loom synthesis engines](loom-synthesis-engines.md)             |
| Which sounds and performance features could we reuse?        | [Loom effects and other features](loom-effects-and-features.md) |
| What matched Loom, and what sounds different?                | [Jacquard experiment](jacquard-experiment.md)                   |
| What does it mean to give a parameter a signal?              | [Modulation](modulation.md)                                     |
| How does unison stack size affect level and velocity?        | [Unison gain](unison-gain.md)                                   |
| What survives a live edit or queued score swap?              | [SLOOP 3 articulation](sloop3-articulation.md)                  |

## Which implementation?

- **Plaything apps:** the [sound check](../../apps/sloop-poc/README.md) and [sequencer](../../apps/sloop-sequencer/README.md), including its scratchpad, use the temporary [SLOOP 3 API](../../packages/sloop/README.md#live-sloop-3-playback). The package root still exports SLOOP 2.
- **Plaything's SLOOP 3 assets:** the [separate browser build](../../README.md#sloop-3-firmware-migration-branch) now has eight assignable tracks, Jacquard, its filters and modulation, and effects sends. The [browser host](../../vendor/sloop3-fm1/browser/README.md) lives in the submodule. Both apps load the packaged copies.
- **Standalone SLOOP 3 POC:** a separate local project, `sloop3-poc`. The experiments below describe that project's original measurements. Their firmware changes were subsequently integrated into the browser fork. Paths like `compare.local/` in the experiment notes are relative to that project, not files required to build Plaything.

## Reading and updating the evidence

**Source inspection** describes code at a specific revision: [SLOOP 3 `c49c4b9`](https://github.com/isod89/sloop3-fm1/blob/c49c4b94cb1934c33ade4a68c4936be85817d72d/README.md) and [LOOM-8 `1e1f17d`](https://github.com/charlesvestal/fm1-loom/blob/1e1f17d47823bc87426d99e4fcecba262779bdd7/README.md) unless noted. **Measured** results apply to the specified build and workload. **Ideas and estimates** are unverified; use them to choose the next experiment, not as a delivery plan.

Keep notes short enough to answer a question. When repeating a test, record the build, workload, comparison method and limitations. Keep earlier results identifiable. Link to the relevant ADR rather than duplicating its status or turning a research note into a requirement.
