import { test } from "node:test";
import assert from "node:assert/strict";
import {
  kWeightedWindows,
  activeLevel,
  chooseTrim,
} from "../scripts/calibration-metrics.mjs";

test("silence remains unboosted and malformed samples fail", () => {
  const zero = new Float32Array(4410);
  assert.equal(activeLevel(kWeightedWindows(zero, zero).windows), null);
  assert.equal(chooseTrim(null, 0), 0);
  assert.throws(() => kWeightedWindows([NaN], [0]), /Non-finite/);
});

test("partial last windows count for peaks but don't bias average energy", () => {
  const input = new Float32Array(4411);
  input[4410] = 1;
  const { windows, peak } = kWeightedWindows(input, input);
  assert.deepEqual(windows, [0]);
  assert.equal(peak, 1);
});

test("stereo K-weighted level scales by the expected gain", () => {
  const tone = Float32Array.from(
    { length: 44100 },
    (_, i) => 0.1 * Math.sin((2 * Math.PI * 1000 * i) / 44100),
  );
  const half = tone.map((x) => x / 2);
  const measure = (x) => activeLevel(kWeightedWindows(x, x).windows);
  assert.ok(Math.abs(measure(tone) - measure(half) - 6.0206) < 0.001);
});

test("trim caps boost and protects measured sample peak at monitor setting", () => {
  assert.equal(chooseTrim(-50, 0.01), 12);
  const trim = chooseTrim(-30, 8);
  assert.ok(8 * 10 ** (trim / 20) <= 0.892);
});

test("generated trims cover the native-ID catalog exactly", async () => {
  const { sounds } = await import("../src/catalog.ts");
  const { default: trims } = await import("../assets/trims.json", {
    with: { type: "json" },
  });
  assert.deepEqual(
    Object.keys(trims).sort(),
    sounds.map((sound) => sound.key).sort(),
  );
  for (const sound of sounds) {
    assert.equal(sound.key, `${sound.source}:${sound.id}`);
    assert.ok(Number.isFinite(trims[sound.key]));
  }
});
