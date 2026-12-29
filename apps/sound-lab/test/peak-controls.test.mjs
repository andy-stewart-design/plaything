import assert from "node:assert/strict";
import { test } from "node:test";
import { controls } from "../scripts/peak-controls.mjs";
import { offline } from "../scripts/offline.mjs";

test("PEAK controls read and restore expanded factory values", () => {
  for (const preset of [0, 70, 118, 254]) {
    const { dsp } = offline("peak", preset);
    const factory = controls(dsp, null);
    assert.equal(new Set(factory.map((c) => c.id)).size, factory.length);
    for (const c of factory) {
      assert.ok(c.value >= c.min && c.value <= c.max);
      dsp.edit(c.id, c.value === c.min ? c.max : c.min);
      dsp.edit(c.id, c.value);
      assert.equal(dsp.control_value(c.id), c.value);
    }
  }
});

test("PEAK filter edits change a held voice without replacing it", () => {
  const a = offline("peak", 70);
  const b = offline("peak", 70);
  const render = (node) => {
    const left = new Float32Array(128),
      right = new Float32Array(128);
    node.process([], [[left, right]]);
    return left;
  };
  for (const node of [a, b])
    node.port.onmessage({ data: { type: "note", pitch: 60, velocity: 100 } });
  for (let i = 0; i < 20; i++) {
    render(a);
    render(b);
  }
  const cutoff = controls(b.dsp, null).find(
    (c) => c.label === "Frequency" && c.group === "Filter",
  );
  b.dsp.edit(cutoff.id, 0);
  let difference = 0,
    energy = 0;
  for (let i = 0; i < 20; i++) {
    const x = render(a),
      y = render(b);
    for (let j = 0; j < x.length; j++) {
      difference += Math.abs(x[j] - y[j]);
      energy += Math.abs(y[j]);
    }
  }
  assert.ok(difference > 0.01);
  assert.ok(energy > 0.01);
});

test("PEAK bypasses act on held audio and retain parameter edits", () => {
  const make = () => {
    const node = offline("peak", 70);
    const cs = controls(node.dsp, null);
    const find = (group, label) =>
      cs.find((c) => c.group === group && c.label === label);
    for (const label of [
      "Chorus level",
      "Delay level",
      "Reverb level",
      "Distortion",
    ])
      node.dsp.edit(find("Effects", label).id, 127);
    node.port.onmessage({ data: { type: "note", pitch: 60, velocity: 100 } });
    return { node, find };
  };
  const a = make(),
    b = make(),
    c = make();
  const render = ({ node }) => {
    const l = new Float32Array(128),
      r = new Float32Array(128);
    node.process([], [[l, r]]);
    return l;
  };
  for (let i = 0; i < 50; i++) {
    render(a);
    render(b);
    render(c);
  }
  for (const x of [b, c])
    for (const label of ["Chorus", "Delay", "Reverb"])
      x.node.dsp.edit(x.find("Bypass", label).id, 1);
  c.node.dsp.edit(c.find("Bypass", "Bus distortion").id, 1);
  const level = b.find("Effects", "Chorus level");
  b.node.dsp.edit(level.id, 80);
  assert.equal(b.node.dsp.control_value(level.id), 80);
  let spatial = 0,
    distortion = 0,
    energy = 0;
  for (let i = 0; i < 150; i++) {
    const x = render(a),
      y = render(b),
      z = render(c);
    for (let j = 0; j < 128; j++) {
      spatial += Math.abs(x[j] - y[j]);
      distortion += Math.abs(y[j] - z[j]);
      energy += Math.abs(y[j]);
    }
  }
  assert.ok(spatial > 1 && distortion > 1 && energy > 1);
  b.node.dsp.edit(b.find("Bypass", "Chorus").id, 0);
  assert.equal(b.node.dsp.control_value(level.id), 80);
});
