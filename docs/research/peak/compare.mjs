// Standalone PEAK research probe. See ../peak.md for the two compiler commands.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const dir = process.argv[2];
const native = join(dir, "probe");
const { default: create } = await import(pathToFileURL(join(dir, "peak.mjs")));
const wasmBinary = readFileSync(join(dir, "peak.wasm"));
const [header, ...rows] = execFileSync(native, { encoding: "utf8" })
  .trim()
  .split("\n");
const keys = header.split("\t");
const bank = rows.map((line) => {
  const values = line.split("\t");
  return Object.fromEntries(keys.map((key, i) => [key, values[i]]));
});
const sounds = bank.filter((p) => p.name !== "INIT");
const count = (test) => sounds.filter(test).length;
const init = bank.find((p) => p.name === "INIT");
const differs = (fields) =>
  count((p) => fields.some((key) => p[key] !== init[key]));
console.log({
  entries: bank.length,
  sounds: sounds.length,
  parameters: keys.length - 3,
  density: count((p) => [1, 2, 3].some((i) => +p[`O${i}DEN`] > 0)),
  wavetable: count((p) => [1, 2, 3].some((i) => p[`O${i}WAV`] === "4")),
  voiceMatrixChanges: differs(keys.filter((k) => /^M\d+[ABDZ]$/.test(k))),
  fxMatrixChanges: differs(keys.filter((k) => /^X\d+[ABDZ]$/.test(k))),
  ...Object.fromEntries(
    ["UNI", "USP", "ARO", "DIS", "CHL", "DLL", "RVL", "SHM", "FXR"].map(
      (key) => [key, count((p) => +p[key] > 0)],
    ),
  ),
});

const frames = 689 * 128;
function similarity(data) {
  const x = new Float32Array(data.buffer, data.byteOffset, 2 * frames);
  let left = 0,
    right = 0,
    cross = 0;
  for (let i = 0; i < frames; ++i) {
    const l = x[i],
      r = x[i + frames];
    left += l * l;
    right += r * r;
    cross += l * r;
  }
  const ratio = cross / Math.sqrt(left * right);
  assert.ok(Number.isFinite(ratio), "silent channel or nonfinite render");
  return ratio;
}

for (const chord of [0, 1]) {
  // Different gains on copies of the same mono signal still give similarity 1.
  const below = [0, 0];
  let unchanged = 0;
  for (const { id, name } of bank) {
    let original;
    for (const dry of [0, 1]) {
      const data = execFileSync(native, [id, String(dry), String(chord)]);
      assert.equal(data.length, frames * 8);
      const wasm = await create({ wasmBinary });
      const ptr = wasm._take(Number(id), dry, chord);
      assert.ok(ptr);
      assert.ok(
        data.equals(wasm.HEAPU8.subarray(ptr, ptr + data.length)),
        `Native/WASM mismatch: ${name}, dry=${dry}, chord=${chord}`,
      );
      const ratio = similarity(data);
      if (name === "INIT") continue;
      if (ratio < 0.99) below[dry]++;
      if (["SUPER SAW", "SUPER WIDE"].includes(name))
        console.log(name, dry ? "dry" : "factory", ratio.toFixed(3));
      if (dry && data.equals(original)) unchanged++;
      original = data;
    }
  }
  console.log({
    chord,
    matched: bank.length * 2,
    wetBelow99: below[0],
    dryBelow99: below[1],
    unchanged,
  });
}
