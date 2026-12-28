# Plaything TypeScript API

Public entry point: [`@plaything/instrument`](../packages/instrument/src/index.ts). Both Plaything apps use this API with SLOOP 3 firmware.

[Quick tests](#quick-tests) · [Settings](#settings) · [Instruments](#tracks-and-instruments) · [Voice](#synth-voice) · [Steps](#steps-and-events) · [Locks](#step-locks) · [Modulation](#modulation) · [Live playback](#live-playback) · [Monitoring](#monitoring-and-errors) · [Sound catalog](#sound-catalog) · [Type exports](#type-exports)

## Quick tests

**What does `thing` mean here?** The apps use the same name for two different objects.

| Where                                                | Object                                                     | What you can do                                                                                 |
| ---------------------------------------------------- | ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| [Sequencer scratchpad](../apps/sequencer/README.md)  | `thing` is a fresh `Score` on every Run                    | Write synchronous JavaScript. No imports or TypeScript annotations. The app applies the result. |
| [Sound-check console](../apps/sound-check/README.md) | `window.thing` is a live `Plaything` after **Start audio** | Edit the running instrument, audition sounds, control playback and inspect meters.              |
| TypeScript app                                       | You create a `Score`, a `Plaything`, or both               | Prepare scores without audio. Create a player only when you need to hear them.                  |

### Sequencer: test a note and a lock on a rest

Save a copy of any scratchpad text you want to keep before pasting. The editor saves text automatically but never runs it on load. **Run** (Cmd/Ctrl+Enter) executes trusted JavaScript in the page. While stopped, the app applies the resulting score and starts playback. **Play** alone plays the current grid without evaluating the editor. If evaluation fails, check the reported error and edit the script before running again. `thing` is a detached score, so leave live audition and transport calls out of the scratchpad.

```js
thing.set("bpm", 90);
const track = thing.track(1);
track.set({ length: 4, division: "1/4", level: 55 });
const synth = track.instrument("synth");
synth.engine("analog", "INIT");
synth.step(0).note(60, { duration: 3 });
synth.step(1).lock("pan", -64);
console.log(track.events, synth.step(1).locks);
```

Expect one note on **UI step 1**. It should pan left on **UI step 2** and return to center on **UI step 3**, without another attack. The log should show one event at `step: 0` and a separate `{ pan: -64 }` lock.

To test replacement, change `-64` to `63` and Run again while playing. With **Next bar**, the grid should stay on the old value until the next global downbeat. With **Immediate**, it should change now. Try `64` instead: the edit should fail without replacing the active or queued score.

### Sound check: audition without writing a step

After **Start audio**, run this in the browser console. The app starts with a kit on track 8.

```js
const slot = window.thing.track(8);
const kit = slot.instrument();
if (kit.kind === "drums") kit.hit(38, 72);
console.log(slot.events); // Still empty on a fresh sound check.
```

`kit.hit(38, 72)` plays now. `kit.step(0).hit(38, { velocity: 72 })` writes a sequenced hit. Neither starts the transport.

### TypeScript: prepare a score and start audio

```ts
import { Score, Plaything } from "@plaything/instrument";

const score = new Score();
score.track(8).instrument("drums").step(0).hit(36, { velocity: 72 });

// Call once from a click or key gesture on HTTPS or localhost.
export async function start() {
  const thing = await Plaything.create({ monitorCpu: true });
  thing.set("master", 0.5);
  thing.apply(score);
  thing.play();
  return thing; // Keep this instance. Call await thing.dispose() on teardown.
}
```

## Settings

`Score` is editable data without audio. `Plaything` owns audio and exposes the same editing operations on its live tracks. For either object, `get()` returns that object's settings, **not** a complete score. `get(key)` reads one value. `set(key, value)` and `set({ ... })` update only the named fields. Setters return `void`; don't chain them.

| Key      | Available on         | Accepted value                                          | Default                  |
| -------- | -------------------- | ------------------------------------------------------- | ------------------------ |
| `bpm`    | `Score`, `Plaything` | Integer 40–240                                          | `90`                     |
| `swing`  | `Score`, `Plaything` | Integer 0–100                                           | `0`                      |
| `master` | `Plaything`          | Linear gain 0–2; `1` is unity                           | `10 ** (2 / 20)` (+2 dB) |
| `fill`   | `Plaything`          | Boolean controlling `"fill"` and `"notFill"` conditions | `false`                  |

`score.replace(otherScore)` copies the entire detached score into `score`. It doesn't link the two objects or play anything. Use `thing.apply(score)` for a live player.

### Track settings

`score.track(n)` returns a `Track`; `thing.track(n)` returns a `LiveTrack`. Both use **1–8**. The track owns timing, mixer settings, sends, sound and pattern data.

| Key        | Accepted value                                                                    | Default                |
| ---------- | --------------------------------------------------------------------------------- | ---------------------- |
| `length`   | Integer 1–128 local steps                                                         | `16`                   |
| `division` | One of the strings below                                                          | `"1/16"`               |
| `swing`    | Integer 0–100, added to global swing                                              | `0`                    |
| `level`    | Integer 0–127                                                                     | `89`                   |
| `pan`      | Integer −64 (left) to 63 (right)                                                  | `0` (center)           |
| `mute`     | Boolean; silences the sequence, not live input                                    | `false`                |
| `sends`    | Partial `{ chorus, delay, reverb }` (0–127 or `null` per send), or `null` for all | Current sound defaults |

Exact `division` values: `"1/32"`, `"16T"`, `"1/16"`, `"8T"`, `"1/8"`, `"4T"`, `"1/4"`, `"1/2"`, `"1 bar"`, `"2 bars"`. `T` means triplets.

- `track.set({ sends: { reverb: 50 } })` and `track.set("sends", { reverb: 50 })` both override just reverb. Omitted keys keep their overrides. Explicit numbers (including zero and defaults) survive sound reloads, preset and kit changes, and kind changes, regardless of call order. Use `track.set("sends", { reverb: null })` to release reverb to the current default, or `track.set({ sends: null })` to release all three.
- `track.get("sends")` and `track.get().sends` return resolved base numbers. The read-only `track.sendOverrides` getter returns a detached `Partial<Sends>` of explicit numbers only. Step locks temporarily win during playback without changing these reads.
- Swing is `min(100, global + track)`. It delays odd zero-based steps by up to half a local step. Triplet divisions ignore swing.
- A shorter `length` hides later steps, not their data. Extend the loop to bring them back. `track.clear()` removes **all events and locks**, including hidden ones, but keeps the sound and settings.

### Validation and copies

Invalid edits throw synchronously. One bad field rejects the whole grouped write; separate calls are not a transaction. Use plain objects and omit fields you aren't setting. Reads reflect successful edits immediately. Editable settings, events, lock maps and modulation descriptions are copied, so changing a returned object doesn't edit the instrument. Catalogs and control metadata are read-only.

## Tracks and instruments

| Call                        | Effect                                                                                          |
| --------------------------- | ----------------------------------------------------------------------------------------------- |
| `track.instrument()`        | Inspect the current instrument without changing it. Narrow on `.kind` (`"synth"` or `"drums"`). |
| `track.instrument("synth")` | Return the existing synth or **convert** the slot to ANALOG / INIT.                             |
| `track.instrument("drums")` | Return the existing kit or **convert** the slot to 808.                                         |

Slots 1–7 start as synths and 8 as drums. Any slot can be either. Asking for the current kind is a no-op. **Converting kind clears that slot's events and locks, and cuts its voices.** Timing, level, pan, mute and send overrides survive. Track handles remain valid. Reacquire instrument and step handles after a kind change, including one made by a score replacement.

### Synth

| Member                            | Meaning                                                                                                                         |
| --------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- |
| `engine(name, preset?)`           | Load an engine and its first listed preset, or the named preset. `engine("analog")` loads 808 BOOM, not INIT.                   |
| `preset(name)`                    | Load or reset a preset on the current engine.                                                                                   |
| `engineName`, `presetName`        | Current canonical names.                                                                                                        |
| `parameters`                      | Read-only list of `Control` objects: `key`, `label`, `min`, `max`, optional `options` of `{ value, label }`, and `modulatable`. |
| `get(key)`, `get()`               | Read a `ParameterValue` or the whole parameter map.                                                                             |
| `set(key, value)`, `set({ ... })` | Assign an integer in the control's range or a supported [signal](#modulation). For a named choice, write its numeric `value`.   |
| `step(index)`                     | Get a `SynthStep`.                                                                                                              |

### Synth voice

Every synth has a `voice` handle on both a detached score and a live player. Load the preset first: it supplies all six voice settings. For example, turn the normally monophonic Acid 303 into a chord sound in the scratchpad:

```js
const synth = thing.track(1).instrument("synth");
synth.engine("analog", "Acid 303");
synth.voice.set({ mode: "poly", voices: 6, glide: 0 });
synth.step(0).note([60, 64, 67], { duration: 4 });
console.log(synth.voice.get(), synth.voice.parameters);
```

Use `synth.voice.get()` for a detached `VoiceSettings` object or `synth.voice.get("mode")` for a single value. Write one setting with `synth.voice.set("mode", "legato")` or several together with `set({ ... })`. Invalid edits leave all settings unchanged. Keys and string choices are case-sensitive. `synth.voice.reset()` restores just the selected preset's voice settings, not its sound parameters, sends or pattern.

| Key            | Values                                     | Behaviour                                                                                                                                                                                           |
| -------------- | ------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `mode`         | `"poly"`, `"mono"`, `"legato"`, `"unison"` | Poly plays independent notes. Mono retriggers on a new winning press. Legato changes pitch without restarting the envelope on overlaps. Unison stacks voices on **one** pitch with legato phrasing. |
| `voices`       | 1–32                                       | Poly's per-track limit. Mono and legato use one voice. Unison uses 2–8 voices, clamping the effective count without changing the stored setting.                                                    |
| `glide`        | 0–127                                      | 0 disables automatic pitch glide. Otherwise the nominal duration is `10000 ** (glide / 127)` ms (64 ≈ 104 ms). An explicit slide can still glide for about 50 ms when this is zero.                 |
| `glideMode`    | `"rate"`, `"time"`                         | Rate takes the glide duration per octave. Time takes it for the whole interval.                                                                                                                     |
| `notePriority` | `"last"`, `"low"`, `"high"`                | In mono, legato and unison, follow the most recent, lowest or highest held note. Releasing it returns to the next eligible note.                                                                    |
| `unisonDetune` | 0–127                                      | Spread unison pitches from no detuning up to roughly ±24 cents. Separate from an engine's oscillator detune.                                                                                        |

Numeric settings are integers. `synth.voice.parameters` lists the keys and labels with either numeric bounds or string-valued options. These settings are separate from `synth.parameters`, aren't modulatable and can't be step-locked. Inactive settings are retained. The 32 voices are **shared** across all tracks, not reserved. The factory count is 8 except for FM6 (6), VOICE (4), PHYS and GRAIN (3).

**Unison level:** Each voice receives the original note velocity. Its output is scaled by `1 / sqrt(n)`, where `n` is the effective stack size. This keeps average levels more consistent without weakening velocity-sensitive attacks. Phase and detuning can still change the peaks and perceived volume. See the [measurements](research/unison-gain.md).

**While playing:** changing mode or the effective unison stack size ends that track's sounding notes and pending repeats, including at a queued replacement. The pattern and clock keep running. Other edits don't retrigger notes. A lower poly limit takes effect on the next allocation, and detune applies when a stack starts or retriggers.

### Drums

`drums.kit(name)` loads or resets a kit. `drums.kitName` reads its name. `drums.step(index)` returns a `DrumStep`. Use the track for mixer settings. Kit hits use [pad MIDI numbers](#drum-kits-and-pads), not pad array indices.

Sound names, synth parameter keys and lock keys are trimmed and case-insensitive. Use exact spelling for settings and enum values. Explicitly loading a sound, even the same one, restores its defaults and cuts that slot's voices and pending repeats. Within a kind, events and compatible locks survive.

#### Editing the drum synth

The 32 synthesized kits have `drums.editable === true`. ACOUSTIC, DEEP, TIGHT, BRIGHT and DUST use samples: hits work but `pad()`, `get()` and `set()` throw. The same edits work in a detached score, the scratchpad and a live player.

```js
const drums = thing.track(8).instrument("drums");
drums.kit("808");
const kick = drums.pad(36);
console.log(drums.parameters, kick.parameters);
kick.set({ pitch: 33, decay: 80, filter: 1, filterTarget: 1, cutoff: 68 });
drums.set({ crush: 4, sampleHold: 1 });
drums.step(0).hit(36);
console.log(kick.get("pitch"), drums.get());
```

Both handles support `get()`, `get(key)`, `set(key, value)` and `set({ ... })`. Read and write **integers**, not the formatted units in the sound check. `drums.parameters` lists whole-kit controls; `drums.pad(midi).parameters` lists controls for one pad. Both use the same read-only `Control` descriptors as `synth.parameters`, with `modulatable: false` and keys typed for `DrumKitValues` or `DrumPadValues`. On sampled kits `drums.parameters` is empty; check `drums.editable` before calling `pad()`.

Edits affect future hits on that track. `kick.reset()` restores just this pad. `drums.kit(drums.kitName)` restores the kit’s factory settings without clearing track send overrides.

| Scope     | Controls                                                                                                                                                                                                                                                                                   |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Whole kit | `crush` drops 0–15 bits from 16-bit audio. `sampleHold` (0–15) holds each value for `sampleHold + 1` samples. Both zero bypass processing; Sample Hold alone still quantizes to 16 bits.                                                                                                   |
| Tone      | `wave`: 0 off, 1 sine, 2 triangle, 3 square, 4 FM, 5 bell. `pitch` (MIDI), `fine` (0–15 sixteenths of a semitone), `bend` (0–96 semitones), `bendTime`, `hold`, `decay`, `toneLevel`, `secondRatio` (0–255, divide by 32 for the frequency ratio; 64 = 2×, 0 off), `secondLevel`, `click`. |
| Noise     | `noise`: 0 off, 1 white, 2 metal, 3 cymbal, 4 chip. `clap`: 0 off, 1 on. `noiseLevel`, `noiseHold`, `noiseDecay`, `highPass` (0 off), `chipPitch` (chip noise clock pitch; 0 stops the clock).                                                                                             |
| Filter    | `filter`: 0 off, 1 low pass, 2 band pass, 3 high pass. `filterTarget`: 0 noise, 1 all. `cutoff`, `resonance` (0–31), `filterEnvelope` (−128…127 cutoff offset that decays toward zero over `bendTime`).                                                                                    |
| Output    | `drive`, `level` (−128…127 in quarter dB).                                                                                                                                                                                                                                                 |

Unless noted, ranges are 0–127. Hold controls are 0–255 in 2 ms units. Bend time and decay controls use a logarithmic scale from 5 ms to 4 seconds.

## Steps and events

Steps are **0–127**. The UI displays them as **1–128**. An event is identified by its step and MIDI number. `note()` and `hit()` **add or update**, not replace a chord or drum step. Writing an existing pitch changes only the options you supply.

| Call or property                     | Result                                                                                                  |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `synth.step(i).note(midi, options?)` | Write one pitch or a `readonly number[]` of pitches, each an integer 0–127.                             |
| `drums.step(i).hit(midi, options?)`  | Write one supported pad or an array of pads.                                                            |
| `step.read()`                        | Copied array of events at that step, without the `step` field. A rest returns `[]`.                     |
| `step.read(midi)`                    | One copied event or `undefined` if absent.                                                              |
| `step.remove(midi)`                  | Remove only that pitch or pad. Keep locks.                                                              |
| `step.clear()`                       | Remove every event **and lock** on that step.                                                           |
| `track.events`                       | Copied `TrackEvent[]` including `step`, sorted by step then MIDI. Includes hidden events but not locks. |

A track holds **128 events total**, not 128 chords. Each pitch or pad counts separately, including hidden events. An array write rejects duplicate pitches, invalid entries or insufficient capacity before changing anything.

### `NoteOptions` and `HitOptions`

| Field       | Applies to | Value                                                                      | Default    |
| ----------- | ---------- | -------------------------------------------------------------------------- | ---------- |
| `velocity`  | Both       | Integer 1–127                                                              | `100`      |
| `duration`  | Notes      | 1/96–128 local steps, fractional allowed                                   | `1`        |
| `nudge`     | Both       | −47/96 to +47/96 local step; negative is early                             | `0`        |
| `condition` | Both       | One `Condition` below                                                      | `"always"` |
| `ratchet`   | Both       | Integer 1–4, **total** attacks                                             | `1`        |
| `accent`    | Both       | Boolean; first attack uses full velocity without changing the stored value | `false`    |
| `slide`     | Notes      | Boolean; slide **from** this note into an eligible following note          | `false`    |

Readback includes defaults, `midi` and `kind: "note"` or `"hit"`. Duration and nudge follow the track division, not the loop length. Playback rounds to the nearest 1/96 step; the score retains the requested fraction. An early step-zero event wraps to the end of the loop.

**Conditions:** `"always"`, `"fill"`, `"notFill"`, `{ chance: 60 }` (10–90 percent in tens), or `{ pass: 2, of: 3 }` (one-based pass, `of` from 2 to 4). Use `"always"` to remove a restriction. Each event is tested once per encounter, not once per repeat.

Ratchets divide the swung step, not the note duration. Repeats taper from the stored velocity. A track can have 384 pending ratchet chains. If full, existing chains finish and a new event plays only its initial attack. For audible slide, use a mono or legato sound and mark the outgoing note. A skipped note can't supply a slide.

## Step locks

Locks are numeric overrides for a **whole nominal step**, even on a rest. They aren't tied to the pitch, nudge, swing or condition of an event. Both step types support:

| Member                                 | Effect                                           |
| -------------------------------------- | ------------------------------------------------ |
| `step.lock("pan", -24)`                | Add or replace one lock.                         |
| `step.lock({ level: 60, reverb: 40 })` | Patch several targets atomically.                |
| `step.locks`                           | Read a detached `StepLocks` map for this step.   |
| `step.unlock("level")`                 | Remove one target.                               |
| `step.unlock()`                        | Remove all locks on the step, preserving events. |

Each track has **32 step/target pairs**, including hidden steps. Strip targets are `level`, `chorus`, `delay`, `reverb` (0–127), `pan` and `filter` (−64…63). Use bare send names, not `sends.delay`. Synth controls use their own integer bounds. On Jacquard, `filter` locks the bipolar track filter; `synth.filter` locks the synth's filter mode. Use the prefix only for a name collision.

A lock doesn't replace the assigned value. LFOs and envelopes keep advancing underneath it. Unlocking reveals the current value, including any edits made while locked. `synth.get(key)` always returns the assignment.

## Modulation

`ParameterValue` is `number | Lfo | Envelope`. Jacquard's `scan`, `bend`, `ripple`, `cutoff` and `resonance` accept signals. Check `control.modulatable` when building an editor. Set a number to replace a signal; set a complete description to replace the number or previous signal.

**Scratchpad:** inspect the assigned motion and a temporary override without needing a live player.

```js
const synth = thing.track(1).instrument("synth");
synth.engine("jacquard", "Vowel Pad");
synth.set({
  cutoff: { type: "lfo", wave: "sine", range: [20, 100], bars: 4 },
  scan: {
    type: "envelope",
    range: [0, 90],
    attack: 0.1,
    decay: 0.3,
    sustain: 0.5,
    release: 0.4,
  },
});
synth.step(0).lock("cutoff", 110);
console.log(synth.get("cutoff"), synth.step(0).locks);
```

- **Both:** `range` is a pair of absolute integer endpoints in the control's range. Reverse the endpoints to invert the motion.
- **`Lfo`:** `wave` is `"sine"`, `"triangle"`, `"saw"` or `"square"`. Supply exactly one rate: `bars` per cycle or `hz` cycles per second, 0.01–32. Optional `phase` is 0–1 cycles, default 0; 1 wraps to 0 during playback.
- **LFO `mode`:** `"transport"` restarts on Play (default with `bars`), `"free"` runs continuously (default with `hz`), `"note"` starts independently per trigger. Rate and mode are independent.
- **`Envelope`:** `attack`, `decay` and `release` are seconds, 0–10. `sustain` is a fraction of the range, 0–1. Optional `loop: true` repeats attack, decay to sustain and release without holding sustain. These units differ from the synth's static integer controls.

## Live playback

`Plaything.create(options?: { monitorCpu?: boolean }): Promise<Plaything>` creates a player. CPU monitoring defaults to `false`. Creation starts the audio connection, **not** the sequencer. A live player has the editing API above, plus:

| Call                                                           | Behaviour                                                                                           |
| -------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| `thing.apply(score)`                                           | Copy a complete score immediately and cancel any pending replacement.                               |
| `thing.apply(score, { quantize: "bar" })`                      | While playing, queue a snapshot for the next global 4/4 downbeat. While stopped, apply immediately. |
| `thing.play()`                                                 | Start from zero. No effect if already playing.                                                      |
| `thing.stop()`                                                 | Stop the sequence and release sequenced notes. Live keys and effect tails can continue.             |
| `thing.panic()`                                                | Stop and silence voices and effects, even if already stopped.                                       |
| `thing.resetLoudness()`                                        | Reset loudness measurement without interrupting playback.                                           |
| `await thing.dispose()`                                        | Close the audio connection and discard pending work. Don't reuse the player or its handles.         |
| `liveSynth.noteOn(midi, velocity?)`, `liveSynth.noteOff(midi)` | Play and release a live key on its original slot.                                                   |
| `liveDrums.hit(midi, velocity?)`                               | Audition a supported pad on the current kit.                                                        |

Live velocity defaults to 100, range 1–127. Live input doesn't write events. Successful edits read back immediately. The player batches synchronous edits and flushes them before live input or transport actions.

**Starting from stopped:** Quiet tracks start at the effective level, pan, sends and strip filter, including step-zero locks. If a track still has a held key, a ringing voice or a local effect tail, it changes smoothly instead. A first note on that same track can share the fade. Running edits and score replacements keep normal smoothing.

### Replacing a playing score

`apply` never starts or restarts playback. It copies BPM, swing and all eight slots, **not** `master` or `fill`. Later edits to the source score don't change the copy. A waiting score replaces the complete live score, including intervening grid edits. Both `apply` and `score.replace(other)` copy the incoming send override map wholesale. In particular, a fresh scratchpad Run that omits an override uses the incoming sound’s default when it takes effect.

```ts
import { Score, type Plaything } from "@plaything/instrument";

export function queueChange(thing: Plaything, original: Score) {
  const next = new Score();
  next.replace(original);
  next.track(1).set("pan", 32);
  thing.apply(next, { quantize: "bar" });
  next.track(1).set("pan", -32); // Does not change the submitted snapshot.
}
```

- Only one score can wait. The latest successful submission wins. A failed scratchpad evaluation submits nothing. **Stop and Panic promote** the pending score without restarting playback.
- While waiting, reads still describe the active score. Listen for `change` and check `thing.queued`; the live model switches when the audio thread acknowledges the bar swap.
- Track loops keep their phase. On unchanged sounds, sounding gates and triggered repeats keep their timing even across division changes. Current-step locks reconcile immediately. Slide needs an actual sounding source; the incoming score supplies the destination. Muting, changing presets, changing voice mode or effective unison size, or converting a slot cancels that slot's repeats.

## Monitoring and errors

`Plaything` extends `EventTarget`. Use `addEventListener` / `removeEventListener` and read the current properties in the listener. Reports describe rendered audio, not a clock for scheduling events.

| Event       | What to read                                                                                                                                                                         |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `change`    | Settings, tracks, events and `queued: boolean` after edits, queueing or activation.                                                                                                  |
| `transport` | `playing: boolean` and `positions: number[]`. `positions[0]` is track 1. Values are zero-based steps or `-1` when inactive.                                                          |
| `meters`    | `meters: Meters \| undefined`. `voices`, `left` and `right` (`peak`, `hold`), `reduction` in dB, `momentary`, `shortTerm`, `integrated` in LUFS, and `truePeak`.                     |
| `cpu`       | `cpu: CpuLoad \| undefined` with monitoring enabled. `average` and `peak` are percentages of the render budget, `overruns` is cumulative, and `coarse` flags a low-resolution clock. |
| `error`     | `ErrorEvent.message` for an audio failure after startup. The player disposes itself; create a fresh instance to retry. Startup failures reject `Plaything.create()` instead.         |

Meters and CPU readings start as `undefined`. **Sound-check console:** inspect them after starting audio with `console.log(window.thing.meters, window.thing.cpu)`.

## Sound catalog

The module exports `engines` (each has `name` and `presets`), `kits` (names), `pads` (`[midi, label]` pairs) and `divisions` (strings). The tables below list all 14 engines, 172 synth presets, 37 kits and 16 pads. In TypeScript you can inspect them directly:

```ts
import { engines, kits, pads, divisions } from "@plaything/instrument";

console.log(engines.find((engine) => engine.name === "JACQUARD")?.presets);
console.log(kits, pads, divisions);
```

### Synth controls

Every engine has `attack`, `decay`, `sustain`, `release` (0–127) and `trim` (−64…63). Other keys are listed below. Unless marked otherwise, values are integers 0–127. For named options, inspect `synth.parameters` to get the label for each numeric value.

| Engine     | Engine-specific keys                                                                                                                                   |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ANALOG`   | `wave` (0…4), `detune`, `mix`, `noise`, `cutoff`, `resonance`, `drive`, `keyTracking`                                                                  |
| `DIGITAL`  | `algorithm` (0…7), `ratio2` (0…14), `ratio3` (0…14), `ratio4` (0…14), `index`, `modDecay`, `feedback`                                                  |
| `LOFI`     | `chip` (0…4), `wave` (0…4), `duty`, `crush`, `sweep`, `vibrato`, `arp` (0…3), `tone`                                                                   |
| `PHASE`    | `wave` (0…7), `wave2` (0…8), `dcw`, `env`, `detune`, `line` (0…1), `sub`                                                                               |
| `WHEEL`    | `registration` (0…15), `sub` (−8…8), `body` (−8…8), `top` (−8…8), `percussion` (0…6), `click`, `drive`, `rotor` (0…2)                                  |
| `NOISE`    | `mode` (0…3), `color`, `frequency`, `resonance`, `tracking`, `density`, `drift`, `crush`                                                               |
| `VOICE`    | `vowel`, `vowel2`, `talk`, `shift` (−12…12), `buzz`, `breath`, `q`, `random`                                                                           |
| `TRIO`     | `wave` (0…15), `interval2` (−24…24), `interval3` (−24…24), `detune` (0…50), `mode` (0…3), `cutoff`, `resonance`, `pulseWidth`                          |
| `PHYS`     | `model` (0…3), `structure`, `brightness`, `damp`, `position`, `accent`, `bow`, `excitation`                                                            |
| `FM6`      | `algorithm` (0…32), `feedback` (−7…7), `modLevel` (−64…63), `modRatio` (−16…16), `modEnvelope` (−64…63), `velocityMod` (−7…7), `detune`, `patch` (0…7) |
| `SAMPLE`   | `set` (0…7), `tune` (−24…24), `bits`, `loop` (0…1), `cutoff`, `drive`                                                                                  |
| `GRAIN`    | `source` (0…7), `position`, `size`, `density`, `pitch` (−24…24), `spread`, `random`, `tone`                                                            |
| `SLICE`    | `source` (0…4), `division` (0…4), `start` (0…31), `pitch` (−24…24), `mode` (0…2), `reverse` (0…1), `sliceDecay`, `tone`                                |
| `JACQUARD` | `table` (0…8), `scan`, `bend`, `ripple`, `cutoff`, `resonance`, `filter` (0…3), `drive`                                                                |

### Presets

Use the engine name and one of its listed presets with `synth.engine(name, preset)`. The first item in each row is the default for an explicit engine load.

| Engine     | Preset names                                                                                                                                                                                                                                                       |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ANALOG`   | 808 BOOM, 808 DIRTY, SUB BASS, 808 SLIDE, ACID 303, PLUGG BASS, REESE, WOBBLE, FUNK BASS, G-FUNK LD, TRAP PLUCK, SYN BRASS, SUPERSAW, WARM PAD, DARK STR, ATMOS PAD, PAN FLUTE, FAT LEAD, MONO BASS, PWM LEAD, SAW BASS, SINE PAD, INIT                            |
| `DIGITAL`  | RHODES, DX RHODES, WURLI, CLAV, M1 PIANO, AFRO KEYS, TRAP BELL, MUSIC BOX, MARIMBA, KALIMBA, PLUGG BELL, GLASS PAD, FM BASS, STEEL DRUM, GLOCKEN, CELESTA, XYLOPHONE, HARP, BASS GTR, TUBE BELL, FM PLUCK, FM GRAND                                                |
| `LOFI`     | GAME LEAD, GB BASS, 8BIT ARP, NES BASS, CHIP CHORD, 1BIT BEEP, WAVE LEAD, CHIP NOISE                                                                                                                                                                               |
| `PHASE`    | CZ BASS, SOFT KEYS, CZ STRING, RESO PLUCK, CZ BRASS, CZ LEAD, CZ PAD, CZ RESO                                                                                                                                                                                      |
| `WHEEL`    | SOUL ORGAN, GOSPEL, JAZZ ORGAN, DIRTY B3, HOUSE ORGN, ROCK ORGAN, CHAPEL, REGGAE ORG                                                                                                                                                                               |
| `NOISE`    | WIND, RAIN, NZ ARCADE, NZ METAL, OCEAN, VINYL, HISS, RISER, NZ SNARE, BITCRUSH, RADIO                                                                                                                                                                              |
| `VOICE`    | CHOIR AAH, SOUL OOH, TALKBOX, WOW BASS, HARMONICA, ROBOT, VOX PAD                                                                                                                                                                                                  |
| `TRIO`     | FAT BASS, MIN STAB, MIN7 STAB, RAVE STAB, DUB CHORD, SAW PAD, SYNC LEAD, HOOVER, ACCORDION, ENSEMBLE, 80S POLY, SQR LEAD, POWER STAB, PULSE PAD                                                                                                                    |
| `PHYS`     | BELL TREE, MODAL BAR, STR PLUCK, BOWED MTL, THUMB PNO, HAND DRUM, MEMB TOMS, SITAR, PHYS HARP, NYLON GTR, STEEL GTR, MUTED GTR, PLUCK BASS, KOTO, BANJO, CELLO BOW, TANPURA, CHIMES, BIG BELL, VIBRA BAR, GLASS BOWL, STEEL PAN, WOOD BLOCK, TABLA, CONGA, TIMPANI |
| `FM6`      | TINE EP, GLASS BELL, ROUND BASS, BRASS SECT, SOFT PAD, WOOD BARS, DRAWBARS, NYLON PICK                                                                                                                                                                             |
| `SAMPLE`   | GRAND PNO, UP BASS, VIBES, HORN STAB, STRING STB, LOFI FLUTE, SCRATCH, GM KIT, DUSTY PNO, LOFI KEYS, DEEP BASS                                                                                                                                                     |
| `GRAIN`    | LOFI CLOUD, VIBE HAZE, FLUTE DUST, STR CLOUD, SHIMMER, DRONE, PNO FREEZE, HORN CLOUD                                                                                                                                                                               |
| `SLICE`    | BREAK 16, CHOP 8, REVERSE, USR SLICE                                                                                                                                                                                                                               |
| `JACQUARD` | JACQUARD, VOWEL PAD, GLASS KEYS, GROWL, WOBBLE, OCTAVE PAD, SPIRAL PAD, CHIP LEAD, SHIMMER, NASAL LEAD, DIGI PLUCK, SCAN PLUCK, MORPH PAD, LOOP SCAN                                                                                                               |

### Drum kits and pads

**Kit names:** ACOUSTIC, DEEP, TIGHT, BRIGHT, DUST, 808, 909, 606, 80S, VINTAGE, TRAP, DRILL, BOOMBAP, LO-FI, PHONK, HOUSE, D.HOUSE, TECHNO, MINIMAL, ELECTRO, DISCO, GARAGE, JUNGLE, DUBSTEP, DEMBOW, AMAPIANO, AFRO, LATIN, TRIBAL, SYNTHWV, CHIP, ARCADE, GLITCH, INDUSTR, HYPER, AMBIENT, JAZZ.

| MIDI | Pad      | MIDI | Pad     |
| ---- | -------- | ---- | ------- |
| 36   | Kick     | 40   | Snare 2 |
| 35   | Kick 2   | 43   | Low tom |
| 38   | Snare    | 48   | Hi tom  |
| 39   | Clap     | 49   | Crash   |
| 42   | Hat      | 51   | Ride    |
| 46   | Open hat | 70   | Shaker  |
| 44   | Pedal    | 63   | Conga   |
| 37   | Rim      | 56   | Cowbell |

## Type exports

Use `import type { NoteOptions, TrackEvent } from "@plaything/instrument"` for types. `Score` and `Plaything` are classes, so each is both a value and a type.

| Area                      | Exported types                                                                                                                               |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Settings and sound        | `ScoreSettings`, `TrackSettings`, `VoiceSettings`, `DrumPadValues`, `DrumKitValues`, `Sends`, `Control`, `ParameterValue`, `Lfo`, `Envelope` |
| Detached handles          | `Track`, `Instrument`, `Synth`, `Drums`                                                                                                      |
| Patterns                  | `SynthStep`, `DrumStep`, `TrackEvent`, `NoteOptions`, `HitOptions`, `Condition`, `StepLocks`                                                 |
| Live handles and readings | `LiveSettings`, `LiveTrack`, `LiveInstrument`, `LiveSynth`, `LiveDrums`, `Meters`, `CpuLoad`                                                 |
