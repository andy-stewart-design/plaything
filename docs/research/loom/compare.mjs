// Offline only. Use the output directory from build.sh. No sample files or audio device.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";

const dir = process.argv[2];
const native = join(dir, "probe");
const { default: create } = await import(pathToFileURL(join(dir, "loom.mjs")));
const wasmBinary = readFileSync(join(dir, "loom.wasm"));
const catalog = execFileSync(native, { encoding: "utf8" })
  .trim()
  .split("\n")
  .map((line) => {
    const [
      id,
      engine,
      name,
      role,
      render,
      first,
      second,
      fx1,
      fx2,
      copies,
      width,
    ] = line.split("\t");
    return {
      id,
      engine,
      name,
      role,
      render: +render,
      inserts: +first !== 0 || +second !== 0,
      sends: +fx1 !== 0 || +fx2 !== 0,
      wideKnit: engine === "knit" && +copies > 1 && +width > 0,
    };
  });
const sounds = catalog.filter((p) => p.render);
for (const bank of [catalog, sounds]) {
  console.log({
    presets: bank.length,
    insertsOnly: bank.filter((p) => p.inserts && !p.sends).length,
    sendsOnly: bank.filter((p) => p.sends && !p.inserts).length,
    both: bank.filter((p) => p.inserts && p.sends).length,
    neither: bank.filter((p) => !p.inserts && !p.sends).length,
    wideKnit: bank.filter((p) => p.wideKnit).length,
  });
}

// Each block has 256 stereo frames as Float32, then another copy as 24-bit PCM in Int32.
// Compare both buffers, but measure channel similarity on the float mix only.
const block = 256 * 2 * 2;
const bytes = 517 * block * 4;
function similarity(buffer) {
  const data = new Float32Array(buffer.buffer, buffer.byteOffset, bytes / 4);
  let left = 0,
    right = 0,
    cross = 0;
  for (let b = 0; b < data.length; b += block) {
    for (let i = b; i < b + block / 2; i += 2) {
      const l = data[i],
        r = data[i + 1];
      left += l * l;
      right += r * r;
      cross += l * r;
    }
  }
  const value = cross / Math.sqrt(left * right);
  assert.ok(Number.isFinite(value), "silent channel or nonfinite render");
  return value;
}

let matched = 0;
async function compare(id, mode, chord) {
  const data = execFileSync(native, [id, String(mode), String(chord)], {
    maxBuffer: bytes,
  });
  assert.equal(data.length, bytes);
  const wasm = await create({ wasmBinary });
  const ptr = wasm._take(+id, mode, chord);
  assert.ok(ptr);
  assert.ok(
    data.equals(wasm.HEAPU8.subarray(ptr, ptr + bytes)),
    `Native/WASM mismatch: preset ${id}, bypass=${mode}, chord=${chord}`,
  );
  matched++;
  return data;
}

for (const chord of [0, 1]) {
  console.log(
    "Preset / full / inserts only / sends only / neither / neither with Knit width zero",
  );
  const below = [0, 0, 0, 0],
    changed = [0, 0, 0, 0];
  let wideBefore = 0,
    wideAfter = 0;
  for (const { id, name, wideKnit } of sounds) {
    const ratios = [];
    let original;
    // Full patch, no returns, no inserts, neither. The master stays on throughout.
    for (const mode of [0, 1, 2, 3]) {
      const data = await compare(id, mode, chord);
      original ??= data;
      if (!original.equals(data)) changed[mode]++;
      const ratio = similarity(data);
      if (ratio < 0.99) below[mode]++;
      ratios.push(ratio.toFixed(3));
      if (mode === 3 && wideKnit) {
        const centered = similarity(await compare(id, mode | 4, chord));
        if (ratio < 0.99) wideBefore++;
        if (centered < 0.99) wideAfter++;
        ratios.push(centered.toFixed(3));
      }
    }
    if (
      [
        "dusty pad",
        "juno pad",
        "shimmer",
        "kalimba",
        "tartan",
        "loop bell",
      ].includes(name)
    )
      console.log(name, ...ratios);
  }
  console.log({ chord, below, changed, wideBefore, wideAfter });
}
console.log({ matched });
