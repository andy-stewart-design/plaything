import assert from "node:assert/strict";
import { test } from "node:test";
import { controls } from "../scripts/sloop-controls.mjs";
import { offline } from "../scripts/offline.mjs";
import catalog from "../assets/catalog.json" with { type: "json" };

test("SLOOP factory controls cover the catalog and restore deterministically", () => {
  for (const sound of catalog.filter((s) => s.source === "sloop")) {
    const { dsp, setControl } = offline("sloop", sound.id);
    const entries = controls(dsp, sound);
    assert.equal(new Set(entries.map((c) => c.id)).size, entries.length);
    for (const c of entries) {
      assert.ok(
        Number.isInteger(c.value) && c.value >= c.min && c.value <= c.max,
        `${sound.name} ${c.label}`,
      );
      setControl(c.id, c.value === c.min ? c.max : c.min);
    }
    for (const c of entries.toReversed()) setControl(c.id, c.value);
    assert.deepEqual(
      dsp.state.tracks[0].sends,
      entries.slice(-3).map((c) => c.value),
    );
  }
});

test("SLOOP live cutoff edit changes a held note without cutting it", () => {
  const a = offline("sloop", 6),
    b = offline("sloop", 6);
  const render = (node) => {
    const l = new Float32Array(128),
      r = new Float32Array(128);
    node.process([], [[l, r]]);
    return l;
  };
  for (const node of [a, b]) node.note(60, 100);
  for (let i = 0; i < 30; i++) {
    render(a);
    render(b);
  }
  b.setControl(4, 0);
  let difference = 0,
    energy = 0;
  for (let i = 0; i < 30; i++) {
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

test("SLOOP send edits independently silence returns without cutting the voice", () => {
  const a = offline("sloop", 13),
    b = offline("sloop", 13);
  const values = controls(b.dsp, null)
    .slice(-3)
    .map((c) => c.value);
  b.setControl(20, 1);
  assert.deepEqual(b.dsp.state.tracks[0].sends, [values[0], 0, values[2]]);
  b.setControl(17, 63);
  assert.equal(b.dsp.state.tracks[0].sends[1], 0);
  b.setControl(20, 0);
  assert.equal(b.dsp.state.tracks[0].sends[1], 63);
  for (const id of [19, 20, 21]) b.setControl(id, 1);
  for (const n of [a, b]) n.note(60, 100);
  let difference = 0,
    energy = 0;
  for (let i = 0; i < 300; i++) {
    const al = new Float32Array(128),
      ar = new Float32Array(128);
    const bl = new Float32Array(128),
      br = new Float32Array(128);
    a.process([], [[al, ar]]);
    b.process([], [[bl, br]]);
    for (let j = 0; j < 128; j++) {
      difference += Math.abs(al[j] - bl[j]) + Math.abs(ar[j] - br[j]);
      energy += Math.abs(bl[j]) + Math.abs(br[j]);
    }
  }
  assert.ok(difference > 0.01);
  assert.ok(energy > 0.01);
});
