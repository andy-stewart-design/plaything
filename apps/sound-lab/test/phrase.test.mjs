import { test } from "node:test";
import assert from "node:assert/strict";
import { offline } from "../scripts/offline.mjs";
import {
  compilePhrase,
  phrases,
  readPhrases,
  savePhrase,
  deletePhrase,
} from "../src/phrase.ts";

const compile = (score, settings = {}) =>
  compilePhrase({ ...phrases[0], score, ...settings });

test("the common passes preserve registers, chord timing and velocity on one native grid", () => {
  const [held, chord, staggered, velocity, bass] = phrases.map(compilePhrase);
  assert.deepEqual(held.notes, [
    { start: 0, end: 345 * 256, pitch: 60, velocity: 100 },
  ]);
  assert.deepEqual(
    chord.notes.map((n) => [n.pitch, n.start]),
    [
      [60, 0],
      [64, 0],
      [67, 0],
    ],
  );
  assert.deepEqual(
    staggered.notes.map((n) => n.start),
    [0, 43 * 256, 86 * 256],
  );
  assert.ok(staggered.notes.every((n) => n.end === held.notes[0].end));
  assert.deepEqual(
    velocity.notes.map((n) => n.velocity),
    [40, 80, 120],
  );
  assert.equal(bass.notes[0].pitch, 36);
  for (const p of [held, chord, staggered, velocity, bass]) {
    assert.equal(p.frames % 256, 0);
    assert.ok(Math.abs(p.frames - p.events.at(-1).frame - 44100 * 4) <= 256);
    assert.ok(p.events.every((e) => e.frame % 256 === 0));
  }
});

test("program validation rejects ambiguous gates and invalid timing or note data", () => {
  for (const score of [
    "",
    "0 1 100",
    "0 0 100 60",
    "0 .001 80 60",
    "-1 1 1 1",
    "0 1 100 60 60",
    "0 2 100 60\n1 2 100 60",
    "0 1 100 128",
    "0 1 0 60",
    "0 1 128 60",
    "0 1 50 60.5",
    "255 2 50 60",
    "0 1 100 60 61 62 63 64 65 66 67 68",
    "0 1 100 foo",
  ]) {
    assert.throws(() => compile(score), Error, score);
  }
  for (const setting of [
    { bpm: 0 },
    { bpm: NaN },
    { bpm: 301 },
    { tail: -1 },
    { tail: 60 },
  ])
    assert.throws(() => compile("0 1 80 60", setting));
  const plan = compile(".5 1 110 60\n0 .5 50 60", { bpm: 95, tail: 0 });
  assert.deepEqual(
    plan.events.map((e) => e.velocity),
    [50, 0, 110, 0],
  );
  assert.equal(plan.events[1].frame, plan.events[2].frame);
  assert.equal(plan.frames, plan.events.at(-1).frame);
});

test("saved programs round trip independently and incompatible entries survive", () => {
  const data = new Map([
    ["sound-lab:library:v1", "notes"],
    ["sound-lab:phrase:v1:bad", "{"],
    ["sound-lab:phrase:v1:old", "{}"],
  ]);
  const store = {
    get length() {
      return data.size;
    },
    key: (i) => [...data.keys()][i],
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
    removeItem: (k) => data.delete(k),
  };
  const item = { ...phrases[2], name: "Saved", bpm: 88, tail: 7 };
  savePhrase(store, item);
  assert.throws(() => savePhrase(store, item));
  assert.throws(() => savePhrase(store, { ...item, name: "bad" }));
  assert.deepEqual(readPhrases(store), { items: [item], skipped: 2 });
  deletePhrase(store, item.name);
  assert.equal(data.size, 3);
  assert.equal(data.get("sound-lab:library:v1"), "notes");
  assert.equal(data.get("sound-lab:phrase:v1:bad"), "{");
});

function send(node, data) {
  node.port.onmessage({ data: structuredClone(data) });
}
function block(node, frame) {
  globalThis.currentFrame = frame;
  const out = new Float32Array(256);
  assert.ok(node.process([], [[out.subarray(0, 128), out.subarray(128)]]));
  return out;
}
const start = 1024;
function play(node, preset, plan, options = {}) {
  send(node, {
    type: "phrase",
    id: 1,
    report: true,
    start,
    plan,
    preset,
    ...options,
  });
}

for (const [source, preset, changes] of [
  ["loom", 10, [[384, 0]]],
  ["peak", 70, [[22, 90]]],
  ["sloop", 6, [[4, 90]]],
]) {
  test(`${source}: fresh replay matches direct scheduled gates and tails after different prior playback`, () => {
    const node = offline(source, preset);
    const plan = compile("0 .5 100 60 67\n.25 .5 80 64", { tail: 0.2 });
    const reference = offline(source, preset);
    send(reference, { type: "edit", changes });
    const expected = [];
    for (let frame = 0; frame <= plan.frames; frame += 128) {
      for (const e of plan.events)
        if (e.frame === frame) reference.note(e.pitch, e.velocity);
      expected.push(block(reference, frame));
    }
    assert.ok(expected.some((b) => b.some((v) => Math.abs(v) > 0.001)));
    for (const id of [1, 2]) {
      node.note(40, 110);
      const origin = id * 65536;
      for (let i = 0; i < id; i++) block(node, origin + i * 128);
      play(node, preset, plan, { changes, start: origin + start, id });
      for (let frame = id * 128; frame < start; frame += 128)
        assert.ok(block(node, origin + frame).every((v) => v === 0));
      for (const [i, output] of expected.entries())
        assert.deepEqual(
          block(node, origin + start + i * 128),
          output,
          `block ${i}`,
        );
      assert.deepEqual(node.messages.at(-1), { id, done: true });
    }
  });
}

test("zero-tail loops release before retrigger; replacement rejoins held gates on the grid and panic cancels", () => {
  const node = offline("peak", 70);
  const plan = compile("0 .25 90 60 64\n.25 .25 100 60", { tail: 0 });
  const events = [];
  const note = node.note.bind(node);
  node.note = (pitch, v) => {
    events.push([globalThis.currentFrame - start, pitch, v]);
    note(pitch, v);
  };
  play(node, 70, plan, { loop: true });
  for (let frame = 0; frame <= plan.frames; frame += 128) {
    if (frame === 128)
      send(node, {
        type: "reset",
        source: "loom",
        preset: 10,
        keepPhrase: true,
      });
    block(node, start + frame);
  }
  const mid = plan.notes[0].end;
  assert.deepEqual(events, [
    [0, 60, 90],
    [0, 64, 90],
    [256, 60, 90],
    [256, 64, 90],
    [mid, 60, 0],
    [mid, 64, 0],
    [mid, 60, 100],
    [plan.frames, 60, 0],
    [plan.frames, 60, 90],
    [plan.frames, 64, 90],
  ]);
  send(node, { type: "reset", preset: 10 });
  for (let frame = 128; frame <= plan.frames; frame += 128)
    block(node, start + plan.frames + frame);
  assert.equal(events.length, 10);
});

test("a late start fails closed instead of shifting the comparison", () => {
  const node = offline("peak", 70);
  play(node, 70, compilePhrase(phrases[0]));
  globalThis.currentFrame = start + 128;
  assert.equal(
    node.process([], [[new Float32Array(128), new Float32Array(128)]]),
    false,
  );
  assert.match(node.messages.at(-1).error, /Missed/);
});
