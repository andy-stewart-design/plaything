import assert from "node:assert/strict";
import { test } from "node:test";
import {
  Score,
  engines,
  kits,
  pads,
  type Instrument,
  type Lfo,
  type NoteOptions,
  type ParameterValue,
} from "@plaything/sloop/sloop3";

const dry = { chorus: 0, delay: 0, reverb: 0 };

test("detached scores start with seven synths and a kit; any slot can play either", () => {
  const score = new Score();
  assert.deepEqual(score.get(), { bpm: 90, swing: 0 });
  assert.equal("play" in score, false);
  for (const index of [0, 1.5, 9, NaN]) assert.throws(() => score.track(index));
  for (let i = 1; i <= 8; i++) {
    const track = score.track(i);
    assert.equal(track, score.track(i));
    assert.deepEqual(track.events, []);
    assert.deepEqual(track.sendOverrides, {});
    assert.deepEqual(track.get(), {
      length: 16,
      division: "1/16",
      swing: 0,
      level: 89,
      pan: 0,
      mute: false,
      sends: dry,
    });
    const instrument = track.instrument();
    if (instrument.kind === "synth") {
      assert.ok(i < 8);
      assert.equal(instrument.engineName, "ANALOG");
      assert.equal(instrument.presetName, "INIT");
      assert.equal("noteOn" in instrument, false);
    } else {
      assert.equal(i, 8);
      assert.equal(instrument.kitName, "808");
      assert.equal("hit" in instrument, false);
    }
    track
      .instrument("drums")
      .step(0)
      .hit(pads[i - 1]![0]);
  }
  for (let i = 1; i <= 8; i++) {
    const track = score.track(i);
    assert.equal(track.instrument().kind, "drums");
    assert.equal(track.events.length, 1);
    track.instrument("synth");
    assert.deepEqual(track.events, []);
  }
  assert.equal(score.track(8).instrument().kind, "synth");
});

test("score and track settings merge partial writes, detach reads and validate the entire edit", () => {
  const score = new Score();
  score.set({ bpm: 112 });
  assert.equal(score.get("bpm"), 112);
  score.set("bpm", 40);
  for (const bpm of [39, 241, NaN, 80.1])
    assert.throws(() => score.set({ bpm }));
  assert.throws(() =>
    Reflect.apply(score.set, score, [{ bpm: 90, master: 1 }]),
  );
  assert.equal(score.get("bpm"), 40);

  const track = score.track(3);
  const sends = { chorus: 15, delay: 30 };
  track.set({
    sends,
    length: 7,
    division: "4T",
    level: 84,
    mute: true,
    pan: -60,
  });
  sends.delay = 0;
  track.set("sends", { chorus: 21 });
  track.set("level", 85);
  track.get().sends.chorus = 0;
  track.get("sends").delay = 0;
  const overrides = track.sendOverrides;
  assert.deepEqual(overrides, { chorus: 21, delay: 30 });
  overrides.chorus = 0;
  const before = track.get();
  assert.deepEqual(before, {
    length: 7,
    division: "4T",
    swing: 0,
    level: 85,
    mute: true,
    pan: -60,
    sends: { chorus: 21, delay: 30, reverb: 0 },
  });
  for (const edit of [
    { length: 0 },
    { length: 129 },
    { level: 128 },
    { pan: 64 },
    { pan: -65 },
    { mute: 0 },
    { division: "3/4" },
    { swing: 101 },
    { sends: { chorus: null, delay: 128 } },
    { sends: { delay: -1 } },
    { sends: { delay: 1.5 } },
    { sends: { delay: NaN } },
    { sends: { delay: "50" } },
    { sends: { delay: undefined } },
    { sends: { reverb: 10, unknown: 0 } },
    { sends: 0 },
    { level: undefined },
  ]) {
    assert.throws(() =>
      Reflect.apply(track.set, track, [{ level: 10, ...edit }]),
    );
    assert.deepEqual(track.get(), before);
    assert.deepEqual(track.sendOverrides, { chorus: 21, delay: 30 });
  }
  assert.throws(() => Reflect.apply(track.get, track, ["bpm"]));
  assert.throws(() => Reflect.apply(track.instrument, track, ["kit"]));
});

test("requesting the same kind preserves edits; changing kind invalidates even old same-kind handles", () => {
  const score = new Score();
  const track = score.track(1);
  const synth = track.instrument("synth");
  synth.engine("jacquard", "Vowel Pad");
  synth.set("cutoff", 80);
  const oldStep = synth.step(127);
  oldStep.note(67);
  track.set({
    length: 4,
    division: "1/8",
    sends: { delay: 70 },
    pan: 17,
    level: 99,
    mute: true,
  });
  const before = track.get();
  assert.equal(track.instrument("synth"), synth);
  assert.equal(track.instrument(), synth);
  assert.equal(synth.get("cutoff"), 80);
  assert.deepEqual(track.get(), before);
  assert.equal(track.events.length, 1);

  const drums = track.instrument("drums");
  assert.deepEqual(track.get(), { ...before, sends: { ...dry, delay: 70 } });
  assert.deepEqual(track.events, []);
  drums.step(0).hit(42);
  drums.kit("909");
  assert.equal(track.events.length, 1);
  assert.equal(track.instrument("drums"), drums);
  assert.throws(() => drums.kit("unknown"));
  assert.equal(drums.kitName, "909");
  assert.deepEqual(track.get("sends"), { ...dry, delay: 70 });
  assert.throws(() => synth.get(), /reassigned/);
  assert.throws(() => synth.parameters, /reassigned/);
  const replacement = track.instrument("synth");
  assert.notEqual(replacement, synth);
  assert.throws(() => drums.kit("808"), /reassigned/);
  assert.throws(() => oldStep.note(66), /reassigned/);
  assert.throws(() => synth.engine("digital"), /reassigned/);
  assert.throws(() => synth.set("cutoff", 20), /reassigned/);
  assert.equal(replacement.presetName, "INIT");
  assert.deepEqual(track.sendOverrides, { delay: 70 });
  assert.deepEqual(track.get("sends"), { ...dry, delay: 70 });
  assert.deepEqual(track.events, []);
});

test("explicit sound loads restore parameters without clearing send overrides or events", () => {
  const track = new Score().track(3);
  const synth = track.instrument("synth");
  synth.step(0).note(60);
  track.set({ length: 8, level: 100, sends: { reverb: 80, delay: 40 } });
  synth.engine("jacquard", "Vowel Pad");
  assert.deepEqual(track.get("sends"), { ...dry, delay: 40, reverb: 80 });
  const factory = synth.get("scan");
  assert.equal(typeof factory, "object");
  synth.set("scan", 40);
  track.set("sends", { chorus: 0 }); // Equal to the current default.
  assert.throws(() => synth.engine("digital", "Vowel Pad"));
  assert.equal(synth.engineName, "JACQUARD");
  assert.equal(synth.get("scan"), 40);
  assert.equal(track.get("sends").delay, 40);
  synth.preset("vowel pad");
  assert.deepEqual(synth.get("scan"), factory);
  assert.deepEqual(track.get("sends"), { ...dry, delay: 40, reverb: 80 });
  synth.engine("analog", "Reese");
  assert.deepEqual(track.sendOverrides, { chorus: 0, delay: 40, reverb: 80 });
  assert.deepEqual(track.get("sends"), { ...dry, delay: 40, reverb: 80 });
  track.set({ sends: { chorus: null, reverb: null } });
  assert.deepEqual(track.sendOverrides, { delay: 40 });
  assert.deepEqual(track.get().sends, { chorus: 22, delay: 40, reverb: 6 });
  track.set("sends", null);
  assert.deepEqual(track.sendOverrides, {});
  assert.deepEqual(track.get("sends"), { chorus: 22, delay: 0, reverb: 6 });
  assert.equal(track.get("length"), 8);
  assert.equal(track.get("level"), 100);
  assert.equal(synth.step(0).read(60)?.midi, 60);
});

test("grouped parameter writes and readback preserve complete independent signals", () => {
  const score = new Score();
  const synth = score.track(1).instrument("synth");
  synth.engine("jacquard");
  const range: [number, number] = [100, 20];
  const sweep: Lfo = {
    type: "lfo",
    wave: "saw",
    range,
    bars: 2,
    mode: "note",
    phase: 0.25,
  };
  synth.set({
    cutoff: sweep,
    filter: 2,
    trim: -12,
    bend: {
      type: "envelope",
      range: [0, 55],
      attack: 0.2,
      decay: 1,
      sustain: 0.4,
      release: 0.5,
      loop: true,
    },
  });
  const before = synth.get();
  range[0] = 40;
  sweep.phase = 0;
  const assigned = synth.get("cutoff");
  assert.ok(typeof assigned === "object" && assigned.type === "lfo");
  assert.deepEqual(assigned.range, [100, 20]);
  assert.equal(assigned.phase, 0.25);
  assigned.phase = 1;
  assert.deepEqual(synth.get(), before);
  const other = score.track(2).instrument("synth");
  other.engine("jacquard");
  other.set(synth.get());
  assert.deepEqual(other.get(), before);
  other.set("CUTOFF", 64);
  assert.equal(other.get("cutoff"), 64);
  assert.deepEqual(synth.get(), before);
  assert.throws(() => synth.set({ cutoff: 12, filter: 4 }));
  assert.throws(() => synth.set({ cutoff: 12, trim: -65 }));
  assert.throws(() => synth.set({ cutoff: 12, drive: sweep }));
  assert.throws(() => synth.set({ cutoff: 12, unknown: 1 }));
  assert.throws(() => synth.set({ cutoff: 12, Cutoff: 42 }));
  assert.throws(() => synth.get("unknown"));
  assert.deepEqual(synth.get(), before);
});

test("replace copies every slot without live references, retaining compatible handles", () => {
  const target = new Score();
  const track = target.track(1);
  const synth = track.instrument("synth");
  const step = synth.step(127);
  track.set("sends", { chorus: 0, reverb: 10 });
  const stale = target.track(8).instrument("drums");
  stale.step(1).hit(36);
  const source = new Score();
  source.set("bpm", 127);
  const original = source.track(1);
  const keys = original.instrument("synth");
  keys.engine("jacquard", "Vowel Pad");
  keys.set("scan", 40);
  original.set({ sends: { delay: 50 }, length: 2 });
  keys.step(127).note(60, { nudge: -0.1, condition: { pass: 1, of: 4 } });
  source.track(8).instrument("synth").engine("digital");
  source.track(5).instrument("drums").kit("909");

  target.replace(source);
  target.replace(target);
  assert.equal(target.track(1), track);
  assert.equal(track.instrument(), synth);
  assert.equal(synth.presetName, "VOWEL PAD");
  assert.equal(synth.get("scan"), 40);
  assert.deepEqual(track.get("sends"), { ...dry, delay: 50, reverb: 40 });
  assert.deepEqual(track.sendOverrides, { delay: 50 });
  assert.equal(target.get("bpm"), 127);
  assert.equal(target.track(8).instrument().kind, "synth");
  assert.deepEqual(target.track(8).events, []);
  assert.throws(() => stale.step(1), /reassigned/);
  assert.equal(target.track(5).instrument("drums").kitName, "909");

  track.set("sends", { delay: 0 });
  assert.equal(original.get("sends").delay, 50);
  keys.preset("Growl");
  original.clear();
  const event = track.events[0]!;
  assert.ok(typeof event.condition === "object");
  event.condition.pass = 2;
  assert.deepEqual(step.read(60)?.condition, { pass: 1, of: 4 });
  assert.equal(step.read(60)?.nudge, -0.1);
  assert.equal(synth.get("scan"), 40);
  assert.equal(track.get("sends").delay, 0);
});

test("all catalog entries round trip through typed handles", () => {
  const track = new Score().track(1);
  const synth = track.instrument("synth");
  for (const { name, presets } of engines) {
    for (const preset of presets) {
      synth.engine(name, preset);
      const values = synth.get();
      synth.set(values);
      assert.deepEqual(synth.get(), values);
    }
  }
  const drums = track.instrument("drums");
  track.set("sends", { reverb: 60 });
  for (const kit of kits) {
    drums.kit(kit);
    assert.equal(drums.kitName, kit);
    assert.deepEqual(track.get("sends"), { ...dry, reverb: 60 });
  }
});

// This function is type-checked, not executed. Mixing instrument kinds and
// assigning live state to a score should fail before reaching the worklet.
function typeContract(
  score: Score,
  instrument: Instrument,
  key: "level" | "mute",
) {
  const track = score.track(1);
  const synth = track.instrument("synth");
  const drums = track.instrument("drums");
  if (instrument.kind === "synth") {
    const value: ParameterValue = instrument.get("cutoff");
    instrument.set("scan", value);
  } else {
    instrument.step(2).hit(42);
  }
  // @ts-expect-error The override map cannot be assigned to the track
  track.sendOverrides = {};
  // @ts-expect-error No live keyboard on a score
  synth.noteOn(60);
  // @ts-expect-error Different operations for notes and pads
  synth.step(0).hit(36);
  // @ts-expect-error No synth controls on a kit
  drums.set("cutoff", 80);
  const note: NoteOptions = { duration: 1 };
  // @ts-expect-error No note duration for percussion
  drums.step(0).hit(36, note);
  const conflicting = {
    type: "lfo",
    wave: "sine",
    bars: 1,
    hz: 2,
    range: [0, 100],
  } as const;
  // @ts-expect-error Choose a single time unit
  synth.set("scan", conflicting);
  // @ts-expect-error Conditions are mutually exclusive
  synth.step(0).note(48, { condition: { chance: 50, pass: 1, of: 2 } });
  // @ts-expect-error Only a live instrument has master gain
  score.set("master", 1);
  // @ts-expect-error Narrow the key before supplying the value
  track.set(key, 90);
}
void typeContract;
