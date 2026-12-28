# The imperative instrument API

**Detached editing, live playback, articulation and next-bar replacement are implemented.** Use the temporary [SLOOP 3 entry point](../packages/sloop/README.md#live-sloop-3-playback). Both apps, including the sequencer scratchpad, use this entry point. The root import still uses SLOOP 2.

`@plaything/sloop` lets callers **edit, inspect and play** an instrument. A slider can change one control. A scratchpad can prepare a complete score. Both use the same editing operations. The apps are proofs of concept for a code-first instrument, not the source of its API policy. How to generate music or express it in Fluid is a [separate concern](decisions/003-typescript-api-boundary.md).

| Intent                | Convention                                                                        |
| --------------------- | --------------------------------------------------------------------------------- |
| Edit configuration    | `set(key, value)` or `set({ ... })`. Only supplied fields change.                 |
| Inspect configuration | `get(key)` or `get()` for all settings on that object, not the whole object tree. |
| Perform an action     | Explicit verbs such as `play()`, `clear()` and `apply(score, options)`.           |
| Observe runtime state | Read-only properties such as `playing`, `positions` and `meters`.                 |

Reads reflect edits immediately. Values are plain data, copied on the way in and out. Validate a whole call before changing anything: one invalid field rejects a grouped write. Separate calls run in order, not as one transaction. The examples below share bindings.

## 1. Scores, tracks and instruments

```ts
import { Score } from "@plaything/sloop/sloop3";

const score = new Score();
score.set("bpm", 108);

const track = score.track(3);
track.set({ length: 16, division: "1/16", level: 80 });

const synth = track.instrument("synth");
synth.engine("jacquard", "Vowel Pad");

const drums = score.track(8).instrument("drums");
drums.kit("909");
```

- A **Score** has no audio or transport. It starts with default sounds, empty patterns and a mixer, not the previous performance. Each explicit Run in the sequencer evaluates against a fresh SLOOP 3 `Score` bound to `sloop`. Loading saved text never evaluates it.
- A **Sloop** has the same editing interface plus audio, live input, transport and monitoring. Its live instrument handles add audition commands. A score's handles don't have those methods.
- A **track** is a stable slot, numbered 1–8. It owns the clock, pattern, mixer and sends. Slots 1–7 start on ANALOG/INIT; slot 8 starts on the 808 kit. These are also the defaults on a change of kind. Any slot can change kind. `score.replace(other)` copies another score without replacing the track handles.
- An **instrument** exposes the sound controls and event operations appropriate to its kind. Synth steps have `note`, not `hit`; drum steps have `hit`, not `note`. TypeScript can catch those mistakes before playback.

### Inspect without assigning

```ts
const current = track.instrument(); // Synth | Drums
if (current.kind === "synth") {
  current.set("cutoff", 80);
}

const sameSynth = track.instrument("synth");
sameSynth.get("cutoff"); // 80, not the factory value
```

`instrument()` never changes the slot. `instrument("synth")` returns a `Synth`; `instrument("drums")` returns `Drums`. Asking for the **current kind** returns the existing instrument unchanged. Use the no-argument form when a caller must not reassign a track.

**Switching kind is destructive.** Clear only that slot's old voices, events and locks (including hidden steps). Load the new kind's default sound and keep the track's send overrides. Keep the slot's length, division, swing, level, pan, mute and running phase. Any confirmation dialog is caller policy. Reject stale instrument and step handles after reassignment, including reassignment by a score swap. Never reinterpret a pitch as a pad. See [ADR 011](decisions/011-eight-assignable-tracks.md).

## 2. Sounds and parameter values

`synth.engine(name)` loads the engine's default preset. Pass a second name to select a specific preset in the same operation. `synth.preset(name)` loads another preset on the current engine; `drums.kit(name)` loads a kit. Validate both names before switching. Sound changes within a kind preserve events and only locks whose targets and values are valid for the new sound. They cut the old voices and cancel pending repeats on that slot. Loading a sound supplies new [send defaults](#track-send-overrides), not new overrides.

Every synth exposes [`synth.voice`](typescript-api.md#synth-voice) for mode, voice allocation, glide, note priority and unison detune. These settings belong to the preset, not the track mixer. They use string choices and integer settings rather than the synth's modulated signal values. A score includes all six; `synth.voice.reset()` restores just those settings. Changing mode or the effective unison size ends the slot's current gestures without resetting its pattern or clock. See [ADR 013](decisions/013-preserve-sounding-gestures.md).

Use the `engines`, `kits` and `pads` catalogs for discovery. Names are case-insensitive. Read the current selection from `synth.engineName` and `synth.presetName`, or `drums.kitName`. An explicit `engine(name)` loads the first listed preset, even on a slot initialized with INIT. Refresh control lists on sound changes. `synth.parameters`, `drums.parameters` and `drums.pad(midi).parameters` describe keys, labels, bounds, choices and modulation support. Sampled kits have no editable controls: `drums.parameters` is empty and `drums.editable` is false. A choice has a numeric value and a display label. For example, on Jacquard, `synth.set("filter", 2)` selects LP24 and `synth.get("filter")` returns `2`.

```ts
synth.set({
  cutoff: 80,
  resonance: 30,
  scan: { type: "lfo", wave: "sine", range: [20, 100], bars: 4 },
  bend: {
    type: "envelope",
    range: [0, 55],
    attack: 0.2,
    decay: 1,
    sustain: 0.4,
    release: 0.5,
  },
});

const other = score.track(4).instrument("synth");
other.engine("jacquard");
other.set("scan", synth.get("scan")); // copies the LFO, not a sample of it
other.set(synth.get()); // copies all parameters, not the mixer or events

synth.set("scan", 40);
synth.get("scan"); // 40; the other synth still has its LFO
```

**One parameter, one value:** a number, an LFO description or an envelope description. `get` returns what is assigned, never a hidden base or an instantaneous reading. Assigning a number replaces motion; assigning motion replaces the number. Each description is a complete value, not a partial edit of the previous one. No constructors, modulation slots or separate clear operation. See [ADR 012](decisions/012-modulation-as-parameter-values.md).

### LFOs

```ts
synth.set("cutoff", {
  type: "lfo",
  wave: "saw",
  range: [100, 20],
  bars: 2,
  mode: "note",
  phase: 0.25,
});
```

- **Range** maps normalized 0 and 1 to the two absolute endpoints. At phase zero, a range of `[20, 100]` gives a sine starting at 60 and rising, a triangle or saw at 20 and rising, and a square at 100. Reverse the endpoints to invert the waveform.
- **Phase** is a fraction of a cycle, default 0; 1 wraps to 0. The example starts at 80 and falls. Phase changes where the cycle starts, not how fast it runs.
- **Rate** is exactly one of `bars` per cycle (4/4, follows tempo) or `hz` (cycles per second), 0.01–32. **Mode** independently chooses the time origin:

| Mode          | Time origin                                                                        |
| ------------- | ---------------------------------------------------------------------------------- |
| `"transport"` | Shared musical start. Play from stopped resets phase. Default for `bars`.          |
| `"free"`      | Continuous rendered time, unaffected by transport restart. Default for `hz`.       |
| `"note"`      | Each triggered note starts at the specified phase without restarting other voices. |

Controls with the same clock and rate maintain their relative phase. Equal offsets align them; a difference of 0.5 puts them half a cycle apart. Writing an equal description again doesn't restart the signal. A two-bar note LFO follows tempo changes but starts independently for each trigger. Pitch-only legato doesn't retrigger it. While stopped, clocks continue for live keys and releases; the next Play resets only the transport clock.

### Envelopes

`range` means **[rest, attack destination]**. Attack, decay and release are seconds (0–10); sustain is a fraction of the range (0–1). With `[100, 20]` and sustain 0.5, cutoff moves from 100 to 20, settles at 60, then returns to 100. Early note-off releases from the current value. Optional `loop: true` repeats attack, decay and release without holding sustain.

Initially only Jacquard's Scan, Bend, Ripple, Cutoff and Resonance accept signals, one per control, with integer endpoints 0–127. Reject unsupported targets or invalid ranges atomically; don't silently ignore motion.

## 3. Events and local time

```ts
const step = synth.step(0);
step.note(60, { duration: 4 });
step.note(60, { velocity: 120 }); // keeps duration 4
step.read(60);
```

**Notes and hits are additive.** The key is the step and MIDI pitch within the track. A new pitch gets defaults; a repeated pitch changes only the supplied fields. Nudge never changes identity. Arrays apply the same edit to each pitch independently. Reject duplicate pitches, invalid entries or overflow before mutating any of them.

- `step.read()` returns a detached list (empty for a rest). `step.read(midi)` returns one event or `undefined`. `step.remove(midi)` removes just that event. `step.clear()` clears both events and locks at the position. To remove events without clearing locks, use `remove`.
- `track.events` includes step indices and hidden events, ordered by step then pitch. `track.clear()` clears all events and locks, not its sound or settings. Steps are 0–127. Shortening a loop hides later steps; they still count toward the **128 events per track**. Capacity is not polyphony.
- Synth notes use MIDI 0–127 and have a duration. Hits use supported GM pitches from `pads`, not internal lane numbers. Both have velocity 1–127 (default 100), nudge (default 0) and one condition.

### Duration and nudge are measured in steps

`division` determines how long a step lasts. `length` (1–128) determines when the track repeats. At 120 BPM, `duration: 1.5` lasts 750 ms at `"1/4"` and 375 ms at `"1/8"`. Changing just the loop length doesn't change either duration. The default is one step.

`nudge: 0.1` means a tenth of a step late; negative is early. An early step-zero event wraps to the end of the loop. The score keeps the requested fractions exactly. Duration accepts 1/96 through 128 steps; nudge accepts −47/96 through +47/96. The playback conversion rounds to the nearest 1/96 step, with ties away from zero. For example, ±0.1 reads back as ±0.1 and converts to ±10 native ticks.

Conditions are plain values: `"always"` (default), `"fill"`, `"notFill"`, `{ chance: 60 }` (10–90% by tens), or `{ pass: 2, of: 3 }` (one-based, 2–4 passes). SLOOP tests each event on each encounter. Conditions replace one another; setting `"always"` removes a restriction.

### Locks and articulation

Both synth and drum steps support `lock(key, value)`, `lock({ ... })`, `unlock(key)`, `unlock()` (all locks at that step) and the read-only `locks` getter (a detached map). A grouped lock edit patches only named targets and validates atomically; names are trimmed and case-insensitive, and duplicate aliases are rejected. Values are integers, not signal descriptions. Removing an event doesn't remove its step's locks.

```ts
step.lock({ pan: -24, reverb: 32 });
step.unlock("pan");
```

- Both kinds accept `level`, `chorus`, `delay` and `reverb` (0–127), plus `pan` and `filter` (−64…63). `filter` is the bipolar track strip filter, not the synth's filter mode; on Jacquard use `step.lock("synth.filter", 2)` to select LP24. `synth.set("filter", 2)` instead changes the assigned mode.
- Synth steps also accept the current engine's available catalog controls with native IDs 0–11 or 15 (trim), using their raw `synth.parameters` bounds. Only a synth key that collides with a strip key needs the `synth.` prefix. There are **32 step/target pairs per track**, independent of the 128-event limit. Hidden steps count toward both limits.
- A lock is active for the nominal step even on a rest, with a skipped event or when its trigger is nudged or swung. Active locks reconcile immediately on edits and swaps, including one-step loops. Their numeric values override playback after modulation; assigned values and phase are unchanged. Because locks act on the strip and patch, a held or auditioned voice can hear them even though live input isn't a sequenced event.

| Setting   | Where                                                                     | Playback                                                                                                                                                                                              |
| --------- | ------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `swing`   | `score.set("swing", n)`, `sloop.set("swing", n)`, `track.set("swing", n)` | Integer 0–100, default 0 at each level. Add global and track values and cap at 100; straight divisions delay odd zero-based steps by up to half a step. Triplets ignore sequencer swing.              |
| `ratchet` | `note` and `hit` options                                                  | Integer 1–4, default 1; total triggers, not extra repeats. One condition test launches the group. Spacing uses the launching step and swing, not note duration; repeats normally taper in velocity.   |
| `accent`  | `note` and `hit` options                                                  | Boolean, default `false`. Forces full velocity on the first attack. Repeats taper from the original stored velocity.                                                                                  |
| `slide`   | `note` options only                                                       | Boolean, default `false`. Outgoing intent toward an actual subsequent trigger using an eligible sounding sequenced mono voice. A live key, skipped note, or inferred preceding event is not a source. |

A track can have **384 ratchet chains waiting to finish**, independently of its 128 authored events. Very dense successive edits or score replacements can exhaust that pool. Existing chains keep their repeats. A new ratcheted event still plays its first attack, but skips its repeats if no slot is free.

The host latches slide overlap on the launching grid, taking nudge and swing into account. That overlap sets a deadline, not a promised destination: only an actual incoming trigger before release can consume the intent. These options patch per event, just like velocity. For replacement semantics see [ADR 013](decisions/013-preserve-sounding-gestures.md).

## 4. Mixer, playback and score replacement

### Track send overrides

A track send feeds a shared effect. The current preset or kit supplies defaults for chorus, delay and reverb. Explicit track overrides win per key regardless of call order, and survive reloading or changing the sound, even across instrument kinds. Zero and values equal to the current default still count as overrides.

```ts
track.set({ sends: { reverb: 50 } });
synth.engine("jacquard", "Vowel Pad");
track.set("sends", { delay: 0 }); // leaves reverb overridden
track.sendOverrides; // { reverb: 50, delay: 0 }
track.set({ sends: { reverb: null } }); // use the current preset's reverb (40)
track.set({ sends: null }); // release all overrides
```

`track.get("sends")` and `track.get().sends` return the three resolved base numbers. The read-only `track.sendOverrides` getter returns a detached `Partial<Sends>` containing only explicit numbers. Step locks temporarily take priority in playback without changing either read.

### Live input and transport

The live player loads the packaged [browser host](../vendor/sloop3-fm1/browser/README.md) and waits for its first render before resolving. Use the score from the examples above.

```ts
import { Sloop } from "@plaything/sloop/sloop3";

// From a user gesture, on HTTPS or localhost:
const sloop = await Sloop.create({ monitorCpu: true });
sloop.apply(score);
sloop.set({ bpm: 120, master: 1, fill: false });

const liveTrack = sloop.track(3);
liveTrack.set("mute", true);
const liveSynth = liveTrack.instrument("synth");
liveSynth.noteOn(60, 96); // sequence mute doesn't mute the keyboard
liveSynth.noteOff(60);
sloop.track(8).instrument("drums").hit(42, 72); // audition, not a step edit

sloop.addEventListener("transport", () => console.log(sloop.positions));
sloop.addEventListener("change", () => console.log(sloop.get()));
sloop.play();
```

- Both `Score` and `Sloop` accept `bpm` (40–240) and global `swing`. Only the live instrument accepts `master` (linear gain 0–2, unity 1, default +2 dB) and `fill` (boolean latch). Flush pending edits before audition or Play. Release a held key on its original slot, not the current selection.
- `play()` starts at zero and does nothing if already playing. `stop()` releases sequenced notes naturally; held live keys, drum tails and effects can continue. `panic()` stops and immediately silences voices and effects, even while stopped. Neither erases the composition. Finish with `await sloop.dispose()`.
- Listen for `change` for edits, `transport` for `playing` and eight `positions` in slot order (−1 inactive). Reports describe playback; never schedule from them.
- `meters` reports voice count, stereo peaks and holds, limiter reduction, LUFS and true peak. `resetLoudness()` resets measurement, not playback. `cpu` reports optional render-budget usage. Read `sloop.meters` and `sloop.cpu` on their respective events; both start undefined.
- Creation rejects on failure. Invalid edits throw synchronously. Listen for `error` for later audio failures.

### Applying a complete score

```ts
const next = new Score();
next.replace(score);
next.track(3).set({ sends: { delay: 12 } });
sloop.apply(next, { quantize: "bar" });
next.track(3).set({ sends: { delay: 64 } }); // applied snapshot still has 12
```

`apply` and `score.replace(other)` copy the incoming send overrides wholesale, not as a patch. An omitted override uses the incoming sound’s default. This also applies to a queued snapshot or a fresh scratchpad Run. In this example the live mute and tempo revert to the score's settings at the swap. Master, fill, held keys and meters are not score data. Applying never starts or restarts playback.

- `apply(score)` takes effect immediately and supersedes any queued score. The bar option also takes effect immediately while stopped.
- While playing, `{ quantize: "bar" }` queues a copied snapshot for the next global 4/4 downbeat. The latest accepted request wins; invalid calls leave the queue and active score alone. Live edits still apply immediately, but the swap replaces the score data, including intervening edits.
- Listen for `change` when a score is queued or becomes active. Read `sloop.queued` (a read-only boolean) for an outstanding replacement; live reads switch to the queued score on worklet acknowledgement. Stop and Panic instead promote the waiting score as part of stopping, without restarting playback.
- Immediate edits and bar swaps preserve native track phase, unchanged motion, scheduled releases and latched ratchets on unchanged sounds, even when the division changes. Current-step locks reconcile against the incoming pattern. A changed preset or kind cuts the affected slot's voices and cancels repeats. This is native sequencer event ordering, not a sample-accuracy guarantee. See [ADR 006](decisions/006-pattern-buffering.md).

## Implementation checkpoints

- **Detached model:** 90 BPM, 16 sixteenths, swing 0, level 89 (0–127), pan 0 (−64…63), unmuted, sends 0–127. The live adapter translates mixer units at the package boundary and applies the [native timing limits](decisions/009-sloop-3-migration.md#editing-a-score).
- **Modulation:** the [browser firmware](decisions/012-modulation-as-parameter-values.md#firmware-implications) supports phase, all clock/rate combinations and per-note restart on the five Jacquard targets. The live adapter sends the assigned descriptions, not modulation samples.
- **App compatibility:** the [sequencer](../apps/sloop-sequencer/README.md) edits individual pitches and pads and exposes articulation and step locks. Pad audition is separate from editing the score. Exposed controls do not imply SLOOP 2 parity. Use durations instead of ties; sequenced arp and strum are deferred. Saved scratchpad text is not silently rewritten or run.
