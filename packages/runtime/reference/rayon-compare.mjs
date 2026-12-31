import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Renderer } from "../assets/renderer.mjs";

const dir = mkdtempSync(join(tmpdir(), "rayon-probe-"));
try {
  const path = join(dir, "probe.wasm");
  execFileSync("bash", ["reference/build-rayon.sh", path], {
    stdio: "inherit",
  });
  const { exports: e } = new WebAssembly.Instance(
    new WebAssembly.Module(readFileSync(path)),
  );
  e._initialize();
  let total = 0,
    max = 0;
  for (const [freq, vel, ratio, edge, fall, floor, keyscale] of [
    [110, 0.2, 0.25, 0, 0, 0, 0],
    [220, 1, 0.8, 0.8, 0.98, 0.2, 0.7],
    [440, 0.55, 1, 1, 0.995, 0.5, 1],
    [880, 0.8, 0.51, 0.4, 0, 0, 0.5],
  ]) {
    e.start();
    const prepare = (bright) =>
      e.prepare(freq, vel, bright, ratio, edge, 0.8, fall, floor, keyscale);
    prepare(0.7);
    for (let chunk = 0; chunk < 300; chunk++) {
      if (chunk === 100) prepare(0.35); // live edit: keep phase and decay history
      e.render();
      const a = new Float32Array(e.memory.buffer, e.reference_buffer(), 64);
      const b = new Float32Array(e.memory.buffer, e.extracted_buffer(), 64);
      for (let i = 0; i < 64; i++) {
        assert(Number.isFinite(a[i]) && Number.isFinite(b[i]));
        const diff = Math.abs(a[i] - b[i]);
        max = Math.max(max, diff);
        assert.equal(
          diff,
          0,
          `first difference case ${freq} chunk ${chunk} sample ${i}`,
        );
        total++;
      }
    }
  }
  console.log(
    `Rayon generator: ${total} samples identical, max difference ${max}; 4 cases, 300 chunks each`,
  );

  // Compare the actual packaged part, not a second build of the adapted voice.
  const module = new WebAssembly.Module(
    readFileSync(new URL("../assets/runtime.wasm", import.meta.url)),
  );
  const stereo = () => [new Float32Array(64), new Float32Array(64)];
  const mix = stereo();
  const taps = [stereo(), stereo(), stereo()];
  let frames = 0;
  for (const [note, velocity] of [
    [60, 100],
    [42, 80],
    [78, 120],
    [64, 127],
  ]) {
    const runtime = new Renderer(module);
    const send = (event) =>
      assert.equal(runtime.apply({ part: 2, generation: 1, ...event }), "ok");
    e.strike(note, velocity);
    send({ type: "on", note, velocity });
    for (let chunk = 0; chunk < 700; ++chunk) {
      if (chunk === 40) {
        e.brightness(97);
        send({ type: "brightness", value: 97 });
      }
      if (chunk === 200) {
        e.release();
        send({ type: "off", note });
      }
      runtime.render(...mix, taps);
      const raw = new Float32Array(e.memory.buffer, e.voice_tap(), 128);
      for (let ch = 0; ch < 2; ++ch) {
        for (let i = 0; i < 64; ++i) {
          const x = taps[2][ch][i];
          if (!Number.isFinite(x) || x !== raw[64 * ch + i])
            assert.fail(
              `Rayon note ${note}, channel ${ch}, frame ${chunk * 64 + i}: runtime ${x}, LOOM ${raw[64 * ch + i]}`,
            );
        }
      }
      if (chunk === 0) assert.ok(raw.some((x) => x !== 0));
      if (chunk === 699) assert.ok(raw.every((x) => x === 0));
      frames += 64;
    }
  }
  console.log(`Rayon dry voice: ${frames} stereo frames match LOOM.`);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
