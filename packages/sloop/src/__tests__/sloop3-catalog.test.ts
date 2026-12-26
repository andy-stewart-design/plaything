import assert from "node:assert/strict";
import test from "node:test";
import { drumSound, engines, kits, synthSound } from "../sloop3/catalog.ts";
import { validateValue, type ParameterValue } from "../sloop3/parameter.ts";

const dry = { chorus: 0, delay: 0, reverb: 0 };

test("all 209 factory sounds load and synth values match their controls", () => {
  let count = 0;
  for (const { name, presets } of engines) {
    assert.equal(synthSound(name).sound.presetName, presets[0]);
    for (const presetName of presets) {
      const { sound } = synthSound(name, presetName);
      assert.equal(sound.engineName, name);
      assert.equal(sound.presetName, presetName);
      const keys = sound.parameters.map(({ key }) => key);
      assert.deepEqual(Object.keys(sound.values), keys);
      for (const control of sound.parameters) {
        const value = sound.values[control.key];
        assert.notEqual(value, undefined);
        if (value !== undefined) validateValue(control, value);
      }
      count++;
    }
  }
  for (const kitName of kits) {
    assert.deepEqual(drumSound(kitName), {
      sound: { kind: "drums", kitName, patch: null },
      sends: dry,
    });
    count++;
  }
  assert.equal(count, 209);
});

test("sound lookup trims and ignores case, and rejects unknown names", () => {
  assert.equal(synthSound(" digital ").sound.presetName, "RHODES");
  assert.equal(synthSound(" digital ", " rhOdES ").sound.presetName, "RHODES");
  assert.equal(drumSound(" acoustic ").sound.kitName, "ACOUSTIC");
  assert.throws(() => synthSound("unknown"), /engine/);
  assert.throws(() => synthSound("analog", "Rhodes"), /preset/);
  assert.throws(() => drumSound("unknown"), /kit/);
});

test("Jacquard routes preserve ranges, clocks and envelope defaults", () => {
  const vowel = synthSound("Jacquard", "Vowel Pad");
  assert.deepEqual(vowel.sends, { ...dry, reverb: 40 });
  assert.deepEqual(vowel.sound.values.scan, {
    type: "lfo",
    wave: "sine",
    range: [0, 92],
    hz: 0.1956,
    mode: "free",
  });
  assert.deepEqual(synthSound("Jacquard", "Growl").sound.values.scan, {
    type: "lfo",
    wave: "saw",
    range: [123, 0],
    bars: 0.0625,
    mode: "transport",
  });
  assert.deepEqual(synthSound("Jacquard", "Loop Scan").sound.values.scan, {
    type: "envelope",
    range: [30, 127],
    attack: 0.0088,
    decay: 0.1602,
    sustain: 0,
    release: 0.0376,
    loop: true,
  });
  assert.deepEqual(synthSound("Jacquard").sound.values.cutoff, {
    type: "envelope",
    range: [80, 100],
    attack: 0.001,
    decay: 0.18523,
    sustain: 0.1575,
    release: 0.0776,
  });
  assert.deepEqual(
    vowel.sound.parameters
      .filter((control) => control.modulatable)
      .map(({ key }) => key),
    ["scan", "bend", "ripple", "cutoff", "resonance"],
  );
  assert.deepEqual(
    vowel.sound.parameters.find(({ key }) => key === "filter")?.options?.[2],
    { value: 2, label: "LP24" },
  );
});

test("signal validation rejects incomplete, non-plain and invalid values", () => {
  const { parameters } = synthSound("Jacquard").sound;
  const scan = parameters.find(({ key }) => key === "scan");
  const filter = parameters.find(({ key }) => key === "filter");
  assert.ok(scan && filter);
  const lfo = { type: "lfo", wave: "saw", bars: 2, range: [100, 20] } as const;
  validateValue(scan, { ...lfo, mode: "note", phase: 1 });
  assert.throws(() => validateValue(filter, lfo));
  const invalid: unknown[] = [
    { ...lfo, hz: 1 },
    { ...lfo, hz: undefined },
    { ...lfo, phase: 1.01 },
    { ...lfo, extra: 0 },
    { ...lfo, range: [0, 127.5] },
    { ...lfo, range: Object.assign([0, 127], { extra: 0 }) },
    {
      ...lfo,
      get phase() {
        return 0;
      },
    },
    { type: "envelope", range: [0, 127], attack: 0, decay: 1, sustain: 1 },
  ];
  for (const value of invalid) {
    assert.throws(() => validateValue(scan, value as ParameterValue));
  }
});

test("factory sound loads detach values and sends, with frozen metadata", () => {
  const first = synthSound("Jacquard", "Vowel Pad");
  const second = synthSound("Jacquard", "Vowel Pad");
  const scan = first.sound.values.scan;
  assert.ok(typeof scan === "object");
  scan.range = [10, 20];
  first.sound.values.bend = 100;
  first.sends.reverb = 10;
  assert.equal(second.sound.values.bend, 0);
  assert.equal(second.sends.reverb, 40);
  assert.deepEqual(second.sound.values.scan, {
    type: "lfo",
    wave: "sine",
    range: [0, 92],
    hz: 0.1956,
    mode: "free",
  });
  assert.ok(Object.isFrozen(engines) && Object.isFrozen(engines[0]?.presets));
  assert.ok(Object.isFrozen(kits) && Object.isFrozen(first.sound.parameters));
  const control = first.sound.parameters.find(({ key }) => key === "filter");
  assert.ok(control?.options?.[0]);
  assert.ok(
    Object.isFrozen(control) &&
      Object.isFrozen(control.options) &&
      Object.isFrozen(control.options[0]),
  );
});
