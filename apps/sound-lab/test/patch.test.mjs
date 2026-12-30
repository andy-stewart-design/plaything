import assert from "node:assert/strict";
import { test } from "node:test";
import { sounds } from "../src/catalog.ts";
import {
  change,
  changes,
  controls,
  deleteVariation,
  readVariations,
  saveVariation,
} from "../src/patch.ts";
import { offline } from "../scripts/offline.mjs";
import { controls as loom } from "../scripts/loom-controls.mjs";
import { controls as peak } from "../scripts/peak-controls.mjs";
import { controls as sloop } from "../scripts/sloop-controls.mjs";

function storage() {
  const data = new Map();
  return {
    get length() {
      return data.size;
    },
    key: (i) => [...data.keys()][i],
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    removeItem: (key) => data.delete(key),
  };
}

const factory = { sound: sounds.find((s) => s.key === "loom:10"), edits: {} };
const parameters = controls(factory.sound);
const width = parameters.find((c) => c.label === "width");
const bypass = parameters.find((c) => c.bypass);
const edited = change(change(factory, width, 0), bypass, 1);

test("slot edits are independent, sparse and reversible including bypass", () => {
  assert.deepEqual(factory.edits, {});
  assert.deepEqual(changes(edited), [
    [width.id, 0],
    [bypass.id, 1],
  ]);
  const restored = change(edited, width, width.value);
  assert.deepEqual(changes(restored, edited), [[width.id, width.value]]);
  assert.deepEqual(changes(restored), [[bypass.id, 1]]);
  assert.deepEqual(changes(factory, restored), [[bypass.id, 0]]);
  assert.throws(() => change(factory, width, -1), RangeError);
});

test("variations round-trip without overwriting annotations, names or incompatible records", () => {
  const store = storage();
  const key = "sound-lab:variation:v1:";
  store.setItem("sound-lab:library:v1", "untouched");
  saveVariation(store, edited, " New ");
  assert.throws(() => saveVariation(store, edited, "New"));
  const saved = JSON.parse(store.getItem(key + "New"));
  for (const [i, invalid] of [
    { basis: "loom:999" },
    { revision: "older" },
    { edits: { ...saved.edits, 99999: 0 } },
    { edits: { [width.id]: 128 } },
    { edits: { [bypass.id]: true } },
  ].entries()) {
    store.setItem(key + i, JSON.stringify({ ...saved, ...invalid }));
  }
  store.setItem(key + "bad", "{");
  assert.deepEqual(readVariations(store), {
    items: [{ ...edited, name: "New" }],
    skipped: 6,
  });
  deleteVariation(store, "New");
  assert.deepEqual(readVariations(store), { items: [], skipped: 6 });
  assert.equal(store.getItem(key + "bad"), "{");
  assert.equal(store.getItem("sound-lab:library:v1"), "untouched");
});

const send = (node, data) => node.port.onmessage({ data });
function render(node) {
  const out = new Float32Array(256 * 48);
  for (let i = 0; i < out.length; i += 256) {
    assert.equal(
      node.process(
        [],
        [[out.subarray(i, i + 128), out.subarray(i + 128, i + 256)]],
      ),
      true,
    );
  }
  return out;
}

test("generated controls match loaded patches; editing and resetting before the first note matches a fresh render across the bank", () => {
  for (const sound of sounds) {
    const node = offline(sound.source, sound.id);
    const cs = controls(sound);
    assert.deepEqual(
      cs,
      { loom, peak, sloop }[sound.source](node.dsp, sound),
      sound.key,
    );
    assert.equal(new Set(cs.map((c) => c.id)).size, cs.length);
    assert.ok(cs.some((c) => c.bypass));
    for (const c of cs) {
      assert.ok(
        Number.isInteger(c.value) && c.value >= c.min && c.value <= c.max,
        sound.key,
      );
      if (c.choices) assert.equal(c.choices.length, c.max - c.min + 1);
    }
    send(node, {
      type: "edit",
      changes: cs.map((c) => [c.id, c.value === c.min ? c.max : c.min]),
    });
    send(node, { type: "edit", changes: cs.map((c) => [c.id, c.value]) });
    const fresh = offline(sound.source, sound.id);
    for (const n of [node, fresh]) n.note(60, 100);
    assert.deepEqual(render(node), render(fresh), sound.key);
  }
});

test("LOOM vowel pad: a held note responds to LFO depth and each mod envelope", () => {
  const sound = sounds.find((s) => s.key === "loom:63");
  const fields = (group) => controls(sound).filter((c) => c.group === group);
  const lfo = fields("Track LFO");
  const target = lfo.find((c) => c.label === "target");
  const amount = lfo.find((c) => c.label === "amount");
  assert.equal(target.choices[target.value], "scan");
  assert.equal(amount.display[amount.value], "+26");
  const a = offline("loom", sound.id),
    b = offline("loom", sound.id);
  for (const node of [a, b]) {
    node.note(60, 100);
    render(node);
  }
  b.dsp.edit(amount.id, 64);
  assert.notDeepEqual(render(b), render(a));
  for (const i of [1, 2]) {
    const env = fields(`Mod envelope ${i}`);
    const dest = env.find((c) => c.label === "target");
    const depth = env.find((c) => c.label === "amount");
    const loop = env.find((c) => c.label === "loop");
    const mod = offline("loom", sound.id),
      plain = offline("loom", sound.id);
    mod.dsp.edit(dest.id, dest.choices.indexOf("pitch"));
    mod.dsp.edit(loop.id, 1);
    mod.note(60, 100);
    plain.note(60, 100);
    assert.deepEqual(render(mod), render(plain));
    mod.dsp.edit(depth.id, 80);
    assert.notDeepEqual(render(mod), render(plain));
  }
});

test("LOOM changes LFO modes and routes, saves and restores the whole page", () => {
  const sound = sounds.find((s) => s.key === "loom:63");
  const original = { sound, edits: {} };
  const node = offline("loom", sound.id);
  let patch = original;
  const knob = (label) =>
    controls(sound, patch.edits).find(
      (c) => c.group === "Track LFO" && c.label === label,
    );
  function set(label, choice) {
    const c = knob(label);
    const next = change(
      patch,
      c,
      typeof choice === "string" ? c.choices.indexOf(choice) : choice,
    );
    send(node, { type: "edit", changes: changes(next, patch) });
    patch = next;
  }
  set("target", "cutoff");
  assert.equal(node.dsp.control_value(knob("start").id), 1);
  set("start", "per note");
  set("type", "drift");
  assert.equal(
    node.dsp.control_value(knob("target").id),
    knob("target").choices.indexOf("cutoff"),
  );
  assert.equal(node.dsp.control_value(knob("start").id), 0);
  assert.throws(
    () => change(patch, knob("target"), knob("target").choices.indexOf("")),
    RangeError,
  );
  set("type", "wobble");
  assert.equal(knob("target"), undefined);
  set("volume", 115);
  set("envelope", 75);
  const store = storage();
  saveVariation(store, patch, "wobble");
  const saved = readVariations(store).items[0];
  const fresh = offline("loom", sound.id);
  send(fresh, { type: "edit", changes: changes(saved) });
  for (const source of [node, fresh]) {
    for (const c of controls(sound, saved.edits).filter(
      (c) => c.group === "Track LFO",
    ))
      assert.equal(
        source.dsp.control_value(c.id),
        saved.edits[c.id] ?? c.value,
      );
  }
  send(node, { type: "edit", changes: changes(original, patch) });
  assert.deepEqual(loom(node.dsp), controls(sound));
});

test("width alone changes held audio in B; live reset preserves the release and leaves A untouched", () => {
  const [a, b, reference] = [0, 1, 2].map(() =>
    offline("loom", factory.sound.id),
  );
  const instance = b.dsp;
  for (const node of [a, b, reference]) {
    node.note(60, 100);
    render(node);
  }
  const narrow = change(factory, width, 0);
  send(b, { type: "edit", changes: changes(narrow, factory) });
  const untouched = render(a);
  assert.deepEqual(untouched, render(reference));
  assert.notDeepEqual(render(b), untouched);
  for (const node of [a, b, reference]) node.note(60, 0);
  send(b, { type: "edit", changes: changes(factory, narrow) });
  assert.equal(b.dsp, instance);
  assert.ok(render(b).some((x) => Math.abs(x) > 0.001));
  assert.deepEqual(render(a), render(reference));
});

test("loading a variation applies overrides before replaying a held note", () => {
  const b = offline("peak", 118),
    expected = offline("loom", 10),
    original = offline("loom", 10);
  send(b, {
    type: "reset",
    source: "loom",
    preset: 10,
    changes: changes(edited),
  });
  send(expected, { type: "edit", changes: changes(edited) });
  for (const node of [b, expected, original]) node.note(60, 80);
  const result = render(b);
  assert.deepEqual(result, render(expected));
  assert.notDeepEqual(result, render(original));
});
