import assert from "node:assert/strict";
import { test } from "node:test";
import { Score } from "../sloop3/index.ts";
import { scoreCommands, slotCommands } from "../sloop3/commands.ts";
import { snapshot } from "../sloop3/score.ts";
import { createSlot } from "../sloop3/track.ts";
import { open } from "./support/player.ts";

test("articulation patches events by pitch and validates grouped writes atomically", () => {
  const score = new Score();
  const step = score.track(1).instrument("synth").step(0);
  const drums = score.track(8).instrument("drums").step(0);
  step.note([60, 64], { ratchet: 4, accent: true, slide: true });
  step.note(60, { accent: false, velocity: 20 });
  assert.deepEqual(
    step.read().map(({ ratchet, accent, slide }) => [ratchet, accent, slide]),
    [
      [4, false, true],
      [4, true, true],
    ],
  );
  const before = step.read();
  for (const options of [
    { ratchet: 0 },
    { ratchet: 5 },
    { ratchet: 1.5 },
    { accent: 1 },
    { slide: null },
  ]) {
    assert.throws(() => Reflect.apply(step.note, step, [[60, 70], options]));
  }
  assert.deepEqual(step.read(), before);
  drums.hit(36, { ratchet: 3, accent: true });
  assert.throws(() => Reflect.apply(drums.hit, drums, [36, { slide: false }]));
  assert.equal(drums.read(36)?.accent, true);
  const wire = scoreCommands(score[snapshot]());
  const synth = wire.tracks[0]!.edits.at(-1);
  const kit = wire.tracks[7]!.edits.at(-1);
  assert.ok(synth?.[0] === "pattern" && kit?.[0] === "pattern");
  assert.equal(synth[2].bytes[7], 4 | 16);
  assert.equal(synth[2].bytes[15], 4 | 16 | 32);
  assert.equal(kit[2].bytes[7], 3 | 32);
});

test("nominal step locks use stable target order and raw ranges, even on rests", () => {
  const slot = createSlot(1);
  const { track } = slot;
  const synth = track.instrument("synth");
  synth.engine("jacquard");
  const before = slot.snapshot();
  const step = synth.step(0);
  step.lock({ reverb: 10, "synth.filter": 3, filter: 63, pan: -64, trim: -1 });
  synth.step(15).lock("cutoff", 127);
  synth.step(16).lock("level", 25);
  const edits = slotCommands(0, slot.snapshot(), before);
  assert.deepEqual(edits, [
    [
      "pattern",
      0,
      {
        length: 16,
        division: 2,
        swing: 0,
        bytes: new Uint8Array(),
        locks: Uint8Array.of(
          0,
          6,
          3,
          0,
          15,
          63,
          0,
          49,
          0,
          0,
          52,
          10,
          0,
          53,
          127,
          15,
          4,
          127,
        ),
      },
    ],
  ]);
  const same = slot.snapshot();
  step.lock(" FILTER ", 63);
  assert.deepEqual(slotCommands(0, slot.snapshot(), same), []);
  const detached = step.locks;
  detached.pan = 10;
  assert.equal(step.locks.pan, -64);
  assert.throws(() => step.lock({ pan: 63, "synth.filter": 4 }));
  assert.throws(() => step.lock({ pan: 63, PAN: 0 }));
  assert.throws(() =>
    Reflect.apply(step.lock, step, [{ pan: 63, filter: { type: "lfo" } }]),
  );
  assert.equal(step.locks.pan, -64);
  step.note(60);
  step.remove(60);
  assert.deepEqual(step.read(), []);
  assert.equal(step.locks.reverb, 10);
  step.unlock("PAN");
  assert.equal(step.locks.pan, undefined);
  step.clear();
  assert.deepEqual(step.locks, {});
  track.clear();
  assert.deepEqual(synth.step(16).locks, {});
});

test("hidden locks count toward capacity; compatible locks survive synth loads only", () => {
  const slot = createSlot(1);
  const synth = slot.track.instrument("synth");
  const first = synth.step(0);
  first.lock({ wave: 4, cutoff: 70, level: 0 });
  for (let i = 99; i < 128; i++) synth.step(i).lock("pan", 0);
  assert.throws(() => first.lock({ level: 17, delay: 10 }), /32 locks/);
  assert.equal(first.locks.level, 0);
  first.lock("level", 17);
  const before = slot.snapshot();
  synth.preset("Reese");
  assert.deepEqual(first.locks, { wave: 4, cutoff: 70, level: 17 });
  assert.deepEqual(
    slotCommands(0, slot.snapshot(), before).map(([name]) => name),
    ["preset", "pattern"],
  );
  synth.engine("trio"); // Cutoff survives but moves from ID 4 to ID 5.
  const pattern = slotCommands(0, slot.snapshot(), before).at(-1);
  assert.ok(pattern?.[0] === "pattern");
  assert.deepEqual(
    pattern[2].locks,
    Uint8Array.of(0, 0, 4, 0, 5, 70, 0, 48, 17),
  );
  synth.engine("digital");
  assert.deepEqual(first.locks, { level: 17 });
  const drums = slot.track.instrument("drums");
  assert.throws(() => first.locks, /reassigned/);
  assert.throws(() => first.lock("level", 33), /reassigned/);
  assert.throws(() => first.unlock(), /reassigned/);
  assert.deepEqual(drums.step(0).locks, {});
  assert.deepEqual(drums.step(127).locks, {});
  drums.step(0).lock({ level: 50, filter: -64 });
  drums.step(0).unlock();
  assert.deepEqual(drums.step(0).locks, {});
});

test("global and track swing validate atomically and follow copied, acknowledged scores", async (t) => {
  const { player, node, take, messages } = await open(t);
  const score = new Score();
  score.set({ bpm: 110, swing: 75 });
  assert.throws(() => score.set({ bpm: 123, swing: 101 }));
  assert.deepEqual(score.get(), { bpm: 110, swing: 75 });
  const track = score.track(1);
  track.set("swing", 40);
  assert.throws(() => track.set({ length: 4, swing: 2.5 }));
  assert.equal(track.get("length"), 16);
  const source = track.instrument("synth").step(0);
  source.lock("level", 25);
  source.note(60, { ratchet: 3 });
  const clone = new Score();
  clone.replace(score);
  assert.equal(clone.get("swing"), 75);
  clone.track(1).instrument("synth").step(0).unlock();
  assert.equal(source.locks.level, 25);

  assert.throws(() => player.set({ bpm: 120, swing: -1 }));
  assert.equal(player.get("bpm"), 90);
  player.set("swing", 25);
  player.play();
  assert.deepEqual(take(), [
    ["swing", 25],
    ["transport", true, 1],
  ]);
  player.apply(score, { quantize: "bar" });
  assert.deepEqual(messages(), [
    ["queue", 1, scoreCommands(score[snapshot]())],
  ]);
  score.set("swing", 100);
  track.set("swing", 0);
  source.clear();
  assert.equal(player.get("swing"), 25);
  node.emit({ applied: 1 });
  assert.equal(player.get("swing"), 75);
  assert.equal(player.track(1).get("swing"), 40);
  const active = player.track(1).instrument("synth").step(0);
  assert.equal(active.locks.level, 25);
  assert.equal(active.read(60)?.ratchet, 3);
  assert.deepEqual(take(), []);
  active.unlock();
  await Promise.resolve();
  assert.deepEqual(take(), [
    [
      "pattern",
      0,
      {
        length: 16,
        division: 2,
        swing: 40,
        bytes: Uint8Array.of(0, 0, 96, 0, 60, 100, 0, 3),
        locks: new Uint8Array(),
      },
    ],
  ]);
});
