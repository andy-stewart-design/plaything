# PEAK: what makes the factory sounds work?

[Research](README.md) · [Instrument vision](../instrument-vision.md) · [PEAK 0.18.2, `044211b`](https://github.com/infoarchivio01-cpu/peak-fm1/tree/044211bfa3d8c5371535c0d6480af5bb76f5a995)

**PEAK is one hybrid synthesizer, not a different engine for each category.** The same voice can play a driven bass, a wavetable choir, a velocity-sensitive electric piano or a synthesized kick. The strongest reason to audition it alongside Knit and Jacquard is the interaction between its oscillators, modulation, stereo voices and effects.

**We can audition it without porting it into Plaything first.** In an isolated experiment, the original DSP rendered all 255 factory entries in Chromium. The stereo samples matched the native host build. This is evidence for a Sound Lab reference, not a listening verdict, hardware comparison or production integration decision.

## What the bank actually uses

**Measured from expanded presets.** The [factory loader](../../vendor/peak-fm1/app/dsp/presets.c#L432-L531) returns 254 named sounds plus INIT (screen position 78). The 21 populated categories mix roles like BASS and LEAD, textures like DRONE and MOTION, and collections like DETROIT and AMB TECH. The 32 user slots are separate. Use `preset_name`, `preset_cat` and `preset_get` rather than scraping the [manual](../../vendor/peak-fm1/docs/MANUAL.md#L415-L503): its final four category headings are displaced by the empty USER category, affecting 80 entries.

A patch expands to **231 parameter bytes**. The loader starts from parameter defaults, installs common performance mappings, applies the individual recipe, then sets calibrated level and VCA gain from [per-patch tables](../../vendor/peak-fm1/app/dsp/levels.h). Even factory INIT differs from raw defaults. A list of oscillator settings or a copy of the sparse recipe alone won't reproduce a patch.

| Stored setting                           | Sounds out of 254, excluding INIT                     |
| ---------------------------------------- | ----------------------------------------------------- |
| At least one wavetable oscillator        | 71, using 15 of the 16 tables                         |
| Saw density                              | 38, including 5 with density on all three oscillators |
| Whole-voice unison                       | 5: four doubles and one four-voice stack              |
| Nonzero voice spread                     | 202                                                   |
| Voice matrix different from INIT         | 84                                                    |
| Arpeggiator enabled                      | 19, of which 17 latch                                 |
| Bus distortion / chorus / delay / reverb | 46 / 113 / 127 / 232                                  |
| Shimmer                                  | 26, all with reverb                                   |
| Serial effects order                     | 64; the remaining 190 use parallel routing            |

These are settings, not counts of perceptible differences. For example, a nonzero spread can simply pan one note to one side. A muted oscillator can still modulate another oscillator.

## Start with these sounds

**Source inspection and suggested listening tests.** Numbers are the one-based positions on PEAK, not zero-based factory IDs. The pairs isolate questions; different factory patches are not controlled A/B tests.

| Sound                                                                                                                           | How it's made                                                                                                                                  | What to try                                                                                                                                                    |
| ------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [119 REESE](../../vendor/peak-fm1/app/dsp/presets.c#L142-L143)                                                                  | Two low saws tuned −10/+10 cents, density on both, a lower sine, filter motion, drive, distortion and chorus. Mono glide, **no voice unison**. | Overlap two bass notes. Compare the full patch with the bus effects off, then with density off. Which part gives it movement?                                  |
| [71 SUPER SAW](../../vendor/peak-fm1/app/dsp/presets.c#L262) and [107 SUPER WIDE](../../vendor/peak-fm1/app/dsp/presets.c#L189) | Three dense saw oscillators and spread 110 on both. SUPER SAW spends one voice per note; SUPER WIDE spends two. Both are polyphonic.           | Hold one note, then a chord. On the **same** patch toggle unison while leaving density and spread alone. Compare against Knit's oscillator-level stereo width. |
| [3 HIGH CHOIR](../../vendor/peak-fm1/app/dsp/presets.c#L52-L53)                                                                 | Two CHOIR tables at different positions with different LFO depths, a saw and noise.                                                            | Stagger chord entries beside Jacquard Vowel Pad. Does the vowel motion follow each note or the whole chord?                                                    |
| [79 TINE PIANO](../../vendor/peak-fm1/app/dsp/presets.c#L197)                                                                   | E.PIANO table plus sine. Velocity multiplied by Envelope 1 moves the table position.                                                           | Compare soft and hard strikes with SLOOP's DIGITAL / Rhodes and FM6 / Tine EP. Listen for a change in attack colour, not just level.                           |
| [32 BROKEN MOTOR](../../vendor/peak-fm1/app/dsp/presets.c#L301-L306)                                                            | A pulse with zero direct mix level phase-modulates oscillator 2. Global sample-and-hold changes the pulse's pitch.                             | Disable the modulation route rather than turning down the already silent oscillator.                                                                           |
| [133 GLASS STAIRS](../../vendor/peak-fm1/app/dsp/presets.c#L174)                                                                | A latched arp runs over three octaves. Synced stereo delay feeds shimmer reverb.                                                               | Hold a chord, release the keys, then clear latch. Distinguish new attacks from delay repeats and the reverb tail.                                              |

## Where the sound comes from

**Source inspection.** A [voice](../../vendor/peak-fm1/app/dsp/engine.c#L586-L793) is mono up to its pan stage. The effect bus is stereo.

```text
3 oscillators + ring (1 × 2) + filtered noise
  → pre-drive → resonant filter → post-drive → amp envelope → voice pan
  → sum voices → bus distortion → chorus / delay / reverb → soft ceiling
```

### Oscillators, density and voice allocation

Each [oscillator](../../vendor/peak-fm1/app/dsp/engine.c#L263-L473) can shape a sine, fold a triangle, offset a saw copy, vary pulse width or scan a wavetable. Virtual sync remaps its own cycle. The [16 wavetable families](../../vendor/peak-fm1/app/dsp/wave.c#L35-L173) are generated from spectra, with five interpolated frames and six bandwidth levels. CHOIR and E.PIANO are not recordings.

Density adds two detuned saws per enabled saw oscillator **before the filter**. Those copies don't have independent pans or repeat all the main saw's shaping. With three dense oscillators there are three main saws plus six detuned copies, still inside one voice. By contrast, [Knit](loom-synthesis-engines.md) can distribute copies of its primary oscillator across stereo within a note. PEAK distributes **complete voices**.

[PEAK unison](../../vendor/peak-fm1/app/dsp/engine.c#L778-L987) requests 1, 2, 3, 4 or 8 voices per note independently of mono/poly mode. Spread pans stack members by position, or single voices by alternating slot. At the full eight-voice budget, a four-note chord with two voices per note fills the pool. Split mode assigns four voices to each sound. The single-core fallback has five total. Plaything's [current unison mode](../typescript-api.md#synth-voice) is monophonic: the same word does **not** describe the same allocation policy.

### Modulation and performance

- [Three envelopes and four LFOs](../../vendor/peak-fm1/app/dsp/peak.h#L19-L61): amp plus two modulation envelopes, with hold, velocity and repeat. LFOs 1–2 can run per voice or share phase while retaining per-voice fade and slew. LFOs 3–4 are global to the patch. A tempo-synced rate isn't necessarily locked to song position.
- [Voice matrix](../../vendor/peak-fm1/app/dsp/engine.c#L586-L765): 16 slots, each multiplying two sources and applying signed depth to a destination. Contributions add to one another alongside dedicated envelope and LFO paths. For TINE PIANO, replacing Shape with a single envelope would lose the velocity dependence. A further [four FX slots](../../vendor/peak-fm1/app/dsp/engine.c#L1698-L1733) use the last-started voice for note-dependent sources, not an average over a chord.
- “FM” here is audio-rate phase modulation, not FM6's operator architecture. Oscillators can feed 1 → 2 → 3, with 3 → 1 delayed by a 16-frame control tick. Noise can also modulate oscillator 1. Oscillator 3 and noise can modulate the 12/24 dB low-, band- or high-pass filter at audio rate.
- The four home macros are fixed: Timbre changes oscillator shapes, Motion affects modulation and drift, Soft changes amp attack/release, Space affects delay and reverb. They are separate from the two Animate sources. The [factory mappings](../../vendor/peak-fm1/app/dsp/presets.c#L512-L531) include wheel vibrato, pressure and Animate 1 on the filter, and Animate 2 on delay/reverb. Every factory FX matrix matched INIT; custom FX routings are possible but not necessary to explain this bank's variety.
- [Sequencer automation](../../vendor/peak-fm1/app/dsp/seq.c#L169-L225) writes parameter bytes on four lanes, can interpolate, and holds through empty steps until another value or restoration. This is different from Plaything's temporary step locks over a continuing [signal assignment](../decisions/012-modulation-as-parameter-values.md). Preserve the native arp when judging a patch; don't feed it an already arpeggiated phrase.

### Why the effects matter

[Parallel mode](../../vendor/peak-fm1/app/dsp/fx.c#L464-L501) feeds the same distorted dry bus to chorus, delay and reverb. Six serial orders instead pass dry **plus earlier returns** to the next stage. Of the 64 serial patches, 55 choose delay → chorus → reverb and 9 choose chorus → delay → reverb. A stage may have zero return. A single shared reverb send cannot describe the difference.

The [delay](../../vendor/peak-fm1/app/dsp/fx.c#L95-L153) has filtered feedback, stereo time ratios and time slew. Long synced intervals halve until they fit the 1.39 s line. The [reverb](../../vendor/peak-fm1/app/dsp/fx.c#L258-L348) uses mono input, diffusion and an eight-line modulated network with stereo taps. Shimmer pitch-shifts the tail up an octave **inside** the feedback path.

[Second sound](../../vendor/peak-fm1/app/dsp/fx.c#L382-L461) is a second patch, not a second engine design or an independent rack. The parts have separate distortion and send amounts, but the first owns the common processors and order. The second also bypasses the native arp. Use single-sound mode for an isolated reference. Don't treat a patch reload as a reset: tails and other state can persist.

## Measurements: what survives without effects?

The [offline probe](peak/probe.c) used the original PEAK DSP, fresh state per take, 44.1 kHz and 689 blocks of 128 frames (88,192 stereo frames, about two seconds). Input was either MIDI 60 or simultaneous 60/64/67, velocity 100, 120 BPM. Release and latch-off at frame 22,016. Native arp settings remained active; no sequencer playback. Both voice jobs ran serially with the eight-voice budget.

**Factory** kept the entire patch. **Dry** set bus distortion, chorus, delay and reverb amounts to zero, neutralised Space and disabled the four FX modulation depths. It kept oscillator interactions, both voice drives, filter, pan, factory calibration and output ceiling. Zeroing just the return knobs isn't a general bypass. The stock [renderer's `raw` flag](../../vendor/peak-fm1/app/tests/render.c#L47-L65) does nothing at this pin.

| Input      | Dry: L/R similarity below 0.99 | Factory: below 0.99 | Factory and dry byte-identical |
| ---------- | -----------------------------: | ------------------: | -----------------------------: |
| One key    |                       17 / 254 |           220 / 254 |                       12 / 254 |
| Three keys |                      198 / 254 |           226 / 254 |                       12 / 254 |

Similarity is `sum(L × R) / sqrt(sum(L²) × sum(R²))` over the full take. Copies of one mono waveform panned at different gains score 1. The threshold is descriptive, **not** a perceptual width test. An arp can turn one held key into several attacks.

The difference is easy to miss if you only audition chords. **SUPER SAW** measured 1.000 dry on one key but 0.769 dry on three. **SUPER WIDE** was already 0.461 dry on one key. Many patches get different left/right waveforms from effects on single notes and from voice placement on chords. Test both before attributing width to oscillator density.

### Browser feasibility

- **Native versus Node WASM:** [byte comparison](peak/compare.mjs) matched all 1,020 takes (255 entries including INIT × two inputs × two FX settings). All channels had finite, nonzero energy.
- **Chromium 153.0.8010.12:** a separate muted, serverless check compared the stereo Float32 buffer digests of all 255 single-key factory takes with native. All matched. Median offline time for patch preparation and rendering was 3.5 ms per take, 95th percentile 4.7 ms, excluding module creation. The WASM file was 110,564 bytes with 2 MiB fixed memory including the capture buffer.
- **Test conditions:** Apple M5 Max, macOS 26.6.2, Apple clang 21, Emscripten 7.0.5-git, Node 24.21.0. Both builds used the pinned `fm1-base` host headers. An initial substitute using system math matched only 6 of 255 single-key factory takes exactly. Keep the original math in the reference.
- **Limits:** this compares builds of the DSP host, not FM-1 hardware or the full firmware app. It omits the app's master gain and device conversion. No listening, long-tail, live AudioWorklet deadline or eight-track performance test. The [site's demo](../../vendor/peak-fm1/site/src/main.js#L63-L105) uses recordings and an external firmware emulator; neither was used here.

## What to try next, not a production decision

Start Sound Lab with **one isolated stereo reference**. Use the actual patch loader, record the firmware pin and factory index, and retain original levels alongside a loudness-matched comparison. Give each independent take fresh state. Hold notes long enough to hear slow motion and capture tails separately. Compare one key, staggered chords, overlap, soft/hard attacks and controller gestures. Include a third bypass that keeps bus distortion to distinguish drive from space.

If a sound earns its place, identify what must survive: the generator, per-note modulation, voice allocation, stereo bus, effects order or the complete patch. Then test those requirements against [one shared production runtime](../decisions/010-extensible-synthesis-engines.md). The reference is not a second production player or a commitment to keep all 254 presets.

## Reproduce the offline comparison

Optional research only. No Plaything build or install step uses PEAK. The checkout pins [`fm1-base` at `6701f09`](https://github.com/charlesvestal/fm1-base/tree/6701f09b64f5ae2ec0f1a79f69b8b72af5f19bd5). The test used `plat.h`, `plat_uid.h` and `fastmath.h` from its `include/` directory in a temporary directory. On a fresh checkout, initialise the nested submodule or set `PEAK_INCLUDE` to those headers. Run from the Plaything root in Bash with Node 24, clang and Emscripten:

```bash
# Fresh checkouts only, when not supplying PEAK_INCLUDE:
# git submodule update --init vendor/peak-fm1
# git -C vendor/peak-fm1 submodule update --init fm1-base
src=vendor/peak-fm1/app/dsp
inc=${PEAK_INCLUDE:-vendor/peak-fm1/fm1-base/include}
probe=docs/research/peak
out=$(mktemp -d)
args=(-O2 -ffp-contract=off -std=gnu99 -DPLAT_HOST -I"$inc" -I"$src" "$probe/probe.c" "$src"/*.c -lm)
clang "${args[@]}" -o "$out/probe"
emcc "${args[@]}" --no-entry -sMODULARIZE -sENVIRONMENT=web,node \
  -sFILESYSTEM=0 -sMALLOC=none -sINITIAL_MEMORY=2097152 -sSTACK_SIZE=65536 \
  -sEXPORTED_FUNCTIONS=_take -sEXPORTED_RUNTIME_METHODS=HEAPU8 -o "$out/peak.mjs"
node "$probe/compare.mjs" "$out"
```

Run `"$out/probe"` without arguments to inspect the expanded catalog as TSV. The comparison does not save recordings. The [PEAK author](../../vendor/peak-fm1/README.md#L47-L54) credits the Novation design as a reference and describes the code, wavetables and patches as original. PEAK and its base are MPL-2.0. Preserve notices and make the corresponding covered source available if distributing a build; check [license terms](../../vendor/peak-fm1/LICENSE) and asset provenance separately before reuse.
