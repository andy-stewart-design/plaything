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
  assert.ok(cs.some((c) => c.group === "Insert 1 · tape" && c.bypass));
  b.dsp.edit(oct.id, oct.value === 4 ? 0 : 4);
  note(a);
  note(b);
  assert.notDeepEqual(render(a), render(b));
});
