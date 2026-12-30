import assert from "node:assert/strict";
import { test } from "node:test";
import { offline } from "../scripts/offline.mjs";
import { controls } from "../scripts/loom-controls.mjs";

const render = (node, blocks = 40) => {
  const l = new Float32Array(128),
    r = new Float32Array(128),
    out = [];
  for (let i = 0; i < blocks; i++) {
    node.process([], [[l, r]]);
    out.push(...l, ...r);
  }
  return out;
};
const note = (node) => node.dsp.note_on(60, 100);

test("LOOM live width and copies affect a held dusty pad", () => {
  const a = offline("loom", 10),
    b = offline("loom", 10);
  const cs = controls(b.dsp, {});
  const width = cs.find((c) => c.group === "Engine" && c.label === "width");
  const voices = cs.find((c) => c.group === "Engine" && c.label === "voices");
  note(a);
  note(b);
  render(a);
  render(b);
  b.dsp.edit(width.id, 0);
  b.dsp.edit(voices.id, 1);
  assert.notDeepEqual(render(a), render(b));
  b.dsp.edit(width.id, width.value);
  b.dsp.edit(voices.id, voices.value);
  assert.ok(render(b).some((x) => Math.abs(x) > 0.00001));
});

test("LOOM bypass and factory restoration are order independent before notes", () => {
  const a = offline("loom", 10),
    b = offline("loom", 10);
  const cs = controls(a.dsp, {});
  const bypass = cs.find((c) => c.group.startsWith("Insert 1 · ") && c.bypass);
  const mix = cs.find(
    (c) => c.group.startsWith("Insert 1 · ") && c.label === "Mix",
  );
  a.dsp.edit(bypass.id, 1);
  a.dsp.edit(mix.id, 90);
  a.dsp.edit(bypass.id, 0);
  a.dsp.edit(mix.id, mix.value);
  b.dsp.edit(mix.id, mix.value);
  b.dsp.edit(bypass.id, 0);
  note(a);
  note(b);
  assert.deepEqual(render(a), render(b));
  const dry = offline("loom", 10);
  dry.dsp.edit(bypass.id, 1);
  note(dry);
  const reference = offline("loom", 10);
  note(reference);
  assert.notDeepEqual(render(dry), render(reference));
});

test("LOOM tape and returns bypass match zero mix, including sustained modulation", () => {
  for (const prefix of ["Insert 1", "Return 1", "Return 2"]) {
    const dry = offline("loom", 10),
      zero = offline("loom", 10),
      wet = offline("loom", 10);
    const cs = controls(dry.dsp, {});
    const bypass = cs.find(
      (c) => c.group.startsWith(prefix + " · ") && c.bypass,
    );
    const mix = cs.find((c) => c.group === bypass.group && c.label === "Mix");
    for (const node of [dry, zero, wet])
      for (const send of cs.filter((c) => c.group === "Returns"))
        node.dsp.edit(send.id, 127);
    dry.dsp.edit(bypass.id, 1);
    zero.dsp.edit(mix.id, 0);
    for (const node of [dry, zero, wet]) note(node);
    const a = render(dry, 300),
      b = render(zero, 300),
      c = render(wet, 300);
    assert.deepEqual(a, b, prefix);
    assert.notDeepEqual(a, c, `${prefix} wet must differ`);
  }
});

test("LOOM octave changes pitch and effect controls identify their native effect", () => {
  const a = offline("loom", 10),
    b = offline("loom", 10);
  const cs = controls(b.dsp, {});
  const oct = cs.find((c) => c.label === "Octave");
  assert.ok(
    cs.some(
      (c) =>
        c.group === "Insert 1 · Effect" &&
        c.label === "Type" &&
        c.choices[c.value] === "tape",
    ),
  );
  b.dsp.edit(oct.id, oct.value === 4 ? 0 : 4);
  note(a);
  note(b);
  assert.notDeepEqual(render(a), render(b));
});

test("LOOM voice controls expose native modes and exclude Acid", () => {
  const node = offline("loom", 10);
  const cs = controls(node.dsp, {});
  const voice = cs.filter((c) => c.group === "Voice");
  assert.deepEqual(
    voice.map((c) => c.label),
    ["mode", "glide"],
  );
  assert.deepEqual(voice[0].choices, ["poly", "mono", "legato", "retrig"]);
  assert.equal(voice[0].value, 0);
  assert.equal(voice[1].value, 0);
  assert.ok(
    !controls(offline("loom", 129).dsp, {}).some((c) => c.group === "Voice"),
  );
  for (const c of voice) assert.equal(node.dsp.control_value(c.id), c.value);
  for (let i = 0; i < 4; i++) {
    node.dsp.edit(voice[0].id, i);
    assert.equal(node.dsp.control_value(voice[0].id), i);
  }
});

test("LOOM mode changes release held notes under the old mode", () => {
  for (const [from, to] of [
    [0, 1],
    [1, 0],
    [2, 3],
    [3, 0],
  ]) {
    const node = offline("loom", 10);
    const cs = controls(node.dsp, {});
    const mode = cs.find((c) => c.group === "Voice" && c.label === "mode");
    node.dsp.edit(mode.id, from);
    node.dsp.note_on(60, 100);
    node.dsp.note_on(64, 100);
    render(node, 20);
    node.dsp.edit(mode.id, to);
    node.dsp.note_off(60);
    node.dsp.note_off(64);
    render(node, 1000);
    assert.ok(
      render(node, 50).every((x) => Math.abs(x) < 0.00001),
      `${from} -> ${to}`,
    );
    node.dsp.note_on(67, 100);
    assert.ok(render(node, 40).some((x) => Math.abs(x) > 0.00001));
  }
});

test("LOOM Mix labels retain native IDs and ranges", () => {
  const mix = controls(offline("loom", 10).dsp, {}).filter(
    (c) => c.group === "Mix",
  );
  assert.deepEqual(
    mix.map(({ id, label, min, max }) => [id, label, min, max]),
    [
      [388, "Volume", 0, 127],
      [428, "Track Level", 0, 127],
      [429, "Pan", 0, 127],
    ],
  );
});

test("LOOM FX metadata includes extras, native divisions and return routing", () => {
  const node = offline("loom", 10);
  const cs = controls(node.dsp, {}, true);
  for (const prefix of ["Insert 1", "Insert 2"]) {
    const type = cs.find((c) => c.group.startsWith(prefix) && c.selector);
    const fields = (name) =>
      cs.filter(
        (c) =>
          c.selectorId === type.id && c.mode === type.choices.indexOf(name),
      );
    assert.deepEqual(
      fields("gate").map((c) => c.label),
      ["pattern", "rate", "length", "vary", "smooth", "swing"],
    );
    assert.equal(
      fields("gate").find((c) => c.label === "rate").display[45],
      "1/16",
    );
    assert.equal(
      fields("ring").find((c) => c.label === "ratio").display[64],
      "2:1",
    );
    assert.deepEqual(
      fields("phaser")
        .slice(-2)
        .map((c) => c.label),
      ["feedback", "sync"],
    );
  }
  const delay = cs.filter((c) => c.group === "Return 1 · delay");
  assert.equal(delay.find((c) => c.label === "time").display[83], "1/8");
  for (const name of [
    "fine",
    "width",
    "wobble",
    "smear",
    "Low Cut",
    "High Cut",
    "Send to FX2",
  ])
    assert.ok(
      delay.some((c) => c.label === name),
      name,
    );
  const reverb = cs.filter((c) => c.group === "Return 2 · reverb");
  assert.ok(reverb.some((c) => c.label === "damp"));
  assert.ok(!reverb.some((c) => ["type", "Send to FX2"].includes(c.label)));
  for (const c of cs.filter((c) =>
    ["Low Cut", "High Cut", "Send to FX2"].includes(c.label),
  )) {
    assert.deepEqual([c.min, c.max], [0, 127]);
    assert.equal(node.dsp.control_value(c.id), c.value);
    node.dsp.edit(c.id, 127 - c.value);
    assert.equal(node.dsp.control_value(c.id), 127 - c.value);
    node.dsp.edit(c.id, c.value);
    assert.equal(node.dsp.control_value(c.id), c.value);
  }
});

test("LOOM return filters and FX1 feed change rendered audio", () => {
  for (const label of ["Low Cut", "High Cut", "Send to FX2"]) {
    const a = offline("loom", 10),
      b = offline("loom", 10);
    const cs = controls(a.dsp, {});
    for (const n of [a, b]) {
      n.dsp.tempo(120);
      for (const c of cs.filter((c) => c.group === "Returns"))
        n.dsp.edit(c.id, c.label === "fx_1" ? 127 : 0);
      note(n);
    }
    const field = cs.find(
      (c) => c.group.startsWith("Return 1 ·") && c.label === label,
    );
    a.dsp.edit(field.id, label === "High Cut" ? 127 : 0);
    b.dsp.edit(field.id, label === "High Cut" ? 0 : 127);
    assert.notDeepEqual(render(a, 400), render(b, 400), label);
  }
});
