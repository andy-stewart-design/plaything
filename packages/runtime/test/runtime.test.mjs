import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Renderer } from "../assets/renderer.mjs";

const module = new WebAssembly.Module(
  readFileSync(new URL("../assets/runtime.wasm", import.meta.url)),
);
const on = { type: "on", note: 60, velocity: 100 };
const off = { type: "off", note: 60 };
const reset = { type: "reset" };

function block(renderer, frames = 128) {
  const left = new Float32Array(frames);
  const right = new Float32Array(frames);
  renderer.render(left, right);
  assert.ok(left.every(Number.isFinite));
  assert.deepEqual(left, right); // ANALOG is centered at the dry tap.
  return left;
}

test("a note has a tail, then returns to silence and frees the voice", () => {
  const r = new Renderer(module);
  r.apply(on);
  const attack = block(r);
  assert.ok(attack.some((x) => x !== 0));
  r.apply(off);
  assert.ok(block(r).some((x) => x !== 0));
  block(r, 64 * 256);
  assert.ok(block(r).every((x) => x === 0));
  r.apply(on);
  assert.ok(block(r).some((x) => x !== 0));
});

test("a held edit changes the filter, not the note lifecycle", () => {
  const r = new Renderer(module);
  r.apply(on);
  const attack = block(r);
  const unchanged = block(r);
  r.apply(reset);
  r.apply(on);
  assert.deepEqual(block(r), attack);
  const edit = { type: "cutoff", value: 91 };
  r.apply(edit);
  const edited = block(r);
  assert.notDeepEqual(edited, unchanged);
  r.apply(reset);
  r.apply(edit);
  r.apply(on);
  assert.notDeepEqual(edited, block(r));
  r.apply(reset);
  assert.ok(block(r).every((x) => x === 0));
});

test("partial requests preserve the block cursor; reset discards buffered audio", () => {
  const r = new Renderer(module);
  r.apply(on);
  const expected = block(r);
  r.apply(reset);
  r.apply(on);
  assert.deepEqual(block(r, 41), expected.slice(0, 41));
  assert.deepEqual(block(r, 87), expected.slice(41));
  block(r, 1);
  r.apply(reset);
  assert.ok(block(r).every((x) => x === 0));
});

test("the actual worklet and offline renderer agree over successive quanta", async () => {
  let Processor;
  globalThis.AudioWorkletProcessor = class {
    port = {};
  };
  globalThis.registerProcessor = (name, implementation) => {
    assert.equal(name, "plaything-runtime");
    Processor = implementation;
  };
  globalThis.sampleRate = 44100;
  await import("../assets/worklet.mjs");
  const processor = new Processor({ processorOptions: { module } });
  const r = new Renderer(module);
  const output = [new Float32Array(128), new Float32Array(128)];
  for (const event of [on, { type: "cutoff", value: 87 }, off, reset]) {
    processor.port.onmessage({ data: event });
    r.apply(event);
    assert.equal(processor.process([], [output]), true);
    const expected = block(r);
    for (const channel of output) assert.deepEqual(channel, expected);
  }
});
