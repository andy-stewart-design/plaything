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

## Repeat a phrase

Start audio at low Level. Pick **Held note**, **C major**, **Staggered chord**, **Velocity steps** or **Bass · short, held, legato**. Choose **Loop** before pressing **Play** to repeat the input. Switch with **1** / **2** or edit the monitored slot while listening. Try Velocity steps with two electric pianos: the matched gain stays fixed across all three strikes.

- **Play / Replay** starts both patches fresh with their current settings, cutting earlier notes and tails. Manual keyboard, touch and MIDI notes pause during the take. **Stop** or **Esc** cuts both slots immediately. At normal completion live input resumes and any remaining tails ring out.
- Loops repeat the same gates including the tail interval, without resetting voices, modulation or effects. For a fresh comparison use Replay. Loading another sound mid-phrase replaces only that slot and rejoins any held notes at their original velocities. Replay to hear its attacks from the beginning.
- **Program** shows the input as plain text. Each line is a start beat (from zero), length in beats, velocity, then one or more MIDI pitches. Fractional beats are allowed. For example, try these three lines at 120 BPM:

```text
0    4    100  60
0.5  3.5  100  64
1    3    100  67
```

The notes enter a quarter-second apart and release together at beat 4. **Tail** adds listening time after the last release (default 4 seconds; use 0 for a tight loop). **Save phrase** keeps a named copy of the score, tempo and tail on this origin, separately from variations and notes (`sound-lab:phrase:v1:`). Choose it in the phrase menu to play it with any pair. Edits are temporary until saved under a new name.

Use 30–300 whole BPM, tail 0–30 seconds, MIDI pitches 0–127 and velocities 1–127. Keep gates at least 1/16 beat long, ending by beat 256, with at most 128 notes total and eight held at once. Same-pitch gates may touch but not overlap. Individual engines may steal voices earlier. Phrase BPM controls input timing, not firmware clocks. Live octave and velocity don't change the score; patch transposition, arps and processing still apply.

## Edit and compare

1. Search for LOOM **dusty pad** in A. Open **Edit A**, then **Copy to B**. This copies the current patch and switches monitoring to B. Lower **Level**, hold a note and move **Width** to zero. Compare with **1** / **2**, then try **Voices** (copies _within_ each note). On **juno pad**, try bypassing the Juno insert instead. A nonzero LOOM octave appears on the slot card.
2. Lighted **Bypass** buttons skip that processing. Parameters remain editable while bypassed. Click a changed value to return it to its factory setting, or **Reset edits** for all parameters and bypasses in the monitored slot. Neither operation restarts the voice or rewinds an envelope, oscillator or tail. Some changes only become audible on a new note.
3. Name your edit and **Save variation**. Use **Load variation** to recall it in either slot, even after a page reload. Changing a saved patch makes an unsaved edit; save under a new name to keep both. **Delete** forgets the saved copy, not the sound in the slot. Browsing away from unsaved edits asks for confirmation. Reloading the page discards unsaved edits.

Variations are local to this origin, stored separately by name under `sound-lab:variation:v1:`. Each records the factory key, engine/control revision and sparse overrides, including bypasses. Unknown or incompatible records stay in storage and are not applied. Notes, favourites, collections and fine trim still belong to the **factory preset**. Matching uses its existing calibration, not a new measurement of your variation. Edits can change loudness substantially.

The editor exposes a selection of native parameters, not every modulation, routing or voice setting:

- **LOOM:** active engine pages, envelopes, filter, mix, sends and populated effects. Bypass sets an insert or return mix to zero, including Tape's pitch wobble. A muted return can still process audio. The two returns belong to the slot's project.
- **PEAK:** oscillators, mixer, filter, envelopes, spread and effect controls. Bypass chorus, delay and reverb to hear the patch **with** bus distortion. Voice drive and bus distortion have separate switches. Spatial processors pause while bypassed; tails may resume.
- **SLOOP:** engine controls and three send amounts. Bypassing a send stops new input without clearing its tail. These are not algorithm settings.

## How it runs

- The lab creates one 44.1 kHz context, compiles three modules and starts two independent [processors](assets/reference.mjs). They receive the same note events; the [monitor](src/audio.ts) fades between their stereo outputs. Messages are not guaranteed to land on the same sample. Loading a different preset replaces only its instance, not the other slot's clock or DSP.
- Live input uses ordinary messages; attacks aren't guaranteed to land on the same sample. For a phrase, the [compiler](src/phrase.ts) rounds absolute note boundaries to a common 256-frame grid (~5.8 ms) and rounds tail time up. Both worklets get the full event list and the same future audio frame. They wait without advancing the fresh DSP and issue releases before attacks. The playhead only reports progress. This aligns the **inputs**, not the instruments’ internal latencies or envelope responses.
- SLOOP uses the [packaged renderer](../../packages/instrument/assets/worklet.mjs) directly, with track 1 and master 1, so the comparison gain is **after** its limiter. This is a deliberate internal dependency of this lab, not a public API. [Phase 1](../../docs/research/sound-lab.md) used `Plaything.create()`, which owns its context and destination.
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
git submodule update --init vendor/fm1-loom vendor/peak-fm1
git -C vendor/fm1-loom submodule update --init base
git -C vendor/peak-fm1 submodule update --init fm1-base
pnpm --filter sound-lab references:build
```

Or set `LOOM_INCLUDE` and `PEAK_INCLUDE` to the `include/` directories from their respective pinned `fm1-base` revisions. They are **not** interchangeable. The scripts regenerate `assets/loom.wasm` and `assets/peak.wasm` only. The [PEAK build patch](native/peak-patch.py) inserts bypass checks after modulation in temporary source copies, not in the checkout.

After a host, control or bank change, run `pnpm --filter sound-lab controls` to regenerate `assets/controls.json` from the initialized references and packaged SLOOP metadata. This needs no native probes. Update the revision in [patch.ts](src/patch.ts) before reassigning a parameter ID or changing its meaning. Keep these files, the vendor pins, [sound IDs](assets/catalog.json) and [notices](public/NOTICES.txt) in sync. Normal builds never rebuild firmware.

## Distribution

Local research only for now. The Vite build includes [firmware credits](public/NOTICES.txt) and the four instrument notices, not a source archive. Before sharing binaries, supply version-matched source alongside them, including the pinned firmware and base headers, generator inputs, [empty LOOM sample metadata](../../docs/research/loom/samples.h), lab hosts and build scripts. The linked LOOM module is GPL-3.0-only even without the sample bank; see its [licensing inventory](../../vendor/fm1-loom/LICENSING.md). PEAK is MPL-2.0. Retain the covered source, licenses and attribution; verify provenance before distribution.
