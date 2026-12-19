import { createHash } from "node:crypto";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { FirmwareAudio } from "../../assets/preview-worklet.js";
import { engines, sound, trackSound } from "../sounds.ts";

test("subscriptions and existing track handles follow sound changes", () => {
  const first = sound("analog");
  const other = sound("analog");
  let changes = 0;
  const synth = trackSound(first, () => changes++);
  const handle = trackSound(first, () => {});
  synth.preset("acid 303");
  assert.equal(handle.presetName, "ACID 303");
  const original = handle.get("cutoff");
  synth.set("cutoff", original - 1);
  assert.equal(handle.get("cutoff"), original - 1);
  synth.preset("ACID 303");
  assert.equal(handle.get("cutoff"), original);
  synth.engine("digital");
  assert.equal(handle.presetName, "RHODES");
  assert.throws(() => handle.set("cutoff", 90), RangeError);
  assert.throws(() => handle.engine("missing"), RangeError);
  assert.throws(() => handle.preset(999), RangeError);
  assert.equal(handle.engineName, "DIGITAL");
  assert.equal(changes, 4);
  assert.deepEqual(other, sound("analog"));
});

test("controls follow the selected mode, signed ranges and FM6 patch", () => {
  const state = sound("phys");
  const synth = trackSound(state, () => {});
  synth.set("model", 3);
  assert.equal(
    synth.parameters.find((p) => p.name === "chord")?.options?.[4],
    "MIN",
  );
  synth.engine("fm6");
  synth.set("feedback", -7);
  assert.throws(() => synth.set("feedback", -8), RangeError);
  const first = state.fm6;
  synth.set("patch", 1);
  assert.notDeepEqual(first, state.fm6);
  assert.equal(state.fm6.length, 128);
  assert.deepEqual(state.fm6, sound("FM6", "glass bell").fm6);
  assert.throws(() => synth.set("patch", 8), RangeError);
});

test("every factory sound renders a distinct, audible signal with the shipped worklet and WASM", async () => {
  const bytes = await readFile(
    new URL("../../assets/sloop-preview.wasm", import.meta.url),
  );
  const module = await WebAssembly.compile(bytes);
  assert.equal(engines.length, 12);
  assert.equal(engines.flatMap((e) => e.presets).length, 153);
  const signals = new Set<string>();
  for (const { name, presets } of engines) {
    for (const preset of presets) {
      const track = sound(name, preset);
      const dsp = new FirmwareAudio(module);
      dsp.sync({
        g: [],
        sel: 0,
        solo: 0,
        tracks: [{ ...track, step: [], locks: [] }],
      });
      // Finish the engine crossfade before playing. The sampled GM kit maps 36, not 60.
      dsp.render(new Float32Array(2048), new Float32Array(2048));
      const noteOn = dsp.w.preview_note;
      assert(typeof noteOn === "function");
      noteOn(0, preset === "GM KIT" ? 36 : 60, 1);
      const left = new Float32Array(32768);
      dsp.render(left, new Float32Array(left.length));
      const label = name + " / " + preset;
      assert(left.every(Number.isFinite), label);
      assert(
        left.some((value) => Math.abs(value) > 0.0001),
        label,
      );
      const digest = createHash("sha256").update(left).digest("hex");
      assert(!signals.has(digest), label);
      signals.add(digest);
    }
  }
});
