import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const compile = (path) =>
  new WebAssembly.Module(readFileSync(new URL(path, import.meta.url)));
const modules = {
  sloop: compile("../assets/sloop.wasm"),
  runtime: compile("../../../packages/runtime/assets/runtime.wasm"),
};
let Processor;
globalThis.sampleRate = 44100;
globalThis.AudioWorkletProcessor = class {
  replies = [];
  port = { postMessage: (message) => this.replies.push(message) };
};
globalThis.registerProcessor = (name, type) => {
  if (name === "lab-full") Processor = type;
};
await import("../assets/full.mjs");

for (const preset of [10, 13, 18, 194])
  test(`Full ${preset} matches the original through linked edits`, () => {
    const p = new Processor({
      processorOptions: { modules, preset, bpm: 120 },
    });
    assert.deepEqual(p.replies, ["ready"]);
    const send = (data) => {
      p.port.onmessage({ data });
      assert.deepEqual(p.replies, ["ready"]);
    };
    const render = (length = 128) => {
      const outputs = Array.from({ length: 2 }, () => [
        new Float32Array(length),
        new Float32Array(length),
      ]);
      assert.equal(p.process([], outputs), true);
      assert.deepEqual(outputs[0], outputs[1]);
      return outputs[0];
    };
    render(31);
    send({ type: "note", pitch: 60, velocity: 105 });
    for (let i = 0; i < 10; ++i) render();
    send({ type: "cutoff", value: 85 });
    send({ type: "delay", value: 0 });
    send({ type: "tempo", bpm: 140 });
    for (let i = 0; i < 10; ++i) render();
    send({ type: "note", pitch: 60, velocity: 0 });
    for (let i = 0; i < 10; ++i) render();
    p.port.onmessage({ data: { type: "panic" } });
    const outputs = Array.from({ length: 2 }, () => [
      new Float32Array(128).fill(1),
      new Float32Array(128).fill(1),
    ]);
    assert.equal(p.process([], outputs), false);
    assert.ok(outputs.flat().every((channel) => channel.every((x) => x === 0)));
    assert.ok(p.replies.at(-1).error);
  });

test("invalid commands fail closed", () => {
  const p = new Processor({
    processorOptions: { modules, preset: 10, bpm: 120 },
  });
  p.port.onmessage({ data: { type: "delay", value: 128 } });
  assert.ok(p.replies.at(-1).error);
  const outputs = Array.from({ length: 2 }, () => [
    new Float32Array(128).fill(1),
    new Float32Array(128).fill(1),
  ]);
  assert.equal(p.process([], outputs), false);
  assert.ok(outputs.flat().every((channel) => channel.every((x) => x === 0)));
});

test("Dry 808 DIRTY overlap matches the captured voice bus", () => {
  const p = new Processor({
    processorOptions: {
      modules: { ...modules, sloop: compile("../assets/dry-sloop.wasm") },
      preset: 1,
      bpm: 120,
      dry: true,
    },
  });
  assert.deepEqual(p.replies, ["ready"]);
  const send = (data) => p.port.onmessage({ data });
  const render = (length) => {
    const outputs = Array.from({ length: 2 }, () => [
      new Float32Array(length),
      new Float32Array(length),
    ]);
    assert.equal(p.process([], outputs), true);
    assert.deepEqual(outputs[0], outputs[1]);
  };
  render(31);
  send({ type: "note", pitch: 60, velocity: 105 });
  render(127);
  send({ type: "note", pitch: 64, velocity: 90 });
  render(129);
  send({ type: "cutoff", value: 85 });
  send({ type: "tempo", bpm: 140 });
  send({ type: "note", pitch: 60, velocity: 0 });
  render(256);
  send({ type: "note", pitch: 64, velocity: 0 });
  render(128);
  send({ type: "delay", value: 0 });
  assert.ok(p.replies.at(-1).error);
});
