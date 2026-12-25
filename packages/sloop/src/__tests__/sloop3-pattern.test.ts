import assert from "node:assert/strict";
import { test } from "node:test";
import { Score } from "../sloop3/index.ts";
import { divisions, toTicks } from "../sloop3/pattern.ts";

test("synth step writes are additive and patch each pitch independently", () => {
  const track = new Score().track(1);
  const synth = track.instrument("synth");
  const step = synth.step(2);
  assert.deepEqual(step.read(), []);
  assert.equal(step.read(3), undefined);

  step.note([8, 3], { duration: 1.37 });
  step.note(3, { velocity: 91, nudge: -0.1 });
  step.note([3, 0], { condition: "fill" });
  synth.step(0).note(127);
  assert.deepEqual(step.read(), [
    {
      kind: "note",
      ratchet: 1,
      slide: false,
      accent: false,
      midi: 0,
      velocity: 100,
      duration: 1,
      nudge: 0,
      condition: "fill",
    },
    {
      kind: "note",
      ratchet: 1,
      slide: false,
      accent: false,
      midi: 3,
      velocity: 91,
      duration: 1.37,
      nudge: -0.1,
      condition: "fill",
    },
    {
      kind: "note",
      ratchet: 1,
      slide: false,
      accent: false,
      midi: 8,
      velocity: 100,
      duration: 1.37,
      nudge: 0,
      condition: "always",
    },
  ]);
  assert.deepEqual(
    track.events.map(({ step, midi }) => [step, midi]),
    [
      [0, 127],
      [2, 0],
      [2, 3],
      [2, 8],
    ],
  );
  step.remove(3);
  step.remove(3);
  assert.deepEqual(
    step.read().map(({ midi }) => midi),
    [0, 8],
  );
  step.clear();
  assert.deepEqual(step.read(), []);
  assert.deepEqual(
    track.events.map(({ midi }) => midi),
    [127],
  );
});

test("drum steps use GM pads and detach events and nested conditions", () => {
  const track = new Score().track(8);
  const step = track.instrument("drums").step(0);
  const condition = { chance: 60 };
  step.hit([42, 36], { condition });
  condition.chance = 30;
  const expected = {
    kind: "hit",
    ratchet: 1,
    accent: false,
    midi: 42,
    velocity: 100,
    nudge: 0,
    condition: { chance: 60 },
  };
  assert.deepEqual(step.read(42), expected);
  const one = step.read(42);
  assert.ok(
    one && typeof one.condition === "object" && "chance" in one.condition,
  );
  one.condition.chance = 10;
  const all = step.read();
  assert.equal(all.shift()?.midi, 36);
  const [last] = all;
  assert.ok(
    last && typeof last.condition === "object" && "chance" in last.condition,
  );
  last.condition.chance = 20;
  last.velocity = 1;
  assert.deepEqual(step.read(42), expected);

  step.hit(42, { velocity: 72, condition: { pass: 4, of: 4 }, nudge: 47 / 96 });
  assert.deepEqual(step.read(42)?.condition, { pass: 4, of: 4 });
  step.hit(42, { condition: "notFill" });
  step.hit(42, { condition: "always" });
  assert.deepEqual(step.read(42), {
    ...expected,
    velocity: 72,
    nudge: 47 / 96,
    condition: "always",
  });
  assert.throws(() => step.hit([42, 0], { velocity: 127 }));
  assert.equal(step.read(42)?.velocity, 72);
  assert.throws(() => step.read(0));
  assert.throws(() => step.remove(0));
  assert.throws(() => Reflect.apply(step.hit, step, [42, { duration: 1 }]));
  assert.equal("note" in step, false);
});

test("invalid pitches, timing, and conditions leave a write unchanged", () => {
  const synth = new Score().track(1).instrument("synth");
  const step = synth.step(0);
  step.note(7, { duration: 1 / 96, nudge: -47 / 96 });
  const before = step.read();
  const sparse = [7];
  sparse.length = 2;
  for (const pitches of [
    [7, 7],
    [7, 128],
    [7, 4.5],
    [7, NaN],
    sparse,
    "7",
    null,
  ]) {
    assert.throws(() =>
      Reflect.apply(step.note, step, [pitches, { velocity: 1 }]),
    );
    assert.deepEqual(step.read(), before);
  }
  for (const options of [
    null,
    [],
    { velocity: undefined },
    { velocity: 0 },
    { velocity: 1.5 },
    { nudge: -0.5 },
    { nudge: Infinity },
    { duration: 1 / 97 },
    { duration: 128.01 },
    { duration: NaN },
    { unknown: true },
    { condition: null },
    { condition: "never" },
    { condition: { chance: 15 } },
    { condition: { chance: 100 } },
    { condition: { chance: 60, of: 2, pass: 1 } },
    { condition: { pass: 3, of: 2 } },
    { condition: { pass: 1, of: 1 } },
    { condition: { pass: 1, of: 5 } },
    { condition: { pass: 1 } },
    { condition: { chance: 20, extra: true } },
  ]) {
    assert.throws(() => Reflect.apply(step.note, step, [[7, 8], options]));
    assert.deepEqual(step.read(), before);
  }
  for (const index of [-1, 0.5, 128, NaN])
    assert.throws(() => synth.step(index));
  assert.throws(() => step.read(128));
  assert.throws(() => step.remove(-1));
  assert.equal("hit" in step, false);
  step.note(7, { duration: 128 });
  assert.equal(step.read(7)?.duration, 128);
});

test("hidden events count toward capacity but existing pitches remain editable", () => {
  const track = new Score().track(1);
  track.set({ length: 128 });
  const synth = track.instrument("synth");
  const hidden = synth.step(127);
  hidden.note(Array.from({ length: 127 }, (_, midi) => midi));
  track.set({ length: 1 });
  assert.equal(track.events.length, 127);
  assert.equal(hidden.read().length, 127);

  const first = synth.step(0);
  first.note(0);
  assert.throws(() => first.note([0, 1], { velocity: 80 }));
  assert.equal(first.read(0)?.velocity, 100);
  assert.equal(first.read(1), undefined);
  first.note(0, { velocity: 80 });
  assert.equal(first.read(0)?.velocity, 80);
  hidden.remove(126);
  first.note(1);
  assert.equal(track.events.length, 128);
  track.clear();
  assert.deepEqual(track.events, []);
  assert.deepEqual(hidden.read(), []);
  assert.deepEqual(first.read(), []);
});

test("every operation on a stale step rejects after instrument reassignment", () => {
  const track = new Score().track(1);
  const old = track.instrument("synth").step(0);
  old.note(36);
  const current = track.instrument("drums").step(0);
  current.hit(36);
  assert.throws(() => old.read());
  assert.throws(() => old.read(36));
  assert.throws(() => old.note(36));
  assert.throws(() => old.remove(36));
  assert.throws(() => old.clear());
  assert.equal(current.read(36)?.kind, "hit");
});

test("native divisions and symmetric timing conversion", () => {
  assert.deepEqual(divisions, [
    "1/32",
    "16T",
    "1/16",
    "8T",
    "1/8",
    "4T",
    "1/4",
    "1/2",
    "1 bar",
    "2 bars",
  ]);
  assert.ok(Object.isFrozen(divisions));
  for (const [steps, ticks] of [
    [1.5, 144],
    [0.1, 10],
    [0.5 / 96, 1],
    [1.5 / 96, 2],
    [47 / 96, 47],
    [128, 12288],
  ] as const) {
    assert.equal(toTicks(steps), ticks);
    assert.equal(toTicks(-steps), -ticks);
  }
  assert.equal(toTicks(-0.49 / 96), 0);
});
