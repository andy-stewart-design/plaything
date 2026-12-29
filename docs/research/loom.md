# LOOM-8: what makes a sound worth keeping?

[Research](README.md) · [Instrument vision](../instrument-vision.md) · [PEAK comparison](peak.md) · [LOOM-8 `052be23`](https://github.com/charlesvestal/fm1-loom/tree/052be23ee0eec5adaa0196c2691715b8cbaf1493)

**Start with two Knit pads.** `dusty pad` spreads four saws across stereo inside a single note. `juno pad` uses one main oscillator and a Juno chorus insert. Both send to the project's reverb. If we audition only the dry generators, we miss what the second patch does. If we audition only the finished patches, we can mistake an effect for a reason to keep an engine.

**A standalone browser reference is feasible.** We rendered all 138 factory sounds that don't require sample media, including their inserts, shared returns and master. Chromium matched the native host output for all 138 single-key takes. This is a numerical comparison, not a listening verdict or a production port. The sample engines and kits are outside that result.

## What the factory bank contains

**Measured from the pinned source.** We decoded [LOOM's compressed presets](../../vendor/fm1-loom/app/dsp/synth.c#L7514-L7597) and checked all 80 stored fields of each sound against the [generator's full table](../../vendor/fm1-loom/tools/gen_presets.py). There are **176 presets across 12 engines**, plus **11 kits** in a separate bank. A musical role is a tag, not an engine. Both `chord` tags belong to Bellows, not Tartan. And `acid` is a Knit patch; `acid line` uses the dedicated Acid engine. For a reproducible comparison, record the revision, engine and exact patch name.

| Engine                                                             | Presets | Distinguishing mechanism and a first comparison                                                                                                                                                                  |
| ------------------------------------------------------------------ | ------: | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Knit](../../vendor/fm1-loom/app/dsp/synth.c#L901-L955)            |      42 | Stereo oscillator stacking, PWM, drift, sync and cross-modulation. Compare `dusty pad` with PEAK SUPER SAW on one held key before trying chords.                                                                 |
| [Rayon](../../vendor/fm1-loom/app/dsp/synth.c#L609-L752)           |      20 | Two-operator FM with feedback, a velocity-sensitive tine and optional second pair in Stack or Layer. Compare `mellow ep` at different velocities with SLOOP DIGITAL / Rhodes, FM6 / Tine EP and PEAK TINE PIANO. |
| [Tartan](../../vendor/fm1-loom/app/dsp/synth.c#L2075-L2290)        |      16 | Four oscillator slots make a chord inside a note. Rotate the voicing or morph levels and pans on `tartan`. A three-key input is not a three-note output.                                                         |
| [Jacquard](../../vendor/fm1-loom/app/dsp/synth.c#L518-L607)        |      14 | Wavetable Scan, Bend and Ripple. Compare staggered notes on `morph pad` with [Plaything's adaptation](jacquard-experiment.md), then compare `octave pad` with and without Tape.                                  |
| [Lace](../../vendor/fm1-loom/app/dsp/synth.c#L1817-L2066)          |      14 | Up to 12 resonant modes, nine materials, mallet/noise/bow excitation. Change strike position and stereo spread on `kalimba`; restrike a ringing `church bell`. Compare with SLOOP PHYS.                          |
| [Bellows](../../vendor/fm1-loom/app/dsp/synth.c#L753-L879)         |       9 | Six organ partials and pedal. The rotor changes pitch and amplitude in mono. Compare `harmonium` with SLOOP WHEEL rather than assuming a stereo cabinet.                                                         |
| [Cane](../../vendor/fm1-loom/app/dsp/braids.h#L623-L642)           |       8 | Pluck, bow, reed, flute, bell and drum models. Compare damping and sustained excitation on `koto`, `bowed` and `reed lead` with PHYS.                                                                            |
| [Acid](../../vendor/fm1-loom/app/dsp/synth.c#L3527-L3600)          |       8 | Dedicated monophonic 303 articulation and filter. Compare velocity 111 vs 112 for accent, then explicit slide against Knit `acid` and SLOOP ANALOG / Acid 303.                                                   |
| [Voile](../../vendor/fm1-loom/app/dsp/braids.h#L644-L805)          |       7 | VOSIM, vowel, choir and whisper models. Try `ooh choir` and `whisper pad` beside SLOOP VOICE, Jacquard and PEAK HIGH CHOIR.                                                                                      |
| [Sample](../../vendor/fm1-loom/app/dsp/synth.c#L2302-L2345)        |      18 | Pitched playback, independent loop bounds, reverse and ping-pong. Requires bank data.                                                                                                                            |
| [Slice / Break](../../vendor/fm1-loom/app/dsp/synth.c#L3312-L3384) |      11 | Grid or custom cuts, bar-aware playback rate. Varispeed changes pitch; this isn't pitch-preserving time stretch.                                                                                                 |
| [Tulle](../../vendor/fm1-loom/app/dsp/synth.c#L1367-L1562)         |       9 | Granular playback with per-grain pan, skewable window, spray and reverse probability. Compare with SLOOP GRAIN on the same original recording.                                                                   |

The last column combines **source inspection** with **proposed auditions**. The render test below did not exercise each suggested edit.

### What changed since the earlier research?

Compared with [`1e1f17d`](https://github.com/charlesvestal/fm1-loom/compare/1e1f17d47823bc87426d99e4fcecba262779bdd7...052be23ee0eec5adaa0196c2691715b8cbaf1493), the generated names, order, engines and roles were unchanged. [Six recipes](https://github.com/charlesvestal/fm1-loom/commit/243ae14) reduced Tape amount and mix for chords: `ribbon`, `dusty pad`, `glass pad`, `octave pad`, `harmonium` and `air flute`. The first three also reduced patch volume. In particular, don't use an old Jacquard render to judge the current Tape settings. Encoding, hard-pan endpoints, sample retriggering, arp rhythms and stereo export also changed. We did **not** establish audio equivalence across revisions.

## Effects: one catalog, different owners

**Source inspection.** LOOM's [19 effects plus Off](../../vendor/fm1-loom/app/dsp/efx.h#L1-L54) can occupy two serial track slots, two shared returns or a master slot. Reusing an algorithm doesn't mean reusing its settings, state or input signal.

| Scope                 | What belongs there                                                                                                                                                                                |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Factory sound         | Engine controls, voicing, octave, patch volume, filter and envelopes, modulation, both insert slots and two send amounts. Loading a preset can replace these.                                     |
| Track and performance | Mixer level and pan, player (arp, strum, hold), pattern, locks and harmony context. These aren't selected by the preset.                                                                          |
| Project               | Return algorithms, their settings and routing, group and master processing. A [fresh project](../../vendor/fm1-loom/app/project.c#L374-L405) supplies Delay and Lush S, with FX 1 → FX 2 at zero. |

LOOM's two inserts sit on the track but **travel with the sound**. That's distinct from a user-added Plaything track insert that we'd want to keep while swapping sounds. Likewise, the [Jacquard `shimmer` recipe](../../vendor/fm1-loom/tools/presets/jacquard.py#L41-L44) stores sends 0/45 and no inserts. It uses Lush S in the reference project, **not** the Shimmer algorithm.

### How often are both needed?

**Measured patch settings**, not judgements of audibility. A selected insert counts even when it's not a spatial effect. A send counts when its stored amount is nonzero.

| Bank                         | Sends only | Inserts only | Both | Neither |
| ---------------------------- | ---------: | -----------: | ---: | ------: |
| All 176 presets              |        104 |           18 |   25 |      29 |
| 138 media-independent sounds |         86 |            9 |   19 |      24 |

**129 sounds use sends** (61 to FX 1, 128 to FX 2, 60 to both). **43 sounds use inserts**. Tape is the most common insert, on 21 sounds. Only three use both slots: [Knit](../../vendor/fm1-loom/tools/presets/knit.py#L105-L159) `hoover` (Drive → Juno), `neuro` (Fold → Auto-wah) and `dirty reese` (Drive → Phaser). `dub chord` is a particularly useful ownership test: the delay is local and the reverb shared. A blanket rule to replace every delay with a shared send would change this patch.

### What a send doesn't reproduce

- On the usual [synth bus](../../vendor/fm1-loom/app/dsp/synth.c#L6087-L6118), the stereo sum passes through the two inserts before track gain. The sends take a mono fold; the returns are stereo. Ring can instead follow each note's pitch. Tape wow can bend oscillators upstream of its bus saturation. Turning the insert off can change the generator itself.
- [FX 1 can send its wet return to FX 2](../../vendor/fm1-loom/app/dsp/fx.c#L246-L320) before its own audible return gain. Turning down FX 1 alone doesn't necessarily silence that path. [PEAK's serial routing](peak.md#why-the-effects-matter) passes dry **plus** earlier wet returns onward. The two graphs aren't equivalent.
- [Lush S, Lush and Shimmer](../../vendor/fm1-loom/app/dsp/efx.c#L1885-L2059) use related half-rate stereo tanks. Shimmer feeds octave-shifted tail audio back into the network. Plate and nine SPU-style modes are other designs. Compare them separately on the **same input**; the factory sweep isn't a test of every effect in the catalog.
- Delay and reverb instances draw from a [shared memory pool](../../vendor/fm1-loom/app/dsp/efx.h#L38-L54). A selected slot without memory can pass dry. Changing Mix to zero is also different from selecting Off. One isolated patch doesn't establish how many simultaneous effects will fit.

## Measurements: three ways to make a wide sound

We held MIDI 60 on each patch and changed only the indicated processing. The numbers are similarity between the two channels of the float mix: `sum(L × R) / sqrt(sum(L²) × sum(R²))`. A mono signal at different fixed left/right gains scores 1. Lower values mean the channel waveforms differ more, not necessarily that a sound is perceptually wider or better.

| Patch              |  Full | Inserts only | Sends only | Neither | What the comparison isolates                                                                                          |
| ------------------ | ----: | -----------: | ---------: | ------: | --------------------------------------------------------------------------------------------------------------------- |
| Knit `dusty pad`   | 0.477 |        0.598 |      0.471 |   0.602 | With neither, setting oscillator Width to zero raises similarity to **1.000**.                                        |
| Knit `juno pad`    | 0.233 |        0.334 |      0.932 |   1.000 | One main oscillator. Much of the difference between channels appears with the chorus insert.                          |
| Jacquard `shimmer` | 0.836 |        1.000 |      0.836 |   1.000 | The shared return supplies the difference.                                                                            |
| Lace `kalimba`     | 0.915 |        0.953 |      0.915 |   0.953 | Stereo survives without either slot or return.                                                                        |
| Tartan `tartan`    | 0.661 |        0.736 |      0.661 |   0.736 | Chord members already have different pan positions.                                                                   |
| Rayon `loop bell`  | 0.812 |        0.975 |      0.812 |   0.975 | A mono oscillator can move across stereo via a [pan envelope](../../vendor/fm1-loom/tools/presets/rayon.py#L98-L101). |

**Controlled width test:** all 15 Knit presets with multiple primary oscillators and nonzero Width fell below 0.99 with inserts and sends off. Changing only Width to zero left **none** below 0.99. That held for one key and for a simultaneous three-key input. The [oscillator stack](../../vendor/fm1-loom/app/dsp/synth.c#L915-L955) distributes up to seven copies within one voice, scaling their sum by `1/√n`. With only one copy, Detune introduces drift instead. Osc 2 is one additional layer. A stereo effect after a mono voice mix is not the same operation. PEAK's density saws instead meet in a mono filter before complete voices are panned.

| Input, 138 sounds | Full below 0.99 | Inserts only | Sends only | Neither |
| ----------------- | --------------: | -----------: | ---------: | ------: |
| One key           |             103 |           50 |        100 |      44 |
| Three keys        |              99 |           49 |         96 |      43 |

Removing returns changed the captured bytes for 105 sounds, removing inserts changed 28, and removing both changed 114, on either input. The master stayed active. These counts don't indicate the magnitude of a change. The [PEAK probe](peak.md#measurements-what-survives-without-effects) used a shorter gate and capture, different defaults and a different master. Don't rank banks by these counts.

## What else an audition needs to preserve

**Voice allocation.** Poly, Mono, Legato and Retrig are distinct from Knit's oscillator count. There's no PEAK-style unison of entire voices here. LOOM's [16-voice synth pool](../../vendor/fm1-loom/app/dsp/synth.h#L18-L30) has engine-specific limits. Tartan gets two note slots per track, Acid is mono, and Cane and Lace have limited model state. A chord tests allocation as well as timbre.

**Motion.** [Track LFOs](../../vendor/fm1-loom/app/dsp/synth.c#L4773-L4848) offer Wave, Wobble, Drift or Pump. Of 176 patches, 35 select an LFO (15 Wave, 18 Wobble, two Drift). Seven assign the first modulation envelope and four of those assign both. Compare [three Jacquard patches](../../vendor/fm1-loom/tools/presets/jacquard.py): `vowel pad` uses an LFO, `scan pluck` uses a note-triggered envelope and `morph pad` has separate scan and cutoff envelopes. With overlapping notes, resetting a track LFO can move previously held notes; starting a new voice envelope needn't.

**Performance context.** The two [per-voice modulation envelopes](../../vendor/fm1-loom/app/dsp/synth.c#L4896-L4941) can add to a locked value. This differs from [Plaything's temporary locks](sloop3-articulation.md), which mask continuing motion, and PEAK's two-source matrix. An [arp rhythm](../../vendor/fm1-loom/app/seq/seq.c#L3305-L3382), Conductor-following Tartan patch or recorded automation needs its own performance test; the note probe bypasses those transformations.

**Kits and media.** [Drumline](../../vendor/fm1-loom/app/dsp/drumline.h#L17-L68) offers 30 models across 11 editable keys per kit. The interesting contrast with Plaything's 16 pads is swapping synthesis models per key, not pad count. Kit sends come from individual keys before the kit inserts; Rumble can listen to the kick alone. The [11 factory kits](../../vendor/fm1-loom/app/ui.c#L5814-L5839) include resource-dependent sounds. Separately, the [sample metadata](../../vendor/fm1-loom/tools/gen_samples.py#L96-L131) describes 13 factory sources and four breaks, not 38 distinct recordings. Use the same original input material for future Sample, Slice and Tulle technique comparisons; don't describe that as factory-patch fidelity.

## Reproduce the offline experiment

The [probe](loom/probe.c) uses LOOM's unmodified preset loader, voice, effects, project and engine code with inert platform hooks, no second core, and [empty sample metadata](loom/samples.h). Each take starts a fresh process or WASM instance. Track 2 of a blank project receives tagged note events directly, with native octave and voice settings. There is no kit, metronome, external input, song playback or sequencer transformation. The [standard preset tour](../../vendor/fm1-loom/tools/render_presets.sh) is a different workload.

- 44.1 kHz, 120 BPM, velocity 100, MIDI 60 or simultaneous 60/64/67. One discarded 256-frame setup block, key release at frame 44,032, 517 captured blocks (132,352 stereo frames, about 3 seconds). Longer tails may be truncated. Bypass sets both sends and returns to zero, switches both insert types to Off, or does both. The width control test additionally sets Knit's Width to zero.
- [Native vs Node WASM](loom/compare.mjs): **1,134 byte-identical takes** (138 × 4 paths × 2 inputs, plus 15 width controls × 2 inputs). Compared both the post-master float mix and signed 24-bit output held in 32-bit words. All takes had finite nonzero energy in both channels.
- A separate muted, serverless **Chromium 153.0.8010.12** check matched the native buffer digests for all 138 full single-key takes. Median offline render including setup was 6.0 ms; 95th percentile 8.3 ms, excluding module creation. WASM size 440,585 bytes. This measures neither real-time AudioWorklet deadlines nor hardware fidelity. No listening test.
- Apple M5 Max, macOS 26.6.2, clang 21, Emscripten 7.0.5-git, Node 24.21.0. The [build script](loom/build.sh) generates the original presets and wavetables in a temporary directory. It needs Python 3 and the `include/` headers from [LOOM's pinned `fm1-base` `3d3fb89`](https://github.com/charlesvestal/fm1-base/tree/3d3fb891c18234ad376cbc5086ec130f2c811c25), **not PEAK's base revision**.

From the Plaything root, use an existing header checkout via `LOOM_INCLUDE` or initialise the nested submodule on a fresh checkout. No normal Plaything build needs these files.

```sh
# Fresh checkout only, if not supplying LOOM_INCLUDE:
# git submodule update --init vendor/fm1-loom
# git -C vendor/fm1-loom submodule update --init base
out=$(mktemp -d)
bash docs/research/loom/build.sh "$out"
node docs/research/loom/compare.mjs "$out"
```

`"$out/probe"` without arguments prints TSV: zero-based ID, engine, name, role, render eligibility, insert types, send amounts, engine knobs 3 and 4. No recordings are saved. [LOOM's licensing inventory](../../vendor/fm1-loom/LICENSING.md) covers MPL, MIT and GPL code. This build links GPL-3.0-only Acid and 909 code even without media. Preserve notices and provide corresponding source for any distribution. Check sample rights separately; permission to use a break in a composition isn't permission to redistribute a sample bank.

## Implications for Sound Lab, not decisions

1. Start with `dusty pad`, `juno pad` and `shimmer` on the same one-key and chord inputs. Offer independent insert and send bypass, retain original gain, and provide a level-matched comparison. A single Dry switch conceals which part mattered.
2. Compare full LOOM Jacquard with the existing Plaything adaptation. Then try the same dry source through Lush S, PEAK reverb and Plaything's reverb. Separate the algorithm comparison from changing the routing.
3. Give Knit, Lace and Tartan a stereo-preserving reference before judging a port. Try a mono fold-down as a deliberate comparison. Don't assume that adopting their voice designs requires adopting LOOM's track limits, effects ownership or sequencer.

The experiment adds no runtime to Plaything. See the [engine boundary](../decisions/010-extensible-synthesis-engines.md), [earlier engine study](loom-synthesis-engines.md) and [effects study](loom-effects-and-features.md).
