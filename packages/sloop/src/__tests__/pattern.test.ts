import assert from "node:assert/strict";
import test from "node:test";
import { drumPattern, synthPattern } from "../pattern.ts";
import { previewState, previewSynth } from "../preview.ts";
import { sound, trackSound } from "../sounds.ts";

test("synth steps own their data and reject invalid edits before publishing", () => {
  let changes = 0;
  const track = synthPattern(() => changes++).controls;
  const step = track.step(63);
  const notes = [0, 64, 67, 127];
  step.note(notes);
  notes.pop();
  const snapshot = step.read();
  assert(snapshot.type === "note");
  assert.equal(snapshot.notes.length, 4);
  snapshot.notes.pop();
  assert.throws(() => track.step(-1), RangeError);
  assert.throws(() => track.step(64), RangeError);
  assert.throws(() => step.note([]), RangeError);
  assert.throws(() => step.note([1, 2, 3, 4, 5]), RangeError);
  assert.throws(() => step.note(128), RangeError);
  assert.throws(() => step.note(60, { velocity: 0 }), RangeError);
  assert.throws(() => step.note(60, { ratchet: 1.5 }), RangeError);
  assert.throws(() => track.configure({ length: 65, level: 0 }), RangeError);
  assert.throws(() => track.configure({ pan: 64 }), RangeError);
  for (const strum of [-61, 61, 1.5])
    assert.throws(() => track.configure({ strum, level: 0 }), /Strum/);
  assert.equal(track.settings().strum, 0);
  assert.equal(track.settings().level, 104);
  assert.equal(changes, 1);
  assert.deepEqual(step.read(), {
    type: "note",
    notes: [0, 64, 67, 127],
    velocity: 100,
    ratchet: 1,
    accent: false,
    slide: false,
  });
});

test("a sound change preserves the mixer, pattern, and locks including steps outside the loop", () => {
  const pattern = synthPattern(() => {});
  const track = pattern.controls;
  const patch = sound("analog");
  const synth = trackSound(patch, () => {});
  track.configure({
    length: 4,
    division: "8T",
    level: 71,
    pan: -42,
    swing: 34,
    strum: -24,
  });
  track
    .step(0)
    .note([45, 52, 55, 60], { slide: true, accent: true, velocity: 88 });
  track.step(1).tie();
  track.step(5).note([45, 52, 55, 60], { ratchet: 3 });
  track.step(5).lock("pan", -64);
  synth.engine("digital");
  synth.preset("Wurli");
  const { step, p, locks } = previewSynth(patch, pattern);
  assert.equal(p[0], 71);
  assert.deepEqual(p.slice(29, 32), [4, 4, 34]);
  assert.equal(p[39], -42);
  assert.equal(p[51], -24);
  assert.deepEqual(step[0], {
    notes: [45, 52, 55, 60],
    n: 4,
    vel: 88,
    flags: 3,
    time: 0,
    rat: 0,
  });
  assert.equal(step[1]?.time, 1);
  assert.equal(step[2]?.time, 2);
  assert.equal(step[5]?.rat, 0b10101010);
  assert.deepEqual(locks, [{ step: 5, param: 39, value: -64 }]);
});

test("the lock budget counts distinct step/parameter pairs and can be reclaimed", () => {
  const track = synthPattern(() => {}).controls;
  for (let i = 0; i < 24; i++) track.step(i).lock("attack", 5);
  const step = track.step(0);
  step.lock("attack", 42);
  assert.equal(step.getLock("attack"), 42);
  assert.throws(() => step.lock("pan", 0), RangeError);
  step.lock("attack", null);
  step.lock("pan", -64);
  step.clear();
  assert.equal(step.getLock("pan"), undefined);
  track.step(24).lock("pan", 63);
  track.clear();
  assert.equal(track.step(24).getLock("pan"), undefined);
});

test("drum hits replace one lane at a time and encode both ends of the lane mask", () => {
  const pattern = drumPattern(() => {});
  const synthSettings = { length: 4, strum: 10 };
  assert.throws(
    () => pattern.controls.configure(synthSettings),
    /Unknown track setting: strum/,
  );
  const step = pattern.controls.step(3);
  step.hit(36);
  step.hit(56);
  step.hit(56, { velocity: 72, ratchet: 4 });
  assert.throws(() => step.hit(0), RangeError);
  assert.throws(() => step.hit(36, { ratchet: 5 }), RangeError);
  assert.equal(step.read().length, 2);
  const state = previewState(120, [], pattern, "909");
  const drum = state.tracks[0]!;
  assert("dstep" in drum);
  const encoded = drum.dstep[3]!;
  assert.equal(encoded.on, 0x8001);
  assert.equal(encoded.lvl[15], 2);
  assert.equal(encoded.rat[15], 3);
  step.remove(56);
  assert.deepEqual(step.read(), [{ note: 36, velocity: 100, ratchet: 1 }]);
});
