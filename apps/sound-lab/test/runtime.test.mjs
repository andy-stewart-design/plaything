import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

// Exercise the shipped processor and both original dry adapters without a
// compiler, vendor checkout, browser, or dependency on the production player.
const compile = (path) =>
  new WebAssembly.Module(readFileSync(new URL(path, import.meta.url)));
const modules = {
  sloop: compile("../assets/dry-sloop.wasm"),
  loom: compile("../assets/dry-loom.wasm"),
  runtime: compile("../../../packages/runtime/assets/runtime.wasm"),
};
const parts = [
  { preset: "TRAP PLUCK", value: 52 },
  { preset: "WARM PAD", value: 52 },
  { preset: "rayon", value: 58 },
];
let Processor;
globalThis.registerProcessor = (name, implementation) => {
  assert.equal(name, "lab-runtime");
  Processor = implementation;
};
globalThis.sampleRate = 44100;
globalThis.AudioWorkletProcessor = class {
  replies = [];
  port = { postMessage: (data) => this.replies.push(data) };
};
await import("../assets/runtime.mjs");

function bench() {
  const processor = new Processor({ processorOptions: { modules, parts } });
  assert.deepEqual(processor.replies, ["ready"]);
  return {
    send(data) {
      processor.port.onmessage({ data });
      assert.deepEqual(processor.replies, ["ready"]);
    },
    render() {
      const outputs = Array.from({ length: 8 }, () => [
        new Float32Array(128),
        new Float32Array(128),
      ]);
      assert.ok(processor.process([], outputs));
      for (let i = 0; i < 4; ++i) assert.deepEqual(outputs[i], outputs[4 + i]);
      for (let ch = 0; ch < 2; ++ch) {
        for (let n = 0; n < 128; ++n) {
          let sum = 0;
          for (let i = 1; i <= 3; ++i)
            sum = Math.fround(sum + outputs[i][ch][n] * 0.25);
          assert.ok(Number.isFinite(sum));
          assert.equal(outputs[0][ch][n], sum);
        }
      }
      return outputs.slice(0, 4);
    },
  };
}
const note = (pitch, velocity) => ({ type: "note", pitch, velocity });
const silent = (pair) => pair.every((channel) => channel.every((x) => x === 0));

test("both live mixes and all three dry pairs agree through chords, edits and releases", () => {
  const b = bench();
  assert.ok(b.render().every(silent));
  for (const pitch of [60, 64, 67]) b.send(note(pitch, 107));
  assert.ok(b.render().every((pair) => !silent(pair)));
  b.send({ type: "edit", part: 0, value: 91 });
  b.send({ type: "edit", part: 2, value: 85 });
  for (let i = 0; i < 12; ++i) b.render();
  for (const pitch of [60, 64, 67]) b.send(note(pitch, 0));
  for (let i = 0; i < 12; ++i) b.render();
  // Panic reloads the current patches but sends no held pitches.
  parts.forEach((patch, part) =>
    b.send({ type: "load", part, patch, notes: [] }),
  );
  assert.ok(b.render().every(silent));
});

test("Knit matches both original channels through a live Width sweep", () => {
  const b = bench();
  b.send({
    type: "load",
    part: 0,
    patch: { preset: "dusty pad", value: 100 },
    notes: [],
  });
  b.render();
  b.send(note(60, 100));
  const stereo = () => {
    const [, [left, right]] = b.render();
    assert.ok(left.some((x) => x !== 0));
    return left.some((x, i) => x !== right[i]);
  };
  assert.ok(stereo());
  for (const value of [0, 100]) {
    b.send({ type: "edit", part: 0, value });
    for (let i = 0; i < 32; i++) b.render();
    assert.equal(stereo(), value !== 0);
  }
  b.send(note(60, 0));
  b.render();
});

test("cross-engine replacement replays only the replaced pair at the held velocity", () => {
  const b = bench();
  const control = bench();
  for (const target of [b, control]) {
    target.send(note(60, 81));
    for (let i = 0; i < 8; ++i) target.render();
  }
  b.send({ type: "load", part: 0, patch: parts[2], notes: [[60, 81]] });
  const fresh = bench();
  fresh.send(note(60, 81));
  const [, replaced, pad, rayon] = b.render();
  const expected = control.render();
  assert.deepEqual(replaced, fresh.render()[3]);
  assert.deepEqual(pad, expected[2]);
  assert.deepEqual(rayon, expected[3]);
  assert.notDeepEqual(replaced, rayon);
  b.send(note(60, 0));
  b.render();
});
