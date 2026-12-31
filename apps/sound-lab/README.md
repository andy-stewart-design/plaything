# Plaything Sound Lab

Browse, compare and curate **551 playable synth presets**: 158 from SLOOP 3, 138 media-independent LOOM-8 sounds and 255 from PEAK, including both INIT entries. Jacquard is represented only by the LOOM originals. Kits and the 38 LOOM presets that need sample media aren't in this bank. This is a research app, not another backend for `@plaything/instrument`.

## Try it

From the repository root with Node 24 and workspace dependencies installed:

```sh
pnpm --filter sound-lab dev
```

Use localhost or HTTPS with AudioWorklet and WebAssembly. Normal use and builds need no vendor checkout or firmware compiler.

1. Click **Start audio**. A starts on LOOM **dirty reese**, B on PEAK **REESE**. Lower the octave twice for bass. Hold a key, then press **1** or **2** to switch the monitored slot without retriggering. Both slots keep playing, including release tails.
2. Choose the slot you want to replace. Click a result or use **Prev** / **Next**. That slot starts the new sound with any held pitches and their original velocities; the other slot is untouched. Search by name, role, source, engine or notes. Enter loads the first result. Filters combine.
3. **Matched** starts on. Compare with **Raw** at a low listening level: PEAK Reese, for example, gets considerably louder. Raw keeps the current effects and bypasses and removes all [matching corrections](CALIBRATION.md). Use **Fine trim** in Matched mode to fix remaining differences by ear. This adjustment follows the preset, not the slot.
4. Play white keys with **A S D F G H J K**, black keys with **W E T Y U**, or use touch or mouse. **Hold C major** sends three notes. Octave and velocity apply to new on-screen and computer-keyboard attacks. Typing in form fields won't play notes.
5. Optional **Connect MIDI** requests input access. Connected devices use their own pitches and velocities. Note-off, sustain, all notes off and hotplug are supported. No MIDI output, clock, recording or SysEx. **Esc** cuts both slots; **Stop audio** closes the session and disconnects MIDI.
6. Star a sound, write notes, or type a new or existing collection name and press **Add**. Use the library filter to revisit those sounds. Removing the last member removes the collection. The library and manual trims are local to this browser and origin (`sound-lab:library:v1`), not synced. Clearing site data removes them. Slot choices and listening level reset on reload.

The lab-wide **Tempo** sets synced rates for all three engines in both slots (40–240 BPM, default 120). It is saved locally when browser storage is available, independently of presets. On PEAK it drives synced LFOs, delay and the patch arpeggiator. This is not a transport or phase synchronization: the slots need not align, and LOOM Pump still needs triggers the lab does not provide.

## Runtime A/B

This opt-in mode compares the [experimental runtime](../../packages/runtime/README.md) with the original engines. Start quietly.

### Dry · three parts

Unlike **Raw** in Presets, both sides omit track effects, returns and master processing. There’s no limiter or matching correction.

1. Choose **Runtime A/B** and **Start audio**. B starts on **Solo 1 · TRAP PLUCK**. Play soft and hard attacks and switch with **1** (originals) and **2** (runtime). The switch only changes monitoring. Listen for a change in attack, level or release.
2. Choose **Solo 2** for **WARM PAD**. Hold a chord, sweep Cutoff and listen to the width of the pulses. Then choose **Solo 3** for **rayon**, try different velocities and change Brightness during a note. Edits go to the same part on both sides. Repeated notes with long releases can exhaust Rayon's eight voices: listen for clicks because B steals immediately instead of fading.
3. Choose **Hear mix**. While holding a chord, replace one part with a different engine. Only that part should restart. **Reload** restores that part's factory values and replays held pitches. **Esc** clears all voices, keeping edits. All three parts always receive notes, even in solo.

For stereo, select **LOOM · dusty pad** in any part, solo it, hold one note and sweep **Width** from 100 to 0 and back. The dry Knit voice keeps its filter LFO but excludes Tape (including pitch wow) and reverb.

Switching between **Presets** and **Runtime A/B** restarts live audio and clears held notes. The regular A/B patches, unsaved edits, matching and library stay separate. Experimental settings last for this page session. All three fixtures use free rates, so the tempo slider has no audible effect here.

The [comparison worklet](assets/runtime.mjs) receives gestures on one port. A uses a fresh original-engine instance per part. B uses one WASM instance for all three. The [monitor](src/audio.ts) selects the mix or one of three stereo taps on each side, with the same 0.25 per-part gain in solo and mix. The dry taps are the track bus before SLOOP's strip or LOOM's unbussed centered voices. This doesn't compare processed factory patches.

### ANALOG · one part

Choose **Dry · one part** or **Full · one part** and start at a low Level. Pick any of the 22 SLOOP ANALOG factory presets or browser **INIT**, even while playing. **1** monitors the original and **2** monitors Plaything. Both keep running when inaudible. Dry monitors the pre-strip bus with quarter-gain headroom.

Full defaults to **Raw**. Choose **Matched** to apply the same preset calibration and saved Fine trim as **Presets**. The same trim is applied to both sides after the limiter. At the same Level, compare Raw with Raw or Matched with Matched; Full never uses the Dry quarter gain.

- **TRAP PLUCK:** play short high notes and switch during the repeats. Turn **Sends → Delay** to zero while a repeat is audible; existing repeats should decay. Click the edited value to restore the factory setting.
- **WARM PAD:** hold a low chord and switch during the swell and release. Listen for a loudness jump, a shift in stereo position, or a change in decay.

For the bank listening pass, overlap two low notes in **808 DIRTY** and **ACID 303**; release the upper key first, then reverse the order. Hold **WOBBLE** and **PAN FLUTE** long enough to hear the filter motion and delayed vibrato. Compare each side during the gesture with **1 / 2**.

Changing presets or switching among the three Runtime comparison modes replays notes still held and cuts the old returns. Audio and MIDI stay connected, and the monitored side is preserved. **Esc** stops the one-part comparison. These are single-part comparisons, not a multitrack rack.

The **Linked Full editor** sends the same native edits to both sides: synthesis and filter, envelopes and LFO, voice settings, the track strip and sends. Try sweeping **ANALOG → CUT** on a held note, then switching between A and B. For unison, choose **Voice → Mode → unison**, set **Voices** to 4 and play a new note. Changing mode or effective unison count cuts the current voices; shared tails keep decaying. Insert and distortion bypass keep the last requested values. Send bypass stops new input, not the tail. **Factory reset** applies the default values in place (voice topology resets still cut voices). Edits stay in this experiment and are not saved as variations.

## Edit and compare

1. Search for LOOM **dusty pad** in A. Open **Edit A**, then **Copy to B**. This copies the current patch and switches monitoring to B. Lower **Monitor Level**, hold a note and move **Width** to zero. Compare with **1** / **2**, then try **Voices** (copies _within_ each note). On **juno pad**, try bypassing the Juno insert instead. A nonzero LOOM octave appears on the slot card.
2. Lighted **Bypass** buttons skip that processing. Parameters remain editable while bypassed. Click a changed value to return it to its factory setting, or **Reset edits** for all parameters and bypasses in the monitored slot. Neither operation restarts the voice or rewinds an envelope, oscillator or tail. Some changes only become audible on a new note.
3. Name your edit and **Save variation**. Use **Load variation** to recall it in either slot, even after a page reload. Changing a saved patch makes an unsaved edit; save under a new name to keep both. **Delete** forgets the saved copy, not the sound in the slot. Browsing away from unsaved edits asks for confirmation. Reloading the page discards unsaved edits.

Variations are local to this origin, stored separately by name under `sound-lab:variation:v1:`. Each records the factory key, engine/control revision and sparse overrides, including bypasses. Unknown or incompatible records stay in storage and are not applied. Notes, favourites, collections and fine trim still belong to the **factory preset**. Matching uses its existing calibration, not a new measurement of your variation. Edits can change loudness substantially.

The editor exposes a selection of native parameters, not every modulation, routing or voice setting:

- **LOOM:** active engine pages, envelopes, track LFO, filter, mix, sends and populated effects. Bypass sets an insert or return mix to zero, including Tape's pitch wobble. A muted return can still process audio. The two returns belong to the slot's project.
  - Try **vowel pad** in A. Copy to B and hold a chord. Under **Track LFO**, bring **amount** from +26 to 0. Leave the engine's **Scan** alone. Compare with **1** / **2**, then restore the amount and raise **rate** from 0.20 Hz. The low end of the rate slider uses synced divisions.
  - **Wave** and **Drift** can target engine, filter, voice, amp envelope and populated insert controls. **Wobble** has dedicated vibrato and volume depths. Switching type keeps matching knobs and discards unrelated edits. New fields start at the preset's values for its original type or LOOM defaults otherwise. Pump needs drum or metronome triggers, which this lab doesn't provide.
  - **Mod envelope 1** and **2** run per voice. Choose a target, set a nonzero signed amount and play a fresh note. Try **pitch** with a small amount, low sustain and **loop** on to repeat attack and decay while held. The available targets depend on the engine.
  - Insert slots have independent Type selectors, including Off and the factory effect. The selectable effects include drive, rat, fold, crush, ring, tilt, tape, sampler, lofi, tremolo, phaser, univibe, chorus, juno, autowah, rumble and gate; some require native effect-pool memory. Switching types resets effect knobs but retains Mix and Bypass. An initially empty, zero-mix slot becomes wet on first activation unless its Mix was explicitly set to zero. Effect-specific extras include Gate vary, smooth and swing. Gate rate, Delay time and Ring ratio retain their native 0–127 values and show native divisions or ratios. Return effects retain their factory types and expose their available extras, Low Cut and High Cut; FX1 also has Send to FX2. The cuts use native 0–127 settings, not Hz. Off returns are hidden because they produce no return signal. FX1 feeds FX2 before the return level, so bypassing FX1 does not necessarily stop that feed. Reverb mode and Phaser style stay fixed: changing them may need shared effect memory and allocation refusal cannot yet be safely reported or replayed. Delay length can be limited by available effect memory.
- **PEAK:** use **Jump to…** to reach the four LFOs, three envelopes, 16-slot voice matrix and four-slot FX matrix. Try the [factory routing examples](../../docs/research/sound-lab-controls.md#peak-listening-guide).
  - **HIGH CHOIR**: copy to B. Under Oscillators 1 and 2, set **LFO 1 → shape** from +20 and −20 to 0. These are dedicated routes, not matrix slots. To scan a different table use **Wave → Wavetable**, then **Table**. Play new notes for changes to unison, mode, glide and phase reset.
  - Each matrix row multiplies its two sources by depth. **DIRECT** is constant 1, **LFO+** is unipolar, **LFO+-** bipolar. Set depth to 0 to disable a row. Voice routes run per voice; the FX matrix uses the last voice for note-dependent inputs. **Performance** simulates wheel, aftertouch, expression, breath, bend and Animate per slot. These settings save with variations; this isn't MIDI controller mapping.
  - **LFO 1/2**: Range changes the Rate scale (low, high, synced division). **LFO 3/4** are global; Sync overrides free rate. Delay sync similarly selects the division instead of time. Long synced delays halve until they fit the native buffer. The arpeggiator plays held notes; latch stays off.
  - **Effects → Routing** chooses parallel or a serial order of C (chorus), D (delay) and R (reverb). Bypass all three to hear the patch **with** bus distortion. Voice drive and bus distortion have separate switches. Spatial processors pause while bypassed; tails may resume.
- **SLOOP:** Mix Track Level and Pan control the native track mixer; engine Trim remains separate. LOOM also has a separate patch Volume. Monitor Level adjusts listening output, not the patch.
- **SLOOP:** engine controls, envelope depths, track LFO, voice settings, ANALOG filter type, distortion, one insert and three sends. See the [factory modulation examples](../../docs/research/sound-lab-controls.md#sloop-listening-guide).
  - Try **WOBBLE** in A, copy to B, hold a low note and reduce **LFO depths → Filter → cutoff** from 40 to 0. Compare with **1** / **2**, restore the depth and change the wave or free rate (2.46 Hz). Sync overrides free rate. Phase applies on a note trigger; fade starts on a new note.
  - Envelopes and LFOs have fixed destinations. The editor names what each engine does with filter and shape modulation. Some depend on a waveform or model. The pitch envelope has its own short decay; FM6 uses operator envelopes instead of the track ADSR.
  - **Changing voice mode or the effective unison size cuts held notes.** Play them again. Voices sets the polyphony limit or the number of unison copies (clamped to 2–8). Try detune in unison and note priority with overlapping notes in mono.
  - Distortion feeds the insert. Try soft, hard, fold, fuzz, crush, phaser, flanger or chorus. The three knobs keep their values when the type changes; their labels follow the effect. Bypassing distortion or the insert zeros the amount or mix, retaining your edits. Bypassing a send stops new input without clearing its tail. The insert chorus is separate from the chorus send.

## How it runs

- In Presets mode the lab creates one 44.1 kHz context, compiles three modules and starts two independent [processors](assets/reference.mjs). They receive the same note events; the [monitor](src/audio.ts) fades between their stereo outputs. Messages are not guaranteed to land on the same sample. Loading a different preset replaces only its instance, not the other slot's clock or DSP.
- SLOOP uses the [packaged renderer](../../packages/instrument/assets/worklet.mjs) with a [lab build of the same browser adapter](native/sloop.c), with native track level 0.7 and a browser master argument of 1 (native master 0.5 × mix gain 2), so the comparison gain is **after** its limiter. This is a deliberate internal dependency of this lab, not a public API. [Phase 1](../../docs/research/sound-lab.md) used `Plaything.create()`, which owns its context and destination.
- LOOM and PEAK use [independent C hosts](native/). LOOM renders its native 256 frames across two 128-frame browser quanta. PEAK runs its eight-voice configuration serially and disables arp latch so key-up releases the sound. The [sound inventory](../../docs/research/sound-inventory.md) describes the differences to listen for.

## Verify and rebuild

```sh
pnpm --filter sound-lab test
pnpm --filter sound-lab build
```

The [processor tests](test/reference.test.mjs) exercise the actual lab renderer with a stub Node message port. For optional byte comparisons and catalog regeneration, compile the [LOOM](../../docs/research/loom.md) and [PEAK](../../docs/research/peak.md) research probes, then set absolute paths to the **native executables**:

```sh
export LOOM_PROBE=/path/to/loom/probe PEAK_PROBE=/path/to/peak/probe
pnpm --filter sound-lab test
pnpm --filter sound-lab catalog
pnpm --filter sound-lab controls
pnpm --filter sound-lab calibrate
```

[Catalog generation](scripts/catalog.mjs) uses native preset IDs, not display numbers. SLOOP roles are assigned by hand; LOOM and PEAK loader categories are grouped for browsing. Treat roles as starting points, not evidence of synthesis equivalence. Regenerate catalog before calibration after a bank change. Review any native ID reassignment before using existing libraries.

For native changes only, use Bash, Python 3 and Emscripten with its Binaryen tools. From the root on a fresh checkout:

```sh
git submodule update --init vendor/sloop3-fm1 vendor/fm1-loom vendor/peak-fm1
git -C vendor/fm1-loom submodule update --init base
git -C vendor/peak-fm1 submodule update --init fm1-base
pnpm --filter sound-lab references:build
```

Or set `LOOM_INCLUDE` and `PEAK_INCLUDE` to the `include/` directories from their respective pinned `fm1-base` revisions. They are **not** interchangeable. The scripts regenerate the three lab WASM assets only. To rebuild just SLOOP, run `python3 apps/sound-lab/native/build-sloop.py` from the root. It uses the pinned browser build inputs, sample bank and adapter without changing the vendor checkout or production assets. Keep the packaged worklet and factory metadata at the same firmware revision. To rebuild just PEAK, run `bash apps/sound-lab/native/build-peak.sh` from the root. The [PEAK build patch](native/peak-patch.py) inserts bypass checks after modulation in temporary source copies, not in the checkout.

To rebuild the **Runtime A/B** assets separately, use the clean pinned SLOOP and LOOM checkouts including LOOM's nested base (not a header override):

```sh
sh apps/sound-lab/native/build-dry.sh  # original engines for A
pnpm --filter @plaything/runtime wasm # integrated B
pnpm --filter @plaything/runtime compare
pnpm --filter sound-lab test
```

After a host, control or bank change, run `pnpm --filter sound-lab controls` to regenerate `assets/controls.json` from the initialized references and packaged SLOOP metadata. This needs no native probes. Update the revision in [patch.ts](src/patch.ts) before reassigning a parameter ID or changing its meaning. Keep these files, the vendor pins, [sound IDs](assets/catalog.json) and [notices](public/NOTICES.txt) in sync. Normal builds never rebuild firmware.

## Distribution

Local research only for now. The Vite build includes [firmware credits](public/NOTICES.txt) and the four instrument notices, not a source archive. Before sharing binaries, supply version-matched source alongside them, including the pinned firmware and base headers, generator inputs, [empty LOOM sample metadata](../../docs/research/loom/samples.h), lab hosts, [runtime sources](../../packages/runtime/README.md#source-and-build-record) and build scripts. The linked LOOM module is GPL-3.0-only even without the sample bank; see its [licensing inventory](../../vendor/fm1-loom/LICENSING.md). PEAK is MPL-2.0. Retain the covered source, licenses and attribution; verify provenance before distribution.

### SLOOP Slicer

The Slicer section exposes the native per-track gate and stutter: choose a
pattern (1–16), rate (straight or triplet), and depth, then select Gate or
Stutter. It runs during audition using the lab tempo even with transport
stopped. Stutter records live steps and repeats them on closed steps; capture
is limited to three shared native recording slots and approximately 186 ms.
The current step and stutter capture update at native step boundaries; switching
modes can therefore take a step before a new capture begins.
