import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import { Sloop } from "@plaything/sloop/sloop3";
import { Renderer } from "../../../assets/sloop3/worklet.mjs";
import { mockAudio } from "./audio.ts";

export async function open(t: TestContext, monitorCpu = false) {
  const browser = mockAudio(t);
  const pending = Sloop.create({ monitorCpu });
  const node = await browser.worklet;
  assert.deepEqual(browser.commands, []);
  node.emit("ready");
  const player = await pending;
  t.after(() => player.dispose());
  const messages = () => browser.commands.splice(0);
  const take = () =>
    messages().flatMap((message) =>
      Array.isArray(message) && message[0] === "batch" ? message[1] : [message],
    );
  const initial = messages();
  return { player, node, take, messages, initial };
}

export function renderer(node: Awaited<ReturnType<typeof open>>["node"]) {
  const { module, master } = node.options.processorOptions;
  return new Renderer(module, node.context.sampleRate, master);
}

// Keep processor replies separate from rendering so a test can perform
// another edit while the acknowledgement is still in flight.
export async function queuedPlayer(t: TestContext) {
  const { player, initial, messages, node } = await open(t);
  const replies: unknown[] = [];
  const { module, master } = node.options.processorOptions;
  const dsp = new Renderer(
    module,
    node.context.sampleRate,
    master,
    (message: unknown) => {
      replies.push(message);
    },
  );
  for (const command of initial) dsp.send(command);
  async function render(frames: number) {
    await Promise.resolve();
    for (const command of messages()) dsp.send(command);
    const left = new Float32Array(frames);
    const right = new Float32Array(frames);
    dsp.render(left, right);
    return [left, right];
  }
  function acknowledge() {
    for (const reply of replies.splice(0)) node.emit(reply);
  }
  return { player, dsp, render, replies, acknowledge, module };
}

// Compare public edits against a second, independently driven worklet. Don't
// use the TS adapter to prepare the reference: it is what we're testing.
export async function playback(t: TestContext) {
  const { player, initial, messages, node } = await open(t);
  const actual = renderer(node);
  const reference = new Renderer(node.options.processorOptions.module, 44100);
  for (const command of initial) actual.send(command);
  reference.send(["tempo", 90]);
  for (let i = 0; i < 8; i++) {
    reference.send(["preset", i, i === 7 ? 158 : 194]);
    reference.send(["mixer", i, { level: 8900 / 127, pan: 0, mute: false }]);
  }
  async function compare(label: string, frames: number) {
    // Let the player's queued microtask flush, then deliver each whole
    // message, including its batch boundary, before pulling more audio.
    await Promise.resolve();
    for (const command of messages()) actual.send(command);
    const left = new Float32Array(frames);
    const right = new Float32Array(frames);
    const expectedLeft = new Float32Array(frames);
    const expectedRight = new Float32Array(frames);
    actual.render(left, right);
    reference.render(expectedLeft, expectedRight);
    for (const [channel, expected] of [
      [left, expectedLeft],
      [right, expectedRight],
    ] as const) {
      const diff = channel.findIndex((sample, i) => sample !== expected[i]);
      assert.equal(
        diff,
        -1,
        `${label}: first different ${channel === left ? "left" : "right"} frame`,
      );
    }
    assert.equal(actual.voices, reference.voices, label);
    assert.deepEqual(actual.positions(), reference.positions(), label);
    return (
      left.some((sample) => sample !== 0) ||
      right.some((sample) => sample !== 0)
    );
  }
  return { player, reference, compare };
}
