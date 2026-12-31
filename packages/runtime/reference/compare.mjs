import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Renderer } from "../assets/renderer.mjs";

// Only the offline comparison needs the full pinned engine and emcc.
function reference() {
  const dir = mkdtempSync(join(tmpdir(), "plaything-trap-"));
  try {
    const file = join(dir, "probe.wasm");
    execFileSync("sh", ["build.sh", "--reference", file], {
      cwd: new URL("../", import.meta.url),
      stdio: "inherit",
    });
    return new WebAssembly.Module(readFileSync(file));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const module = new WebAssembly.Module(
  readFileSync(new URL("../assets/runtime.wasm", import.meta.url)),
);
const runtime = new Renderer(module);
const probe = new Renderer(reference());
const actual = [new Float32Array(64), new Float32Array(64)];
const expected = [new Float32Array(64), new Float32Array(64)];
let frames = 0;

function apply(event) {
  runtime.apply(event);
  probe.apply(event);
}

function compare(blocks) {
  for (let i = 0; i < blocks; ++i) {
    runtime.render(...actual);
    probe.render(...expected);
    for (let n = 0; n < 64; ++n) {
      for (let ch = 0; ch < 2; ++ch) {
        const x = actual[ch][n];
        const y = expected[ch][n];
        if (x !== y || !Number.isFinite(x)) {
          assert.fail(
            `Frame ${frames + n}, channel ${ch}: runtime ${x}, SLOOP ${y}`,
          );
        }
      }
    }
    frames += 64;
  }
}

// Compare both possible first ticks and the native filter-accent boundary.
for (const velocity of [32, 110, 111, 127]) {
  apply({ type: "reset" });
  if (velocity !== 32) compare(1);
  apply({ type: "on", note: 60, velocity });
  compare(16);
  assert.ok(expected[0].some((x) => x !== 0));
  apply({ type: "cutoff", value: 87 });
  compare(9);
  apply({ type: "on", note: 67, velocity: 95 });
  compare(12);
  apply({ type: "on", note: 60, velocity: 100 });
  compare(16);
  apply({ type: "off", note: 67 });
  apply({ type: "off", note: 60 });
  compare(4);
  apply({ type: "on", note: 60, velocity: 72 });
  compare(8);
  apply({ type: "off", note: 60 });
  compare(256);
  for (const channel of expected) assert.ok(channel.every((x) => x === 0));
}
console.log(`TRAP PLUCK: ${frames} stereo frames match the SLOOP dry bus.`);
