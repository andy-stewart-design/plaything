import assert from "node:assert/strict";
import { test } from "node:test";
import { demoCode, evaluate, storageKey } from "../src/demo.ts";

test("the demo populates four slots and sets note durations", () => {
  const score = evaluate(demoCode);
  assert.equal(score.get("bpm"), 116);
  assert.deepEqual(
    Array.from({ length: 8 }, (_, i) => score.track(i + 1).events.length),
    [7, 12, 6, 20, 0, 0, 0, 0],
  );
  const bass = score.track(1).instrument();
  const keys = score.track(2).instrument();
  const drums = score.track(4).instrument();
  assert.equal(bass.kind, "synth");
  assert.equal(keys.kind, "synth");
  assert.equal(drums.kind, "drums");
  assert.equal(drums.kitName, "909");
  assert.equal(bass.step(8).read(41)?.duration, 2);
  assert.deepEqual(
    keys
      .step(1)
      .read()
      .map((note) => note.duration),
    [2, 2, 2],
  );
  assert.deepEqual(
    keys
      .step(9)
      .read()
      .map((note) => note.duration),
    [2, 2, 2],
  );
  for (const step of [2, 10]) assert.deepEqual(keys.step(step).read(), []);
  assert.deepEqual(bass.step(9).read(), []);
});

test("explicit evaluation logs and always gets a fresh detached score", () => {
  const logs: unknown[][] = [];
  const first = evaluate(
    'thing.set("bpm", 120); console.log(thing.get("bpm"));',
    (...args) => logs.push(args),
  );
  assert.deepEqual(logs, [[120]]);
  assert.equal(first.get("bpm"), 120);
  assert.equal(evaluate("").get("bpm"), 90);
  assert.equal(storageKey, "plaything.scratchpad");
});

test("send edits work in either order and removing one restores the preset on Run", () => {
  const reverb = "thing.track(1).set({ sends: { reverb: 50 } });";
  const delay = "thing.track(1).set({ sends: { delay: 20 } });";
  const sound =
    'thing.track(1).instrument("synth").engine("jacquard", "Vowel Pad");';
  for (const code of [reverb + delay + sound, sound + reverb + delay]) {
    assert.deepEqual(evaluate(code).track(1).get("sends"), {
      chorus: 0,
      delay: 20,
      reverb: 50,
    });
  }
  const track = evaluate(delay + sound).track(1);
  assert.deepEqual(track.sendOverrides, { delay: 20 });
  assert.equal(track.get("sends").reverb, 40);
});

test("evaluation errors propagate without changing an earlier score", () => {
  const previous = evaluate('thing.set("bpm", 120)');
  assert.throws(
    () =>
      evaluate('thing.set("bpm", 140); throw new TypeError("example error");'),
    { name: "TypeError", message: "example error" },
  );
  assert.equal(previous.get("bpm"), 120);
});
