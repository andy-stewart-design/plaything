import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { Renderer } from "../assets/renderer.mjs";

const module = new WebAssembly.Module(
  readFileSync(new URL("../assets/runtime.wasm", import.meta.url)),
);
const on = { type: "on", note: 60, velocity: 100 };
const off = { type: "off", note: 60 };
const edit = { type: "cutoff", value: 91 };
const reset = { type: "reset" };
const retire = { type: "retire" };
const replace = (preset) => ({ type: "replace", preset });
const stereo = (frames) => [new Float32Array(frames), new Float32Array(frames)];
const silent = (tap) => tap.every((channel) => channel.every((x) => x === 0));

function send(r, part, event) {
  assert.equal(
    r.apply({ part, generation: r.generation(part), ...event }),
    "ok",
  );
}

function block(r, frames = 128) {
  const mix = stereo(frames);
  const taps = [stereo(frames), stereo(frames), stereo(frames)];
  r.render(...mix, taps);
  for (const channels of [mix, ...taps]) {
    assert.ok(channels[0].every(Number.isFinite));
    assert.deepEqual(channels[0], channels[1]); // Both dry ANALOG fixtures are centered.
  }
  return { mix, taps };
}

test("a note has a tail, then returns to silence and frees the voice", () => {
  const r = new Renderer(module);
  send(r, 0, on);
  assert.ok(!silent(block(r).mix));
  send(r, 0, off);
  assert.ok(!silent(block(r).mix));
  block(r, 64 * 256);
  assert.ok(silent(block(r).mix));
  send(r, 0, on);
  assert.ok(!silent(block(r).mix));
});

test("a held edit changes the filter, not the note lifecycle", () => {
  const r = new Renderer(module);
  send(r, 0, on);
  const attack = block(r).mix;
  const unchanged = block(r).mix;
  send(r, 0, reset);
  send(r, 0, on);
  assert.deepEqual(block(r).mix, attack);
  send(r, 0, edit);
  const edited = block(r).mix;
  assert.notDeepEqual(edited, unchanged);
  send(r, 0, reset);
  send(r, 0, edit);
  send(r, 0, on);
  assert.notDeepEqual(edited, block(r).mix);
  send(r, 0, reset);
  assert.ok(silent(block(r).mix));
});

// Render the same timelines solo and together. Swapping physical slots reverses
// the native loop order without a test-only render mode in the binary.
function session(pluck, pad, rayon = null) {
  const r = new Renderer(module);
  for (const part of [0, 1, 2]) {
    if (part === pluck) send(r, part, replace("TRAP PLUCK"));
    else if (part === pad) send(r, part, replace("WARM PAD"));
    else if (part === rayon) send(r, part, replace("rayon"));
    else send(r, part, retire);
  }
  const play = (part, event) => {
    if (part !== null) send(r, part, event);
  };
  const chunks = [];
  function capture(frames) {
    const { mix, taps } = block(r, frames);
    for (let ch = 0; ch < 2; ++ch) {
      for (let i = 0; i < frames; ++i) {
        // Native summing rounds to float32 after each addition.
        let sum = 0;
        for (const tap of taps) sum = Math.fround(sum + 0.25 * tap[ch][i]);
        assert.equal(mix[ch][i], sum);
      }
    }
    chunks.push({ pluck: taps[pluck], pad: taps[pad], rayon: taps[rayon] });
  }
  play(pluck, on);
  play(pad, on);
  play(rayon, on);
  capture(512);
  play(rayon, { type: "brightness", value: 103 });
  play(pluck, edit);
  play(pluck, off);
  capture(512);
  for (let note = 40; note < 59; ++note) play(pluck, { ...on, note });
  capture(192);
  play(pluck, reset);
  capture(128);
  play(pluck, replace("WARM PAD"));
  play(pluck, on);
  capture(1024);
  for (let note = 48; note < 60; ++note) play(pad, { ...on, note });
  play(pad, edit);
  capture(512);
  play(pad, reset);
  play(pluck, off);
  capture(256);
  play(pluck, replace("rayon"));
  play(pluck, on);
  play(pad, on);
  capture(128);
  for (let note = 54; note < 66; ++note) play(rayon, { ...on, note });
  capture(256);
  play(rayon, replace("TRAP PLUCK"));
  play(rayon, on);
  capture(256);
  return chunks;
}

test("solo taps survive overlap, steals, reset, replacement and reverse order", () => {
  const pluck = session(0, null);
  const pad = session(null, 1);
  const both = session(0, 1);
  assert.deepEqual(session(1, 0), both);
  for (let i = 0; i < both.length; ++i) {
    assert.deepEqual(both[i].pluck, pluck[i].pluck);
    assert.deepEqual(both[i].pad, pad[i].pad);
  }
  assert.ok(!silent(both[0].pluck) && !silent(both[0].pad));
  assert.ok(silent(both[3].pluck) && !silent(both[3].pad));
  assert.ok(!silent(both[6].pluck) && silent(both[6].pad));
});

test("all three taps survive slot reordering and replacements across engines", () => {
  const all = session(0, 1, 2);
  const solo = session(null, null, 2);
  const analog = session(0, 1);
  assert.deepEqual(session(2, 1, 0), all);
  assert.ok(Object.values(all[0]).every((tap) => !silent(tap)));
  for (let i = 0; i < all.length; ++i) {
    assert.deepEqual(all[i].rayon, solo[i].rayon);
    assert.deepEqual(all[i].pluck, analog[i].pluck);
    assert.deepEqual(all[i].pad, analog[i].pad);
  }
});

test("brightness belongs to Rayon, including after changing engines", () => {
  const r = new Renderer(module);
  const brightness = { type: "brightness", value: 109 };
  const apply = (part, event) =>
    r.apply({ part, generation: r.generation(part), ...event });
  assert.equal(apply(0, brightness), "invalid");
  assert.equal(apply(2, edit), "invalid");
  send(r, 0, { ...edit, frame: 128 });
  send(r, 0, replace("rayon"));
  send(r, 0, on);
  send(r, 2, on);
  const before = block(r, 512).taps;
  assert.deepEqual(before[0], before[2]);
  send(r, 0, brightness);
  const after = block(r, 512).taps;
  assert.notDeepEqual(after[0], after[2]);
  send(r, 0, replace("WARM PAD"));
  assert.equal(apply(0, brightness), "invalid");
  assert.ok(silent(block(r).taps[0]));
  send(r, 2, off);
  block(r, 64 * 512);
  assert.ok(silent(block(r).taps[2]));
});

test("one timeline rounds up, preserves FIFO ties and applies late events next block", () => {
  const r = new Renderer(module);
  const control = new Renderer(module);
  assert.equal(r.apply({ type: "tempo", bpm: 144 }), "ok");
  send(r, 1, { ...on, frame: 128 });
  send(r, 0, { ...on, frame: 1 });
  send(r, 0, { ...edit, frame: 64, value: 1 });
  send(r, 0, { ...edit, frame: 64 });
  assert.ok(silent(block(r, 64).mix));
  block(control, 64);
  send(control, 0, on);
  send(control, 0, edit);
  assert.deepEqual(block(r, 64), block(control, 64));
  assert.equal(r.nextFrame, 128);
  send(r, 0, { ...off, frame: 0 });
  send(control, 1, on);
  send(control, 0, off);
  assert.deepEqual(block(r), block(control));
  assert.equal(r.nextFrame, 256);
});

test("replacement cannot truncate a partial mixed block or inherit stale messages", () => {
  const r = new Renderer(module);
  const control = new Renderer(module);
  for (const renderer of [r, control]) {
    send(renderer, 0, on);
    send(renderer, 1, on);
    send(renderer, 1, { ...edit, frame: 128 });
  }
  send(r, 0, { ...on, frame: 128 });
  assert.deepEqual(block(r, 41), block(control, 41));
  assert.equal(r.nextFrame, 64);
  assert.equal(
    r.apply({ ...replace("missing"), part: 0, generation: 1 }),
    "invalid",
  );
  send(r, 0, retire);
  assert.equal(r.apply({ ...on, part: 0, generation: 2 }), "retired");
  send(r, 0, replace("WARM PAD"));
  assert.equal(r.apply({ ...on, part: 0, generation: 1 }), "stale");
  assert.deepEqual(block(r, 23), block(control, 23));
  const next = block(r, 256);
  assert.ok(silent(next.taps[0]));
  assert.deepEqual(next.taps[1], block(control, 256).taps[1]);
  send(r, 0, reset);
  send(r, 0, on);
  const fresh = new Renderer(module);
  send(fresh, 1, on);
  assert.deepEqual(block(r).taps[0], block(fresh).taps[1]);
});

test("overflow reports a rejected edit and safely clears only the releasing part", () => {
  const r = new Renderer(module);
  send(r, 0, on);
  send(r, 1, on);
  block(r);
  for (let i = 0; i < 128; ++i) send(r, 0, { ...on, frame: 192 });
  assert.equal(r.apply({ ...edit, part: 0, generation: 1 }), "full");
  send(r, 1, off);
  assert.equal(r.generation(1), 1);
  assert.equal(r.apply({ ...off, part: 0, generation: 1 }), "overflow-reset");
  assert.equal(r.generation(0), 2);
  const { taps } = block(r, 256);
  assert.ok(silent(taps[0]) && !silent(taps[1]));
});

test("worklet and offline renderer agree over successive quanta", async () => {
  let Processor;
  const replies = [];
  globalThis.AudioWorkletProcessor = class {
    port = { postMessage: (data) => replies.push(data) };
  };
  globalThis.registerProcessor = (name, implementation) => {
    assert.equal(name, "plaything-runtime");
    Processor = implementation;
  };
  globalThis.sampleRate = 44100;
  await import("../assets/worklet.mjs");
  const processor = new Processor({ processorOptions: { module } });
  const r = new Renderer(module);
  const output = stereo(128);
  for (const part of [0, 1]) {
    const data = { ...on, part, generation: 1 };
    processor.port.onmessage({ data });
    r.apply(data);
  }
  for (const event of [on, { type: "brightness", value: 88 }, off, reset, on]) {
    const data = { ...event, part: 2, generation: 1 };
    processor.port.onmessage({ data });
    r.apply(data);
    assert.equal(processor.process([], [output]), true);
    assert.deepEqual(output, block(r).mix);
  }
  assert.deepEqual(replies, [
    { status: "ok", part: 2, generation: 2, frame: 384 },
    { status: "stale", part: 2, generation: 2, frame: 512 },
  ]);
});

const analog = (preset) => ({ type: "replace", engine: "analog", preset });

test("qualified ANALOG selections survive other slot changes and resets", () => {
  const fresh = new Renderer(module);
  const r = new Renderer(module);
  send(fresh, 0, analog(194));
  send(fresh, 0, on);
  const expected = block(fresh, 512).taps[0];
  assert.ok(!silent(expected));
  send(r, 1, analog(11));
  send(r, 1, on);
  send(r, 2, on); // LOOM remains independent.
  const together = block(r, 512).taps;
  assert.ok(!silent(together[1]) && !silent(together[2]));
  send(r, 1, reset);
  send(r, 0, analog(194));
  send(r, 0, on);
  assert.deepEqual(block(r, 512).taps[0], expected);
  send(r, 0, reset);
  send(r, 0, on);
  assert.deepEqual(block(r, 512).taps[0], expected);
});

test("qualified rejection preserves sounding state, queue and partial block", () => {
  const r = new Renderer(module);
  const control = new Renderer(module);
  for (const renderer of [r, control]) {
    send(renderer, 0, analog(194));
    send(renderer, 0, on);
    send(renderer, 0, { ...off, frame: 128 });
  }
  assert.deepEqual(block(r, 41), block(control, 41));
  const generation = r.generation(0);
  for (const event of [
    analog(-1),
    analog(1.5),
    analog(2 ** 32),
    analog(999999),
    { ...analog(11), engine: "loom" },
    { ...analog("194") },
    { type: "brightness", value: 80 },
  ]) {
    assert.equal(r.apply({ ...event, part: 0, generation }), "invalid");
    assert.equal(r.generation(0), generation);
  }
  assert.deepEqual(block(r, 500), block(control, 500));
  send(r, 0, edit);
});

test("qualified ANALOG identity survives overflow reset", () => {
  const r = new Renderer(module);
  const fresh = new Renderer(module);
  send(r, 0, analog(194));
  send(fresh, 0, analog(194));
  send(r, 0, on);
  block(r, 64);
  for (let i = 0; i < 128; ++i) send(r, 0, { ...on, frame: 192 });
  const generation = r.generation(0);
  assert.equal(r.apply({ ...off, part: 0, generation }), "overflow-reset");
  assert.equal(r.generation(0), generation + 1);
  send(r, 0, on);
  send(fresh, 0, on);
  assert.deepEqual(block(r, 512).taps[0], block(fresh, 512).taps[0]);
});
