import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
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

test("WOBBLE matches the production renderer until its native LFO depth changes", async () => {
  const { Renderer } =
    await import("../../../packages/instrument/assets/worklet.mjs");
  const wasm = new URL(
    "../../../packages/instrument/assets/sloop3.wasm",
    import.meta.url,
  );
  const reference = new Renderer(
    new WebAssembly.Module(readFileSync(wasm)),
    44100,
    1,
  );
  reference.send(["preset", 0, 7]);
  const { dsp, setControl } = offline("sloop", 7);
  const cs = controls(dsp);
  const depth = cs.find(
    (c) => c.group === "LFO depths" && c.label === "Filter → cutoff",
  );
  assert.equal(depth.value, 40);
  assert.equal(cs.find((c) => c.label === "Free rate").value, 74);
  function render(renderer) {
    const audio = new Float32Array(128 * 2 * 32);
    for (let i = 0; i < audio.length; i += 256)
      renderer.render(
        audio.subarray(i, i + 128),
        audio.subarray(i + 128, i + 256),
      );
    return audio;
  }
  for (const n of [reference, dsp]) n.send(["note", 0, 60, 100]);
  assert.deepEqual(render(dsp), render(reference));
  setControl(depth.id, 0);
  const dry = render(dsp);
  assert.ok(dry.some((v) => Math.abs(v) > 0.001));
  assert.notDeepEqual(dry, render(reference));
});

test("SLOOP voice edits retain other fields; FX bypass retains requested settings", () => {
  const { dsp, setControl } = offline("sloop", 7);
  const cs = controls(dsp);
  const edit = (group, label, v) =>
    setControl(cs.find((c) => c.group === group && c.label === label).id, v);
  edit("Voice", "Glide", 50);
  edit("Voice", "Mode", 3);
  assert.deepEqual(dsp.state.tracks[0].voice, [3, 8, 50, 0, 0, 40]);
  edit("Insert", "Type", 6);
  for (const [name, group, label, param] of [
    ["Distortion", "Track", "Distortion", 35],
    ["Insert", "Insert", "Mix", 40],
  ]) {
    edit("Bypass", name, 1);
    edit(group, label, 52);
    assert.equal(dsp.dsp.control_value(0, param), 0);
    edit("Bypass", name, 0);
    assert.equal(dsp.dsp.control_value(0, param), 52);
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

test("SLOOP Mix edits retain the other field and reset per renderer", () => {
  const a = offline("sloop", 7),
    b = offline("sloop", 7);
  const cs = controls(a.dsp);
  const level = cs.find((c) => c.group === "Mix" && c.label === "Track Level");
  const pan = cs.find((c) => c.group === "Mix" && c.label === "Pan");
  assert.deepEqual(
    [level.min, level.max, level.value, pan.min, pan.max, pan.value],
    [0, 100, 70, -100, 100, 0],
  );
  a.setControl(level.id, 40);
  a.setControl(pan.id, -80);
  assert.deepEqual(a.dsp.state.tracks[0].mixer, {
    level: 40,
    pan: -80,
    mute: false,
  });
  assert.equal(b.dsp.state.tracks[0].mixer, undefined);
  a.load({
    source: "sloop",
    preset: 7,
    changes: [
      [pan.id, 80],
      [level.id, 40],
    ],
  });
  assert.deepEqual(a.dsp.state.tracks[0].mixer, {
    level: 40,
    pan: 80,
    mute: false,
  });
  a.setControl(level.id, 70);
  a.setControl(pan.id, 0);
  assert.deepEqual(a.dsp.state.tracks[0].mixer, {
    level: 70,
    pan: 0,
    mute: false,
  });
});

test("SLOOP Mix level and pan affect rendered PCM", () => {
  function energy(level, pan) {
    const node = offline("sloop", 7);
    const mix = controls(node.dsp).filter((c) => c.group === "Mix");
    node.setControl(mix[0].id, level);
    node.setControl(mix[1].id, pan);
    for (const id of [19, 20, 21]) node.setControl(id, 1);
    node.note(60, 100);
    let l = 0,
      r = 0;
    for (let i = 0; i < 100; i++) {
      const left = new Float32Array(128),
        right = new Float32Array(128);
      node.process([], [[left, right]]);
      l += left.reduce((n, v) => n + v * v, 0);
      r += right.reduce((n, v) => n + v * v, 0);
    }
    return [l, r];
  }
  const center = energy(70, 0),
    quiet = energy(0, 0),
    left = energy(70, -100),
    right = energy(70, 100);
  assert.ok(center[0] + center[1] > (quiet[0] + quiet[1]) * 10);
  assert.ok(left[0] > left[1] * 2);
  assert.ok(right[1] > right[0] * 2);
});

test("SLOOP Slicer metadata, bounds, isolation and variation reload", () => {
  const a = offline("sloop", 7),
    b = offline("sloop", 7);
  const cs = controls(a.dsp).filter((c) => c.group === "Slicer");
  assert.deepEqual(
    cs.map((c) => [c.id, c.min, c.max, c.value]),
    [
      [73, 0, 2, 0],
      [74, 1, 16, 1],
      [75, 0, 5, 1],
      [76, 0, 127, 127],
    ],
  );
  assert.deepEqual(cs[2].choices, [
    "1/8",
    "1/16",
    "1/32",
    "1/8T",
    "1/16T",
    "1/32T",
  ]);
  for (const c of cs) {
    assert.equal(a.dsp.dsp.control_edit(0, c.id - 32, c.min - 1), 0);
    assert.equal(a.dsp.dsp.control_edit(0, c.id - 32, c.max + 1), 0);
    a.setControl(c.id, c.max);
    assert.equal(a.dsp.dsp.control_value(0, c.id - 32), c.max);
    assert.equal(b.dsp.dsp.control_value(0, c.id - 32), c.value);
  }
  a.load({ source: "sloop", preset: 7, changes: cs.map((c) => [c.id, c.max]) });
  for (const c of cs)
    assert.equal(a.dsp.dsp.control_value(0, c.id - 32), c.max);
});

test("SLOOP Slicer gate and stutter change audition audio and follow tempo", () => {
  function render(mode, bpm, rate = 1) {
    const node = offline("sloop", 7);
    node.port.onmessage({ data: { type: "tempo", bpm } });
    for (const id of [19, 20, 21]) node.setControl(id, 1);
    node.setControl(73, mode);
    node.setControl(75, rate);
    node.note(60, 100);
    const out = [];
    for (let i = 0; i < 400; i++) {
      const l = new Float32Array(128),
        r = new Float32Array(128);
      node.process([], [[l, r]]);
      out.push(...l);
    }
    return out;
  }
  const off = render(0, 120),
    gate = render(1, 120),
    stutter = render(2, 120);
  assert.ok(gate.some((v) => Math.abs(v) > 0.001));
  assert.notDeepEqual(gate, off);
  assert.notDeepEqual(stutter, off);
  assert.notDeepEqual(gate, render(1, 180));
  assert.notDeepEqual(gate, render(1, 120, 2));
  assert.deepEqual(off, render(0, 120, 2));
});
