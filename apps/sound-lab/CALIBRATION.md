# Sound Lab preset calibration

**Matched** applies a fixed gain after each complete instrument, not a compressor. **Raw** removes both that gain and your fine trim. Neither mode changes notes, modulation, effects, the patch's response to velocity or its internal drive. Level is the final listening volume in both modes. These are the lab hosts' outputs, not a recreation of the official demos' volume knobs.

## Results

Node 24, 44.1 kHz, [SLOOP 3 `74f5a83`, LOOM-8 `052be23` and PEAK `044211b`](../../docs/research/sound-inventory.md). All 551 presets retained in Sound Lab produced measurable output. Raw levels ranged from −47.37 to −10.22 dB on this test. After calibration 543 were within 1 dB of the target and 549 within 3 dB. The two further out were LOOM `rumble` and PEAK `RISER`, both at the boost limit. These are **in-sample measurements**, not independent listening results.

| Sound                   | Raw weighted level | Fixed trim |
| ----------------------- | -----------------: | ---------: |
| LOOM Knit · dirty reese |          −27.84 dB |   +3.84 dB |
| PEAK · REESE            |          −13.33 dB |  −10.67 dB |
| SLOOP ANALOG · REESE    |          −27.97 dB |   +3.97 dB |
| LOOM Knit · reese       |          −22.34 dB |   −1.66 dB |
| LOOM Knit · dusty pad   |          −23.35 dB |   −0.65 dB |
| LOOM Knit · juno pad    |          −21.18 dB |   −2.82 dB |
| LOOM Rayon · mellow ep  |          −27.25 dB |   +3.25 dB |

That puts `dirty reese` about **14.5 dB below PEAK REESE** before matching. It also measures 5.5 dB below LOOM's other `reese`. Both differences disappear to within rounding on the calibration inputs. Compare them at your usual bass register and listening level before deciding if they feel equally loud.

## Reproduce

Run `pnpm --filter sound-lab calibrate` at the repository root. [The generator](scripts/calibrate.mjs) uses the checked-in catalog, the actual lab processor and the packaged WASM. No speakers or audio files are involved. Output is [a table of dB corrections](assets/trims.json) by source and zero-based native ID. Rebuild it after changes to the bank, rendering path or measurement procedure.

- Five fresh instances per sound: MIDI 36 at velocity 100, 48 at 80, 60 at 100, 72 at 120, then 60/64/67 together at 100. Each gate lasts 690 × 128 frames (~2 s); capture lasts 862 blocks (~2.5 s). No cross-preset tails. SLOOP master is unity.
- [K-weight](scripts/calibration-metrics.mjs) both channels and average stereo energy over complete 100 ms windows. Pool the five takes, excluding windows below −60 dB or more than 20 dB below the strongest. Convert the mean remaining energy to dB. This is a relative matching measure, **not** standardized integrated LUFS.
- Aim for −24 dB. Bound correction to +12/−18 dB and reduce it further if needed to keep measured sample peaks near or below 0.891 at unity listening level. Silence receives no boost. Keep that one trim across all velocities, pitches and chords.

This doesn't guarantee headroom on different playing, long attacks, stacked notes or positive manual trims. It isn't a true-peak limiter. Start low, especially before switching from Matched to Raw. **Fine trim** adds a saved per-preset correction in Matched mode; **Reset** clears only that manual correction.
