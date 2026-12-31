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

test("PEAK rate survives range changes and replays with matrix and old bypass IDs", () => {
  const sound = sounds.find((s) => s.key === "peak:2");
  const original = { sound, edits: {} };
  const field = (patch, id) =>
    controls(sound, patch.edits).find((c) => c.id === id);
  let patch = change(original, field(original, 148), 211);
  patch = change(patch, field(patch, 147), 2);
  assert.equal(patch.edits[148], 211);
  assert.equal(field(patch, 148).display[211], "8TH");
  patch = change(patch, field(patch, 294), 64);
  patch = change(patch, field(patch, 60), 1);
  const store = storage();
  saveVariation(store, patch, "PEAK sync");
  const saved = readVariations(store).items[0];
  assert.deepEqual(saved.edits, patch.edits);
  const node = offline("peak", sound.id);
  send(node, { type: "edit", changes: changes(saved) });
  for (const [id, value] of Object.entries(saved.edits))
    assert.equal(node.dsp.control_value(Number(id)), value);
  send(node, { type: "edit", changes: changes(original, saved) });
  assert.deepEqual(peak(node.dsp), controls(sound));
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

test("independent selector pages reset, replay and validate active defaults", async () => {
  const { default: data } = await import("../assets/controls.json", {
    with: { type: "json" },
  });
  const sound = { ...factory.sound, key: "loom:fixture" };
  const descriptors = [
    {
      id: 1,
      group: "A",
      label: "type",
      min: 0,
      max: 1,
      choices: ["a", "b"],
      selector: true,
      resetOnSwitch: true,
    },
    {
      id: 2,
      group: "A",
      label: "shared",
      min: 0,
      max: 10,
      mode: 0,
      selectorId: 1,
    },
    {
      id: 2,
      group: "A",
      label: "shared",
      min: 0,
      max: 10,
      mode: 1,
      selectorId: 1,
    },
    {
      id: 3,
      group: "A",
      label: "only b",
      min: 0,
      max: 3,
      mode: 1,
      selectorId: 1,
    },
    {
      id: 11,
      group: "B",
      label: "type",
      min: 0,
      max: 1,
      choices: ["a", "b"],
      selector: true,
      resetOnSwitch: true,
    },
    {
      id: 12,
      group: "B",
      label: "shared",
      min: 0,
      max: 10,
      mode: 0,
      selectorId: 11,
    },
    {
      id: 12,
      group: "B",
      label: "shared",
      min: 0,
      max: 10,
      mode: 1,
      selectorId: 11,
    },
  ];
  const start = data.descriptors.length;
  data.descriptors.push(...descriptors);
  data.layouts.push(descriptors.map((_, i) => start + i));
  data.bases.push([0, 7, 2, 1, 0, 8, 3]);
  data.patches[sound.key] = [data.layouts.length - 1];
  sounds.push(sound);
  try {
    const original = { sound, edits: {} };
    const get = (patch, id) =>
      controls(sound, patch.edits).find((c) => c.id === id);
    let patch = change(original, get(original, 2), 9);
    patch = change(patch, get(patch, 12), 10);
    const before = patch;
    patch = change(patch, get(patch, 1), 1);
    assert.deepEqual(patch.edits, { 1: 1, 12: 10 });
    assert.deepEqual(changes(patch, before), [
      [1, 1],
      [2, 2],
      [3, 1],
    ]);
    assert.deepEqual(changes(patch), [
      [1, 1],
      [2, 2],
      [3, 1],
      [12, 10],
    ]);
    assert.strictEqual(
      controls(sound, patch.edits),
      controls(sound, { ...patch.edits, 12: 9 }),
    );
    const switchedBoth = change(patch, get(patch, 11), 1);
    assert.deepEqual(switchedBoth.edits, { 1: 1, 11: 1 });
    assert.deepEqual(changes(switchedBoth, patch), [
      [11, 1],
      [12, 3],
    ]);
    assert.deepEqual(changes(original, switchedBoth), [
      [1, 0],
      [11, 0],
      [2, 7],
      [12, 8],
    ]);
    const store = storage();
    saveVariation(store, patch, "fixture");
    assert.deepEqual(readVariations(store).items[0], {
      ...patch,
      name: "fixture",
    });
    const saved = JSON.parse(store.getItem("sound-lab:variation:v1:fixture"));
    store.setItem(
      "sound-lab:variation:v1:inactive",
      JSON.stringify({ ...saved, edits: { 3: 2 } }),
    );
    assert.equal(readVariations(store).skipped, 1);
  } finally {
    sounds.pop();
    delete data.patches[sound.key];
    data.bases.pop();
    data.layouts.pop();
    data.descriptors.splice(start);
  }
});

test("LOOM insert selectors are independent and replay Gate with native defaults", () => {
  const sound = sounds.find((s) => s.key === "loom:10");
  const factory = { sound, edits: {} };
  const slots = controls(sound).filter((c) => c.resetOnSwitch);
  assert.equal(slots.length, 2);
  const [a, b] = slots;
  assert.notEqual(a.id, b.id);
  assert.equal(b.choices[b.value], "off");
  const gate = b.choices.indexOf("gate");
  let patch = change(factory, b, gate);
  let fields = controls(sound, patch.edits).filter((c) => c.group === b.group);
  assert.ok(fields.find((c) => c.label === "Mix"));
  assert.ok(fields.find((c) => c.label === "pattern").choices);
  assert.ok(fields.find((c) => c.label === "rate").display);
  const pattern = fields.find((c) => c.label === "pattern");
  patch = change(patch, pattern, pattern.value === 0 ? 1 : 0);
  patch = change(patch, a, a.choices.indexOf("drive"));
  assert.equal(
    controls(sound, patch.edits).find((c) => c.id === pattern.id).label,
    "pattern",
  );
  const fresh = offline("loom", sound.id),
    live = offline("loom", sound.id);
  for (const [id, value] of changes(patch)) fresh.dsp.edit(id, value);
  for (const [id, value] of changes(patch, factory)) live.dsp.edit(id, value);
  for (const n of [fresh, live]) {
    n.dsp.tempo(120);
    n.note(60, 100);
  }
  assert.deepEqual(render(fresh), render(live));
  const dry = offline("loom", sound.id);
  dry.dsp.tempo(120);
  dry.note(60, 100);
  assert.notDeepEqual(render(dry), render(fresh));
  fields = controls(sound, patch.edits);
  patch = change(
    patch,
    fields.find((c) => c.id === b.id),
    b.choices.indexOf("drive"),
  );
  assert.equal(patch.edits[pattern.id], undefined);
});

test("LOOM empty insert preserves an explicit zero mix across switching and replay", async () => {
  const { default: data } = await import("../assets/controls.json", {
    with: { type: "json" },
  });
  const sound = { ...factory.sound, key: "loom:zero-mix-fixture" };
  const original = data.patches[factory.sound.key];
  const values = [...original];
  const base = controls(factory.sound);
  const index = base.findIndex((c) => c.resetOnSwitch && c.value === 0);
  const mixIndex = base.findIndex(
    (c) => c.group === base[index].group && c.label === "Mix",
  );
  const position = data.layouts[values[0]].findIndex(
    (i) => data.descriptors[i].id === base[mixIndex].id,
  );
  values.push(position, 0);
  data.patches[sound.key] = values;
  sounds.push(sound);
  try {
    const slot = controls(sound).find((c) => c.resetOnSwitch && c.value === 0);
    const mix = controls(sound).find(
      (c) => c.group === slot.group && c.label === "Mix",
    );
    const bypass = controls(sound).find(
      (c) => c.group === slot.group && c.bypass,
    );
    const gate = slot.choices.indexOf("gate");
    let patch = change({ sound, edits: {} }, slot, gate);
    assert.equal(patch.edits[mix.id], 127);
    patch = change(patch, mix, 0);
    patch = change(patch, bypass, 1);
    patch = change(patch, slot, 0);
    const store = storage();
    saveVariation(store, patch, "zero");
    patch = readVariations(store).items[0];
    patch = change(patch, slot, gate);
    patch = change(patch, bypass, 0);
    assert.equal(patch.edits[mix.id], 0);
    const node = offline("loom", sound.id);
    for (const [id, value] of changes(patch)) node.dsp.edit(id, value);
    assert.equal(node.dsp.control_value(mix.id), 0);
  } finally {
    sounds.pop();
    delete data.patches[sound.key];
  }
});

test("LOOM FX extras survive variations and reset with insert type", () => {
  const sound = sounds.find((s) => s.key === "loom:10");
  const factory = { sound, edits: {} };
  const type = controls(sound).find(
    (c) => c.group.startsWith("Insert 2") && c.resetOnSwitch,
  );
  let patch = change(factory, type, type.choices.indexOf("gate"));
  let fields = controls(sound, patch.edits);
  const vary = fields.find((c) => c.group === type.group && c.label === "vary");
  const rate = fields.find((c) => c.group === type.group && c.label === "rate");
  const cut = fields.find(
    (c) => c.group.startsWith("Return 1 ·") && c.label === "Low Cut",
  );
  patch = change(change(change(patch, vary, 91), rate, 127), cut, 100);
  const store = storage();
  saveVariation(store, patch, "FX");
  const loaded = readVariations(store).items[0];
  assert.deepEqual(loaded.edits, patch.edits);
  const fresh = offline("loom", sound.id),
    live = offline("loom", sound.id);
  for (const [id, value] of changes(loaded)) fresh.dsp.edit(id, value);
  for (const [id, value] of changes(loaded, factory)) live.dsp.edit(id, value);
  for (const n of [fresh, live]) {
    n.dsp.tempo(120);
    n.note(60, 100);
  }
  assert.deepEqual(render(fresh), render(live));
  fields = controls(sound, loaded.edits);
  patch = change(
    loaded,
    fields.find((c) => c.id === type.id),
    type.choices.indexOf("drive"),
  );
  assert.equal(patch.edits[vary.id], undefined);
  assert.equal(patch.edits[rate.id], undefined);
  assert.equal(patch.edits[cut.id], 100);
});
