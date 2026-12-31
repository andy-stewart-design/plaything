# Sound Lab: which controls are missing?

**Source inspection** at Plaything `d47df93` (same tree as `b080444`). Compared the pinned native recipes and control paths with the lab's [generated controls](../../apps/sound-lab/scripts/controls.mjs). Checked the visible fields for the three examples below using Node 24. This isn't a listening test or an exhaustive per-preset inventory. Values below are native settings, not Hz or seconds.

**Since the audit:** the [lab guide](../../apps/sound-lab/README.md) describes the added controls for all three engines. The gaps below refer to the baseline above.

## LOOM FX follow-up

**Source inspection** at pinned LOOM `1e1f17d`: [`fx_process_lag`](../../vendor/fm1-loom/app/dsp/fx.c) returns silence for an Off effect; return filters process its input, and [`ret_after`](../../vendor/fm1-loom/app/engine.c) feeds FX1 output into FX2 before the FX1 return level. Thus the lab hides Off return controls but exposes the feed even when FX1 is bypassed. Return filter values are native positions, not a common Hz scale. Reverb mode and Phaser style remain fixed because pool allocation can refuse changes without safe editor feedback or replay; delay memory is also finite.

**Measured:** the Sound Lab Node offline tests render preset 10 at 120 BPM with FX1 send enabled, comparing 400 blocks after changing each return filter and FX1-to-FX2 feed; each changes PCM. This confirms an effect in that workload, not a calibrated frequency response or a guarantee of delay length.

## Three sounds to try

- **LOOM-8 `vowel pad` (`loom:63`).** Scan reads 40, but a free-running sine LFO moves it (speed 22, amount 90). The [recipe](../../vendor/fm1-loom/tools/presets/jacquard.py#L14-L17) assigns it to the second engine knob. [Track modulation](../../vendor/fm1-loom/app/dsp/synth.c#L4750-L4824) advances during rendering without sequencer playback. The editor exposes Scan, not the source or assignment.
- **PEAK `HIGH CHOIR` (`peak:2`).** The [recipe](../../vendor/peak-fm1/app/dsp/presets.c#L52-L53) uses two CHOIR tables with shapes 30 and 90. Triangle LFO 1 (rate 58) moves the shapes in opposite directions (84 and 44, centred on 64). LFO 2 also modulates pitch. Editing the visible filter LFO amount won't remove the shape modulation.
- **SLOOP 3 ANALOG `WOBBLE` (`sloop:7`).** The [recipe](../../vendor/sloop3-fm1/app/preset_data.c#L16) sets LFO rate 74 and filter depth 40. The [loader](../../vendor/sloop3-fm1/app/presets.c#L39-L60) applies extra parameter pairs beyond the visible engine controls. The editor shows cutoff and resonance but neither modulation setting.

## What each adapter can reach

### LOOM-8 · `052be23`

The [lab host](../../apps/sound-lab/native/loom.c#L111-L156) exposes engine pages, amp and filter envelopes, filter, mix, sends and selected knobs on populated slots. Missing:

- Track LFO (wave, wobble, drift, pump) and two note-triggered modulation envelopes. These are different from the fixed filter ADSR. Track destination choices depend on mode, engine and effects. The envelopes have [eligible voice targets](../../vendor/fm1-loom/app/dsp/synth.c#L7012-L7062), not arbitrary bus destinations.
- Voice mode, glide, bend range, some engine-specific controls such as Knit oscillator 2 shape, effect type and extras, divisions and ratios, return filters and return-to-return send.

The [parameter definitions](../../vendor/fm1-loom/app/dsp/synth.h#L158-L240) and [native pages](../../vendor/fm1-loom/app/pages.c#L1367-L1410) distinguish sound settings from project returns. Start by exposing the existing assignment. Before allowing type or destination changes, check the native transitions and refresh dependent labels and ranges.

### PEAK · `044211b`

The [lab host](../../apps/sound-lab/native/peak.c#L52-L85) exposes the main oscillator, mixer, filter and three envelope stages, selected filter modulation amounts and some effects controls. Missing:

- Four LFOs, envelope velocity and repeat, dedicated pitch and shape routes, and separate 16-slot voice and four-slot effects matrices. A matrix slot combines two sources and a signed depth. Dedicated paths coexist with the matrices.
- Oscillator tuning and table selection, drift, noise filters, voice mode, unison count, glide, arp settings, effect order and detailed effects parameters.

Use the [native parameters](../../vendor/peak-fm1/app/dsp/peak.h#L28-L116) and expanded patch, not sparse recipe defaults. Keep existing edit and bypass IDs stable: the current host numbers bypasses immediately after the editable parameter array. Appending parameters naively would reinterpret saved variations.

### SLOOP 3 · `74f5a83`

The [lab adapter](../../apps/sound-lab/assets/sloop-edit.mjs) sends exposed engine parameters and three sends. Native [modulation paths](../../vendor/sloop3-fm1/engine/sound.c#L505-L529) include fixed pitch, filter, shape and amplitude destinations. The [browser control whitelist](../../vendor/sloop3-fm1/browser/controls.h#L9-L16) excludes the WOBBLE LFO IDs. Adding sliders alone won't work. The packaged renderer also has a separate voice command not used by this editor.

Check the [firmware workflow](../../README.md#firmware) before expanding the browser bridge and factory metadata. Production Jacquard's per-target modulation isn't a general solution for these engines; the lab intentionally uses LOOM's Jacquard originals.

## PEAK listening guide

**Loaded patch inspection**, Node 24, PEAK `044211b`, 255 expanded patches in the [lab host](../../apps/sound-lab/native/peak.c). Counts describe nonzero assignments, not whether the result is audible. The [factory loader](../../vendor/peak-fm1/app/dsp/presets.c#L516-L517) adds the same six performance routes to every patch, including INIT:

| Slots       | Sources               | Destination (signed depth)             |
| ----------- | --------------------- | -------------------------------------- |
| Voice 13    | LFO 2 bipolar × Wheel | Pitch +8                               |
| Voice 14    | Aftertouch × Direct   | Filter frequency +18                   |
| Voice 15–16 | Animate 1 × Direct    | Filter frequency +26 and resonance +14 |
| FX 3–4      | Animate 2 × Direct    | Reverb level +32 and delay level +36   |

**84 presets** also have nonzero depth in voice slots 1–12. None uses FX slots 1–2 at nonzero depth. The [voice matrix](../../vendor/peak-fm1/app/dsp/engine.c#L622-L654) sums routes for each destination. The [FX matrix](../../vendor/peak-fm1/app/dsp/engine.c#L1698-L1733) runs separately. Depth is a signed panel value (raw byte minus 64), not a universal physical unit.

| Preset      | What to change in B                                                                                                   |
| ----------- | --------------------------------------------------------------------------------------------------------------------- |
| HIGH CHOIR  | Zero both dedicated LFO 1 → shape depths (+20, −20). Leave the pitch modulation alone.                                |
| INSECTARIUM | Zero voice slot 1 (LFO1+ → FM 1>2, +40) and then slot 2 (LFO2+ → FM 2>3, +36).                                        |
| FM RAIN     | Play soft and hard notes with voice slot 1 (ENV 2 × VELO → FM 1>2, +34), then change VELO to DIRECT.                  |
| WIDE VALLEY | Raise Wheel. Slot 1 opens the filter and slot 13 adds pitch modulation. Set slot 13 depth to 0 to isolate the filter. |
| AURORA      | Voice slot 1 uses LFO3+ → FM 1>2 at +28. Try a Sync division on LFO 3 and change the lab tempo.                       |
| INIT        | Toggle Animate 2, then zero FX slot 4 to leave only its reverb boost.                                                 |

**Verification:** compared all 62 prior controls per patch against the generated table at `d057898`. IDs, ranges, labels, groups, factory values and bypass flags matched across the bank. Six unedited PEAK note and chord renders matched the existing native probe at the default tempo. The listening suggestions above are for manual evaluation.

## SLOOP listening guide

**Loaded patch inspection** with Node 24, SLOOP `74f5a83`, the [lab adapter](../../apps/sound-lab/native/sloop.c) and all 158 SLOOP sounds in the lab. Nonzero depths, not listening results: 17 presets use the LFO and 23 have envelope modulation. Try reducing one depth to zero in B.

| Route             | Count | Factory examples (depth)                      |
| ----------------- | ----: | --------------------------------------------- |
| LFO → filter      |     2 | WOBBLE (40), REESE (10)                       |
| LFO → shape       |     2 | WARM PAD (20), PULSE PAD (25) — pulse width   |
| LFO → pitch       |     8 | G-FUNK LD (2), TALKBOX (2), PAN FLUTE (1)     |
| LFO → amplitude   |     5 | RHODES (26), WURLI (16), HARMONICA (18)       |
| Envelope → filter |    20 | ACID 303 (52), TRAP PLUCK (48), NZ METAL (10) |
| Envelope → pitch  |     3 | 808 BOOM (18), 808 DIRTY (24), 808 SLIDE (12) |
| Envelope → shape  |     0 | Try adding some to WARM PAD.                  |

The [native renderer](../../vendor/sloop3-fm1/engine/sound.c#L505-L529) uses the track ADSR for filter and shape, but pitch gets a separate short decay. FM6 uses its own envelopes and skips the common amplitude LFO. Other engines interpret the same routes differently: e.g. DIGITAL sums filter and shape into FM index. [Control generation](../../apps/sound-lab/scripts/sloop-controls.mjs) labels the destinations and omits unused routes. None of these presets enables the track insert; 22 have nonzero track distortion.

**Render check:** compared the lab and packaged WASM using the packaged Renderer at 44.1 kHz, one fresh instance per preset, MIDI 60 velocity 100 at block 0, release at block 33. All 158 unedited presets matched over 48 stereo blocks of 128 frames each. This doesn't test longer tails or perceived quality.

## First LOOM manual check

Load `vowel pad` in A and copy to B. Hold a chord, reduce B's LFO amount to zero without touching Scan, switch A/B, then restore the amount and change speed. Listen for the change in vowel movement, not complete silence or a static waveform. The amount is displayed as +26 (native 90 minus 64); the rate reads 0.20 Hz.
