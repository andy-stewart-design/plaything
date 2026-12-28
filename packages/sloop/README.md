# @plaything/sloop

The root import still supplies SLOOP 2. During migration,
[`@plaything/sloop/sloop3`](#detached-sloop-3-scores) exposes the new
score model and [live player](#live-sloop-3-playback) separately.

Call `Sloop.create()` from a user gesture on HTTPS or localhost. Each instance
owns one AudioContext and one firmware sequencer. No JavaScript timer is needed.

```ts
import { Sloop } from "@plaything/sloop";

const sloop = await Sloop.create();
sloop.bpm(120);

const bass = sloop.track(1);
bass.engine("analog");
bass.preset("Acid 303");
bass.configure({ length: 8, division: "1/16", level: 92 });
bass.step(0).note(36, { accent: true });
bass.step(1).tie();
bass.step(3).note(39, { slide: true });
bass.step(4).note(43);
bass.step(6).note(36, { velocity: 82, ratchet: 2 });
bass.step(6).lock("pan", -24);

const keys = sloop.track(2);
keys.step(0).note([60, 63, 67]);
keys.step(1).tie();

const { drums } = sloop;
drums.kit("909");
for (const i of [0, 4, 8, 12]) drums.step(i).hit(36);
for (const i of [2, 6, 10, 14]) drums.step(i).hit(42, { velocity: 72 });
drums.step(12).hit(38);

sloop.addEventListener("transport", () => console.log(sloop.positions));
sloop.play();
```

## Transport and state

- `bpm()` reads the tempo (default 90); `bpm(value)` sets 40–240 BPM.
- `play()` starts at the beginning and does nothing if already playing.
  `stop()` stops playback. `panic()` also silences live notes. Call
  `await sloop.dispose()` when finished.
- `playing` reflects the requested transport state. `positions` is a snapshot
  of the last reported steps in synth 1, 2, 3, drums order; -1 means inactive.
  Listen for `transport` on start, stop and position changes. Reports are for
  display, not scheduling: a one-step loop can keep the same position.
- `change` fires on edits, separate from playhead updates. Reads see edits
  immediately. Synchronous writes share one worklet snapshot, sent before
  playback or live notes. Edits are not quantized to a bar boundary.
  Listen for `error` for worklet failures after startup.
- Synth tracks are **1–3**. Steps are **0–63**. Both synths and drums have
  `settings()` and `configure({ ... })`. Changing sounds, kits or loop lengths
  leaves the pattern and mixer intact. Shortening a loop hides later steps;
  it does not erase them.

| Setting  | Values                                            | Default              |
| -------- | ------------------------------------------------- | -------------------- |
| length   | 1–64 steps                                        | 16                   |
| division | See exported `divisions`; 8T and 16T are triplets | 1/16                 |
| swing    | 0–100                                             | 0                    |
| level    | 0–127                                             | 104 synth, 100 drums |
| pan      | -64–63                                            | 0                    |
| mute     | boolean                                           | false                |

Synth tracks also accept `strum` (integer milliseconds, −60 to +60, default 0).
For example, `keys.configure({ strum: 20 })` starts each note of a sequenced
chord 20 ms after the previous one, lowest pitch first. Use `-20` for highest
first, or `0` for simultaneous notes. Read it with `keys.settings().strum`.
Short gates can cut off late notes. Strum doesn't apply to arpeggiator pulses.

## Applying a complete score

```ts
import { Score } from "@plaything/sloop";

const score = new Score();
score.bpm(116);
score.drums.step(0).hit(36);
sloop.apply(score, "bar");
```

A new `Score` has empty patterns, default sounds and mixer settings, and no
audio or transport. Edit it with the same BPM, track and drum controls.
`sloop.apply(score)` replaces the whole composition immediately; omitted
steps and locks are cleared. Applying a score doesn't start or restart playback.

With `"bar"` while playing, the latest snapshot waits for the next global 4/4
downbeat. The worklet applies differences against the live instrument before
the first events of that bar, without resetting individual track phases.
Listen for `change` and read `sloop.queued` to follow pending changes. Live
edits remain immediate until the swap. An immediate replacement supersedes
a queued one. Stopping or using Panic applies the waiting score while stopped.

## Sequenced arpeggiator

On a synth track, use a slow pattern division for chord changes and a separate
arp rate for pulses. This works on a live `Sloop` or a `Score`:

```ts
const keys = sloop.track(2);
keys.configure({ length: 4, division: "1/4" });
keys.arp({ mode: "up", rate: "1/16", octaves: 1, gate: 64 });
keys.step(0).note([60, 63, 67]);
keys.step(1).tie();
keys.step(2).note([56, 60, 63]);
keys.step(3).clear();
```

A note step replaces the held chord and restarts the note order, not the clock.
A tie continues that order. A rest releases the chord. Here the first two
beats play C E♭ G C / E♭ G C E♭, then A♭ C E♭ A♭, then a beat of rest.

`keys.arp()` returns the current settings. Pass a partial object to change
them. Settings survive preset changes, independently of the preset's live
keyboard arp. `keys.arp({ mode: "off" })` restores direct step playback.

| Setting     | Values                                                                                                                                       | Default |
| ----------- | -------------------------------------------------------------------------------------------------------------------------------------------- | ------- |
| mode        | `off`, `up`, `down`, `upDown`, `random`, `ordered`, `repeat`, `downUp`, `upOctave`, `converge`, `diverge`, `pinky`, `thumb`, `walk`, `chord` | `off`   |
| rate        | `1/4`, `1/8`, `1/16`, `1/32`, `8T`, `16T`                                                                                                    | `1/16`  |
| order       | `note` (by pitch) or `play` (as entered)                                                                                                     | `note`  |
| octaves     | 1–4                                                                                                                                          | 1       |
| gate        | 1–127 (128ths of a pulse)                                                                                                                    | 64      |
| swing       | 0–100 on straight rates                                                                                                                      | 0       |
| probability | 0 (never)–127 (always), per pulse                                                                                                            | 127     |

The exported `arpModes`, `arpRates` and `arpOrders` list the options.
Pulses use velocity 100 instead of step velocity, accent, slides or ratchets.
Step locks still apply. Enabling mid-step waits for the next note step.
A chord that falls entirely between pulses produces no attack.

## DSP load

Opt in with `Sloop.create({ monitorCpu: true })`. Listen for the `cpu` event
and read `sloop.cpu` (undefined before the first report). The worklet times
the combined stereo render, including all four tracks, even when stopped.

- `average` and `peak` are percentages of available audio time, updated
  roughly four times per second. Peak is the busiest render quantum.
- With a millisecond clock (`coarse: true`), peak uses the busiest ~50 ms
  group instead. One millisecond alone is ~34% of a 128-frame quantum.
- `overruns` counts individual renders that exceeded their audio budget
  since creation, excluding ambiguous readings within one millisecond on
  coarse clocks. This is not a count of audible glitches or device underruns.

## Editing steps

- `track.step(i).note(midi, options)` replaces a step with one note or up to
  four simultaneous MIDI notes (0–127). Options: `velocity` 1–127 (default 100),
  `accent` (forces 127), `slide` (into the next step) and `ratchet` (1–4 hits
  per note). `tie()` extends the previous note. Ratcheted notes retrigger
  rather than sustaining into ties or slides.
- `drums.step(i).hit(midi, options)` adds or replaces just that pad;
  `remove(midi)` removes it. See exported `pads`, `kits` and `drumVelocities`.
  Each hit has its own ratchet (1–4) and velocity (42, 72, 100 or 127).
  `drums.kit()` reads the selected kit. Live `drums.hit(midi, velocity, kit)`
  still accepts 1–127 and can audition another kit without changing the sequence.
- `step.read()` returns a detached snapshot: a synth note, tie or rest
  (see `SynthStep`), or a list of `DrumHit`s. `step.clear()` erases that
  step and its locks. `track.clear()` does the same across all 64 steps.
- `step.lock(name, value)` overrides a parameter on that step, including
  rests. Use `getLock(name)` to read it and `lock(name, null)` to remove it.
  Each track holds 24 distinct step/parameter pairs. Synth locks support
  `level`, `pan`, `attack`, `decay`, `sustain`, `release`; drums support `pan`.
  Engine-specific locks are excluded because the firmware validates them
  against the outgoing engine during a sound change.

For live synth controls, see the [sound check example](../../apps/sloop-poc/README.md).
Run `pnpm --filter @plaything/sloop test` to test the pattern API and render
audio with the packaged worklet and WASM.

## Detached SLOOP 3 scores

This temporary entry point exports `Score`, `Sloop`, the `engines`, `kits`,
`pads` and `divisions` catalogs, and the associated TypeScript types.
Creating a score doesn't fetch WASM or start audio. Don't pass these
scores to the SLOOP 2 player. Both the sound check and the sequencer,
including its scratchpad, use this temporary entry point.

```ts
import { Score } from "@plaything/sloop/sloop3";

const score = new Score();
score.set("bpm", 108);
const track = score.track(3);
track.set({ length: 7, division: "1/16", level: 80 });

track.set("sends", { delay: 20 }); // survives preset and kit changes
const synth = track.instrument("synth");
synth.engine("jacquard", "Vowel Pad");
synth.set({
  cutoff: 80,
  scan: { type: "lfo", wave: "sine", range: [20, 100], bars: 4 },
});
synth.step(0).note(60, { duration: 1.5 });
synth.step(0).note(60, { velocity: 72 }); // keeps the duration
console.log(track.get("sends"), track.sendOverrides); // base sends and { delay: 20 }
```

Use `track.instrument()` to inspect without assigning. Changing between
`"synth"` and `"drums"` clears that slot's events and locks and invalidates its old
instrument and step handles. Use `score.replace(other)` to copy an entire
score without sharing mutable state. See the [instrument API](../../docs/instrument-api.md)
for event editing, parameter values and playback.

Preset and kit defaults fill in any sends the track hasn't overridden.
Even a zero or default-matching override survives sound reloads and kind changes.
`track.set({ sends: { delay: null } })` releases just delay to the current default;
`track.set({ sends: null })` releases all overrides. Omitted keys are unchanged.
`track.sendOverrides` is a read-only getter returning a detached `Partial<Sends>`.
Step locks take temporary playback priority, without changing the overrides or
resolved base reads (`track.get("sends")` and `track.get().sends`).

Both step kinds support `lock(key, value)`, `lock({ ... })`, `unlock(key)`,
`unlock()` and a detached `locks` map. Locks are numeric overrides on the
nominal step, including rests, with 32 step/target pairs per track. `filter`
is the bipolar strip filter; `synth.filter` is Jacquard’s filter mode.
Global and track `swing` are integers 0–100; `note` and `hit` options include
`ratchet` (1–4) and boolean `accent`. Only `note` accepts boolean `slide`
(outgoing intent). See [locks and articulation](../../docs/instrument-api.md#locks-and-articulation)
for targets, ranges and timing.

## Live SLOOP 3 playback

Use the same entry point for the player and the score above:

```ts
import { Sloop } from "@plaything/sloop/sloop3";

// From a user gesture, on HTTPS or localhost:
const sloop = await Sloop.create({ monitorCpu: true });
sloop.apply(score);
sloop.play();
```

- `apply(score)` copies all eight tracks, tempo and global swing immediately and cancels any
  waiting replacement. Like `score.replace(other)`, it copies incoming send overrides
  wholesale: absent overrides use the incoming sound’s defaults. `apply(score, { quantize: "bar" })` is also immediate
  while stopped. Neither starts or restarts transport.
- While playing, `{ quantize: "bar" }` queues one copied snapshot for the next
  global 4/4 downbeat. The latest accepted request wins; later edits to the
  source score don't change the snapshot. Listen for `change` and read the
  boolean `sloop.queued` to observe the queue. The live score reflects the
  queued replacement when the worklet acknowledges it.
- Immediate edits and bar swaps preserve track phase, scheduled releases and
  latched ratchets on unchanged sounds, including across division changes.
  Locks reconcile immediately at the current nominal step. A changed preset
  or kind cuts that slot's voices and cancels repeats. See
  [ADR 013](../../docs/decisions/013-preserve-sounding-gestures.md).
- Edit the live tracks just like the score. Only live synths have
  `noteOn(midi, velocity)` and `noteOff(midi)`; only live kits have
  `hit(midi, velocity)`. Velocity defaults to 100. Mute affects the sequence,
  not live input. Release on the same handle that started the note.
- `sloop.set({ bpm: 110, master: 1, fill: false })` adjusts tempo, linear
  master gain (0–2, default +2 dB) and the fill latch. Master and fill
  survive score replacement. Edits are batched before audition and Play.
- Listen for `change`, `transport`, `meters`, optional `cpu` and `error`.
  Read `playing`, `positions`, `meters` and `cpu` from the player. Levels
  are in dB, loudness in LUFS and render load in percent. Use
  `resetLoudness()` to start a new measurement.
- `stop()` releases sequenced notes, leaving live keys and tails alone.
  `panic()` stops and silences everything, even while stopped. Both promote a
  waiting score without restarting playback. Call `await sloop.dispose()`
  when finished.
