# Unison gain and velocity

**Question:** Can stack size change without also changing how hard each voice is played?

**Source inspection:** At Plaything `2c45618` (firmware `83e395a`), Unison multiplied note velocity by 0.5 for 2–7 voices and 0.36 for 8. That also affected velocity-sensitive synthesis: for example, the shared filter envelope gets an extra boost above velocity 110, a threshold unison couldn't reach. The comparison build changes [voice startup and mixing](../../vendor/sloop3-fm1/engine/sound.c) to pass the original velocity and multiply each member's output by `1 / sqrt(n)` for the effective stack size at attack. This estimates equal power for uncorrelated voices, not equal perceived loudness or constant peaks.

## Measured: packaged SLOOP 3 WASM

Before and after the change, Node 24, 44.1 kHz. ANALOG / Mono Bass, 110 BPM, level 80, cutoff 85, resonance 45, sustain 100, release 30, time glide 64, last-note priority, unison detune 55. Eight bars of sixteenths, repeating MIDI pitches 36, 43, 46, 48, 39 at steps 0, 4, 6, 8, 12 with durations 5, 3, 3, 5, 3. Stereo RMS in dBFS, velocity 100:

| Voices | Mono   | 2      | 3      | 4      | 5      | 6      | 7      | 8      |
| ------ | ------ | ------ | ------ | ------ | ------ | ------ | ------ | ------ |
| Before | −23.19 | −26.05 | −24.21 | −23.33 | −22.33 | −21.86 | −21.14 | −23.31 |
| After  | −23.19 | −23.07 | −22.98 | −23.33 | −23.29 | −23.59 | −23.52 | −23.47 |

The spread across stack sizes fell from 4.91 to 0.61 dB. **Four voices still use 0.5 gain.** Their first 180 ms measured −24.14 dBFS in both renders, versus −21.85 for mono. Phase cancellation and beating still matter. No full-scale samples in the bassline tests at either velocity 100 or 127.

## Limits and checks

- The [native sound test](../../vendor/sloop3-fm1/tests/sound_test.c) isolates the first, unspread member at zero detune. At velocity 127 its pre-mixer waveform and peak estimate match the scaled solo reference for both ANALOG and FM6, for every stack size from 2 to 8.
- All 172 unedited factory synth presets produced identical PCM before and after in a two-note comparison (MIDI 60 then 67, velocity 100, 130 blocks each).
- Headroom probe: all 172 presets, MIDI 60 at velocity 127, level 80, 2/4/8 voices, detune 0/55, 192 blocks per trigger. In fresh WASM instances only LOFI / Chip Noise engaged the limiter (4 and 8 voices before; 2, 4 and 8 after). No full-scale samples in those isolated renders. Reusing an instance with Panic between tests produced full-scale samples in two Chip Noise cases both before and after. This is not a clipping guarantee or a hardware performance test.
