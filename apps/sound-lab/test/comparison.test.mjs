import { test } from "node:test";
import assert from "node:assert/strict";
import { offline } from "../scripts/offline.mjs";

const play = (node, pitch, velocity) =>
  node.port.onmessage({ data: { type: "note", pitch, velocity } });
const load = (node, source, preset) =>
  node.port.onmessage({ data: { type: "reset", source, preset } });

function render(node) {
  const stereo = new Float32Array(256 * 100);
  for (let i = 0; i < stereo.length; i += 256) {
    assert.equal(
      node.process(
        [],
        [[stereo.subarray(i, i + 128), stereo.subarray(i + 128, i + 256)]],
      ),
      true,
    );
  }
  return stereo;
}

test("switching the other slot between all three sources leaves a held chord alone", () => {
  const a = offline("loom", 10);
  const control = offline("loom", 10);
  const b = offline("peak", 118);
  for (const note of [60, 64, 67]) {
    for (const node of [a, control, b]) play(node, note, 100);
  }
  assert.ok(render(b).some(Boolean));
  for (const [source, id] of [
    ["sloop", 6],
    ["loom", 10],
    ["peak", 106],
    ["sloop", 22],
  ]) {
    load(b, source, id);
    play(b, 60, 80);
    const fresh = offline(source, id);
    play(fresh, 60, 80);
    const actual = render(b);
    assert.ok(actual.some(Boolean));
    assert.deepEqual(actual, render(fresh));
    assert.deepEqual(render(a), render(control));
  }
});

test("a failed preset replacement stops just that processor", () => {
  const node = offline("sloop", 6);
  play(node, 60, 100);
  assert.ok(render(node).some(Boolean));
  load(node, "loom", -1);
  assert.match(node.messages.at(-1).error, /Unsupported/);
  assert.equal(
    node.process([], [[new Float32Array(128), new Float32Array(128)]]),
    false,
  );
});
