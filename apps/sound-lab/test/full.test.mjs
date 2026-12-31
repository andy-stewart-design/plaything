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

test("Full linked edits validate and apply voice, filter and bypassed values", () => {
  const p = new Processor({
    processorOptions: {
      modules,
      preset: 10,
      bpm: 120,
      edits: [
        [4, 80],
        [22, 1],
        [77, 30],
      ],
    },
  });
  assert.deepEqual(p.replies, ["ready"]);
  const send = (id, value) =>
    p.port.onmessage({ data: { type: "edit", id, value } });
  send(28, 1);
  send(67, 40);
  send(28, 0);
  send(77, -40);
  send(23, 4);
  const outputs = Array.from({ length: 2 }, () => [
    new Float32Array(128),
    new Float32Array(128),
  ]);
  assert.equal(p.process([], outputs), true);
  assert.deepEqual(outputs[0], outputs[1]);
  send(28, 1);
  send(67, 999);
  assert.ok(p.replies.at(-1).error);
  assert.equal(p.process([], outputs), false);
  assert.ok(outputs.flat().every((channel) => channel.every((x) => x === 0)));
});

// IDs follow sloop-edit.mjs: voice 22–27, bypass 28–29, native patch +32.
test("Phase E linked voice topology and held effects remain identical", () => {
  const p = new Processor({
    processorOptions: { modules, preset: 10, bpm: 120 },
  });
  assert.deepEqual(p.replies, ["ready"]);
  const send = (data) => {
    p.port.onmessage({ data });
    assert.deepEqual(p.replies, ["ready"], JSON.stringify(data));
  };
  const edit = (id, value) => send({ type: "edit", id, value });
  const note = (pitch, velocity = 100) =>
    send({ type: "note", pitch, velocity });
  let scene = "initial";
  const render = (blocks = 1) => {
    let energy = 0;
    for (let i = 0; i < blocks; i++) {
      const out = Array.from({ length: 2 }, () => [
        new Float32Array(128),
        new Float32Array(128),
      ]);
      assert.equal(p.process([], out), true, scene);
      assert.deepEqual(out[0], out[1], `${scene}, block ${i}`);
      for (const channel of out[0])
        for (const x of channel) energy += Math.abs(x);
    }
    return energy;
  };
  for (const mode of [1, 2])
    for (const priority of [0, 1, 2]) {
      scene = `mode ${mode} priority ${priority}`;
      edit(22, mode);
      edit(26, priority);
      note(60);
      note(67);
      note(64);
      render(4);
      note(67, 0);
      render(2);
      note(60, 0);
      note(64, 0);
      render(2);
    }
  scene = "unison topology";
  edit(22, 3);
  edit(23, 2);
  edit(27, 80);
  note(60);
  assert.ok(render(8) > 0);
  edit(23, 1);
  render(2); // both clamp to two copies
  edit(23, 8);
  render(2); // changed effective count cuts topology
  note(60, 0);
  note(64);
  render(4);
  note(64, 0);
  edit(22, 0);
  for (const capacity of [1, 32, 2]) {
    scene = `poly capacity ${capacity}`;
    edit(23, capacity);
    const pitches = Array.from(
      { length: capacity === 32 ? 12 : 4 },
      (_, i) => 48 + i,
    );
    for (const pitch of pitches) note(pitch);
    render(4);
    for (const pitch of pitches) note(pitch, 0);
  }
  scene = "held inserts and sends";
  for (const id of [16, 17, 18]) edit(id, 100);
  note(60);
  assert.ok(render(8) > 0);
  edit(72, 100); // insert mix
  for (let type = 1; type <= 8; type++) {
    scene = `insert ${type}`;
    edit(68, type);
    edit(69, 90);
    edit(70, 80);
    edit(71, 70);
    render(4);
    edit(29, 1);
    render(2);
    edit(29, 0);
    render(2);
  }
  for (const filter of [-80, 80, 0]) {
    scene = `DJ filter ${filter}`;
    edit(77, filter);
    render(4);
  }
  for (const mode of [1, 2]) {
    scene = `slicer ${mode}`;
    edit(73, mode);
    edit(74, 3);
    edit(75, 2);
    edit(76, 127);
    render(180);
    send({ type: "tempo", bpm: 160 });
    render(180);
  }
  edit(73, 0);
  send({
    type: "edits",
    edits: [
      [44, 40],
      [45, -12],
      [46, 24],
      [59, 1],
    ],
  }); // envelope depths and sync
  for (const wave of [0, 1, 2, 3, 4]) {
    edit(0, wave);
    render(2);
  }
  for (const wave of [0, 1, 2, 3, 4]) {
    scene = `LFO ${wave}`;
    edit(49, wave);
    edit(53, 40);
    edit(56, 6);
    edit(50, 64);
    render(8);
  }
  for (const kind of [0, 1, 2]) {
    scene = `filter kind ${kind}`;
    edit(66, kind);
    render(4);
  }
  scene = "release tails";
  note(60, 0);
  assert.ok(render(80) > 0);
});
