import assert from "node:assert/strict";
import { test } from "node:test";
import { demoCode, evaluate, storageKey } from "../src/demo.ts";

test("the migrated demo retains its four populated slots and extends the tied notes", () => {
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
    'sloop.set("bpm", 120); console.log(sloop.get("bpm"));',
    (...args) => logs.push(args),
  );
  assert.deepEqual(logs, [[120]]);
  assert.equal(first.get("bpm"), 120);
  assert.equal(evaluate("").get("bpm"), 90);
  assert.equal(storageKey, "plaything.scratchpad");
});

test("send edits work in either order and removing one restores the preset on Run", () => {
  const reverb = "sloop.track(1).set({ sends: { reverb: 50 } });";
  const delay = "sloop.track(1).set({ sends: { delay: 20 } });";
  const sound =
    'sloop.track(1).instrument("synth").engine("jacquard", "Vowel Pad");';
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

test("legacy calls fail with migration guidance, without changing an earlier result", () => {
  const previous = evaluate('sloop.set("bpm", 120)');
  assert.throws(
    () =>
      evaluate(
        'sloop.set("bpm", 140); sloop.track(1).instrument().step(0).tie()',
      ),
    /Replace tie\(\) with note duration/,
  );
  assert.throws(() => evaluate("sloop.bpm(130)"), /sloop\.set\("bpm", value\)/);
  assert.throws(
    () => evaluate('sloop.drums.kit("909")'),
    /track\.instrument\("drums"\)/,
  );
  assert.equal(previous.get("bpm"), 120);
});
