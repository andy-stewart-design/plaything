# @plaything/instrument

Plaything's browser instrument runs on SLOOP 3 firmware. The package exports
`Plaything`, `Score`, the `engines`, `kits`, `pads` and `divisions` catalogs,
and their TypeScript types.

## Detached scores

Creating a `Score` doesn't fetch WASM or start audio.

```ts
import { Score } from "@plaything/instrument";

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

## Live playback

Create the live instrument from a user gesture on HTTPS or localhost. Each
instance owns one AudioContext and one firmware sequencer. The firmware
keeps time without a JavaScript timer.

```ts
import { Plaything } from "@plaything/instrument";

// From a user gesture, on HTTPS or localhost:
const thing = await Plaything.create({ monitorCpu: true });
thing.apply(score);
thing.play();
```

- `apply(score)` copies all eight tracks, tempo and global swing immediately and cancels any
  waiting replacement. Like `score.replace(other)`, it copies incoming send overrides
  wholesale: absent overrides use the incoming sound’s defaults. `apply(score, { quantize: "bar" })` is also immediate
  while stopped. Neither starts or restarts transport.
- While playing, `{ quantize: "bar" }` queues one copied snapshot for the next
  global 4/4 downbeat. The latest accepted request wins; later edits to the
  source score don't change the snapshot. Listen for `change` and read the
  boolean `thing.queued` to observe the queue. The live score reflects the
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
- `thing.set({ bpm: 110, master: 1, fill: false })` adjusts tempo, linear
  master gain (0–2, default +2 dB) and the fill latch. Master and fill
  survive score replacement. Edits are batched before audition and Play.
- Listen for `change`, `transport`, `meters`, optional `cpu` and `error`.
  Read `playing`, `positions`, `meters` and `cpu` from the player. Levels
  are in dB, loudness in LUFS and render load in percent. Use
  `resetLoudness()` to start a new measurement.
- `stop()` releases sequenced notes, leaving live keys and tails alone.
  `panic()` stops and silences everything, even while stopped. Both promote a
  waiting score without restarting playback. Call `await thing.dispose()`
  when finished.

See the [TypeScript reference](../../docs/typescript-api.md) for the full API,
the [sound check](../../apps/sound-check/README.md) for live audition, and the
[sequencer](../../apps/sequencer/README.md) for score editing. The root
[firmware instructions](../../README.md#firmware) cover building and syncing
the packaged assets.

Run `pnpm --filter @plaything/instrument test` to test the API and render
with the packaged worklet and WASM.
