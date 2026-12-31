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

test("PEAK retains legacy IDs and exposes the expanded native routes", () => {
  const { dsp } = offline("peak", 2);
  const cs = controls(dsp);
  const get = (id) => cs.find((c) => c.id === id);
  assert.equal(get(0).label, "Wave");
  assert.equal(get(22).label, "Frequency");
  assert.equal(get(56).label, "Reverb size");
  assert.deepEqual(
    cs.filter((c) => c.bypass).map((c) => c.id),
    [57, 58, 59, 60, 61],
  );
  assert.equal(get(68).choices[get(68).value], "CHOIR");
  assert.equal(get(73).value - get(73).center, 20);
  assert.equal(get(86).value - get(86).center, -20);
  for (const [group, count] of [
    ["Voice matrix", 16],
    ["FX matrix", 4],
  ]) {
    const slots = cs.filter((c) => c.group === group);
    assert.equal(slots.length, 4 * count);
    for (const depth of slots.filter((c) => c.label === "Depth"))
      assert.equal(depth.center, 64);
  }
  const fx = cs.filter((c) => c.group === "FX matrix" && c.slot === 4);
  assert.deepEqual(
    fx.map((c) => c.choices?.[c.value] ?? c.value - c.center),
    ["ANIM 2", "DIRECT", "DLY LEV", 36],
  );
});

test("PEAK voice and FX matrix edits reach a sounding voice", () => {
  function render(node) {
    const l = new Float32Array(128),
      r = new Float32Array(128),
      result = [];
    for (let i = 0; i < 40; i++) {
      node.process([], [[l, r]]);
      result.push(...l, ...r);
    }
    return result;
  }
  for (const [group, source, dest] of [
    ["Voice matrix", "ANIM 1", "PITCH"],
    ["FX matrix", "ANIM 2", "DISTORT"],
  ]) {
    const a = offline("peak", 77),
      b = offline("peak", 77);
    const cs = controls(b.dsp);
    const row = cs.filter((c) => c.group === group && c.slot === 1);
    for (const node of [a, b]) {
      node.note(60, 100);
      render(node);
      node.setControl(row[0].id, row[0].choices.indexOf(source));
      node.setControl(row[2].id, row[2].choices.indexOf(dest));
      node.setControl(
        cs.find((c) => c.label === `Animate ${source.at(-1)}`).id,
        1,
      );
    }
    // Both have identical performance input, but only B has depth on slot 1.
    b.setControl(row[3].id, 100);
    assert.notDeepEqual(render(a), render(b), group);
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
