import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { FirmwareAudio } from "../../assets/preview-worklet.js";
import { Score } from "../index.ts";

const wasm = await WebAssembly.compile(
  await readFile(new URL("../../assets/sloop-preview.wasm", import.meta.url)),
);

test("replacing the score restores edited parameters, steps and locks on existing handles", () => {
  const live = new Score();
  const bass = live.track(1);
  const cell = bass.step(63);
  bass.preset("Acid 303");
  bass.set("cutoff", 50);
  cell.note(36);
  cell.lock("pan", -16);
  live.drums.step(0).hit(36);
  const draft = new Score();
  draft.track(1).preset("Acid 303");
  draft.track(1).set("cutoff", 80);
  live.replace(draft);
  assert.equal(bass.get("cutoff"), 80);
  assert.deepEqual(cell.read(), { type: "rest" });
  assert.equal(cell.getLock("pan"), undefined);
  assert.deepEqual(live.drums.step(0).read(), []);
  cell.tie();
  assert.deepEqual(draft.track(1).step(63).read(), { type: "rest" });
});

function setup() {
  const dsp = new FirmwareAudio(wasm);
  function render(frames: number) {
    const left = new Float32Array(frames);
    dsp.render(left, new Float32Array(frames));
    return left.some((value) => Math.abs(value) > 0.01);
  }
  const play = dsp.w.preview_play;
  assert(typeof play === "function");
  return { dsp, render, play };
}

test("latest queued score fires on the global downbeat without resetting a seven-step track", () => {
  const { dsp, render, play } = setup();
  const score = new Score();
  score.bpm(120);
  score.track(1).configure({ length: 7 });
  dsp.sync(score.preview());
  play(1);
  render(1000);
  dsp.queue(score.preview(), 1);
  score.drums.step(0).hit(36);
  assert.equal(dsp.queue(score.preview(), 2), 1);
  // At 120 BPM the first bar ends inside the 32-frame block ending at 88208.
  assert(!render(88208 - 1000));
  assert.equal(dsp.version, 0);
  assert(render(2048));
  assert.equal(dsp.version, 2);
  assert.deepEqual(dsp.transport().positions, [2, 0, 0, 0]);
  // A late GUI snapshot based on the old score must not undo the swap.
  dsp.sync(new Score().preview(), 0);
  assert.equal(dsp.previous.g[0], 120);
});

test("a late score waits a full bar even when the playheads never move", () => {
  const { dsp, render, play } = setup();
  const score = new Score();
  score.bpm(120);
  for (const n of [1, 2, 3]) score.track(n).configure({ length: 1 });
  score.drums.configure({ length: 1 });
  dsp.sync(score.preview());
  play(1);
  render(88400);
  score.drums.step(0).hit(36);
  dsp.queue(score.preview(), 1);
  assert(!render(87900));
  assert.equal(dsp.version, 0);
  assert(render(2048));
  assert.equal(dsp.version, 1);
  assert.deepEqual(dsp.transport().positions, [0, 0, 0, 0]);
});

test("an immediate replacement cancels the pending score and clears omitted firmware steps", () => {
  const { dsp, render, play } = setup();
  const demo = new Score();
  demo.track(1).step(0).note(48);
  demo.drums.step(12).hit(36);
  dsp.sync(demo.preview());
  dsp.queue(demo.preview(), 1);
  dsp.replace(new Score().preview(), 2);
  play(1);
  assert(!render(44100 * 3)); // More than a bar at the default 90 BPM.
  assert.equal(dsp.version, 2);
});
