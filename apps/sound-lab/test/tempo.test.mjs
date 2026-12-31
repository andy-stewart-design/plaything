import assert from "node:assert/strict";
import { test } from "node:test";
import { offline } from "../scripts/offline.mjs";

const send = (node, data) => node.port.onmessage({ data });

test("tempo applies to each slot, survives resets and engine changes", () => {
  const a = offline("sloop", 0);
  const b = offline("loom", 35);
  assert.equal(a.dsp.state.bpm, 120);
  for (const node of [a, b]) send(node, { type: "tempo", bpm: 173 });
  assert.equal(a.dsp.state.bpm, 173);
  assert.equal(b.bpm, 173);
  send(a, { type: "reset", source: "loom", preset: 35 });
  send(b, { type: "reset", source: "sloop", preset: 0 });
  assert.equal(a.bpm, 173);
  assert.equal(b.dsp.state.bpm, 173);
  send(b, { type: "tempo", bpm: 241 });
  send(b, { type: "tempo", bpm: 40 });
  assert.equal(b.dsp.state.bpm, 40);
  send(b, { type: "tempo", bpm: 240 });
  assert.equal(b.dsp.state.bpm, 240);
  send(b, { type: "reset", source: "peak", preset: 118 });
  send(b, { type: "tempo", bpm: 91 });
  send(b, { type: "reset", source: "sloop", preset: 0 });
  assert.equal(b.dsp.state.bpm, 91);
});

test("native synced LFOs respond to tempo on held notes", () => {
  for (const [source, preset, edits] of [
    ["sloop", 7, [[56, 5]]],
    // HIGH CHOIR: sync the voice LFO moving both oscillators' shapes.
    [
      "peak",
      2,
      [
        [147, 2],
        [148, 211],
      ],
    ],
    [
      "loom",
      10,
      [
        [405, 3],
        [406, 127],
      ],
    ],
  ]) {
    const render = (bpm) => {
      const node = offline(source, preset);
      send(node, { type: "edit", changes: edits });
      send(node, { type: "tempo", bpm });
      send(node, { type: "note", pitch: 60, velocity: 100 });
      const left = new Float32Array(128),
        right = new Float32Array(128);
      const output = [];
      for (let i = 0; i < 300; i++) {
        node.process([], [[left, right]]);
        output.push(...left);
      }
      return output;
    };
    const slow = render(60),
      fast = render(180);
    assert.ok(
      slow.some((v) => Math.abs(v) > 0.001),
      source,
    );
    assert.notDeepEqual(slow, fast, source);
  }
});
