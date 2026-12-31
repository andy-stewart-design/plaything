import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Renderer } from "../assets/renderer.mjs";

// Only the offline comparison needs the full pinned engine and emcc.
function reference() {
  const dir = mkdtempSync(join(tmpdir(), "plaything-reference-"));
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
const referenceModule = reference();
let total = 0;

function run(label, scenario) {
  const runtime = new Renderer(module);
  const probes = [0, 1].map((preset) => {
    const { exports } = new WebAssembly.Instance(referenceModule);
    exports._initialize();
    exports.init(preset);
    return exports;
  });
  const output = [new Float32Array(64), new Float32Array(64)];
  const taps = Array.from({ length: 3 }, () => [
    new Float32Array(64),
    new Float32Array(64),
  ]);
  let frames = 0;

  function apply(part, event) {
    assert.equal(runtime.apply({ ...event, part, generation: 1 }), "ok");
    const probe = probes[part];
    switch (event.type) {
      case "on":
        probe.note_on(event.note, event.velocity);
        break;
      case "off":
        probe.note_off(event.note);
        break;
      case "cutoff":
        probe.cutoff(event.value);
        break;
    }
  }

  function compare(blocks) {
    for (let i = 0; i < blocks; ++i) {
      runtime.render(...output, taps);
      for (let part = 0; part < 2; ++part) {
        const probe = probes[part];
        const expected = new Float32Array(
          probe.memory.buffer,
          probe.render(),
          128,
        );
        for (let n = 0; n < 64; ++n) {
          for (let ch = 0; ch < 2; ++ch) {
            const x = taps[part][ch][n];
            const y = expected[2 * n + ch];
            if (x !== y || !Number.isFinite(x)) {
              assert.fail(
                `${label}: part ${part}, frame ${frames + n}, channel ${ch}: runtime ${x}, SLOOP ${y}`,
              );
            }
          }
        }
      }
      frames += 64;
    }
  }

  // Exercise the SLOOP taps with a third, non-SLOOP voice in the same mix.
  assert.equal(
    runtime.apply({
      type: "on",
      part: 2,
      generation: 1,
      note: 55,
      velocity: 107,
    }),
    "ok",
  );
  scenario({ apply, compare, taps: taps.slice(0, 2) });
  total += frames;
  console.log(`${label}: ${frames} frames per part match the SLOOP dry buses.`);
}

// Preserve the original 82,368-frame gesture sequence on each part.
for (const velocity of [32, 110, 111, 127]) {
  run(`gesture velocity ${velocity}`, ({ apply, compare, taps }) => {
    const both = (event) => {
      apply(0, event);
      apply(1, event);
    };
    if (velocity !== 32) compare(1);
    both({ type: "on", note: 60, velocity });
    compare(16);
    for (const tap of taps) assert.ok(tap[0].some((x) => x !== 0));
    both({ type: "cutoff", value: 87 });
    compare(9);
    both({ type: "on", note: 67, velocity: 95 });
    compare(12);
    both({ type: "on", note: 60, velocity: 100 });
    compare(16);
    both({ type: "off", note: 67 });
    both({ type: "off", note: 60 });
    compare(4);
    both({ type: "on", note: 60, velocity: 72 });
    compare(8);
    both({ type: "off", note: 60 });
    compare(256);
  });
}

run("polyphony, stealing and pad PWM", ({ apply, compare, taps }) => {
  for (let note = 48; note < 56; ++note) {
    for (const part of [0, 1]) apply(part, { type: "on", note, velocity: 90 });
    compare(2);
  }
  // Fill both allocators, release one voice, then trigger steals and their fades.
  for (const part of [0, 1]) apply(part, { type: "off", note: 50 });
  compare(2);
  for (const note of [60, 61, 62]) {
    for (const part of [0, 1]) apply(part, { type: "on", note, velocity: 110 });
    compare(4);
  }
  // Same-pitch retrigger and independent held edit while the pad LFO runs.
  apply(0, { type: "on", note: 60, velocity: 70 });
  apply(1, { type: "on", note: 60, velocity: 70 });
  compare(16);
  apply(0, { type: "cutoff", value: 31 });
  compare(1024);
  for (const part of [0, 1]) {
    for (const note of [
      ...Array.from({ length: 8 }, (_, i) => 48 + i),
      60,
      61,
      62,
    ]) {
      apply(part, { type: "off", note });
    }
  }
  // WARM PAD has a much longer release than TRAP PLUCK.
  compare(4096);
  for (const tap of taps) {
    for (const channel of tap) assert.ok(channel.every((x) => x === 0));
  }
});
console.log(`Total: ${total} frames compared per part.`);
total *= 2; // The original scenarios compare two parts per frame.

// Cold qualified loads and replacement of an active, edited part must both
// match a newly initialized original voice bus (not a gain-adjusted mix).
for (const [id, name, selector] of [
  [10, "TRAP PLUCK", 0],
  [11, "SYN BRASS", 2],
  [13, "WARM PAD", 1],
  [194, "INIT", 3],
]) {
  const dirty = new Renderer(module);
  const fresh = new Renderer(module);
  const send = (r, event) =>
    assert.equal(
      r.apply({ ...event, part: 0, generation: r.generation(0) }),
      "ok",
    );
  const buffer = () => [new Float32Array(64), new Float32Array(64)];
  const out = [buffer(), buffer()];
  const taps = [0, 1].map(() => Array.from({ length: 3 }, buffer));
  send(dirty, { type: "on", note: 48, velocity: 120 });
  send(dirty, { type: "cutoff", value: 17 });
  for (let i = 0; i < 12; ++i) dirty.render(...out[0], taps[0]);
  for (const r of [dirty, fresh])
    send(r, { type: "replace", engine: "analog", preset: id });
  const { exports: probe } = new WebAssembly.Instance(referenceModule);
  probe._initialize();
  probe.init(selector);
  let frames = 0,
    nonzero = false;
  for (let block = 0; block < 192; ++block) {
    const event =
      block === 0
        ? { type: "on", note: 60, velocity: 96 }
        : block === 16
          ? { type: "cutoff", value: 87 }
          : block === 32
            ? { type: "on", note: 67, velocity: 111 }
            : block === 64
              ? { type: "off", note: 60 }
              : block === 80
                ? { type: "off", note: 67 }
                : null;
    if (event) {
      for (const r of [dirty, fresh]) send(r, event);
      if (event.type === "on") probe.note_on(event.note, event.velocity);
      else if (event.type === "off") probe.note_off(event.note);
      else probe.cutoff(event.value);
    }
    for (let i = 0; i < 2; ++i) [dirty, fresh][i].render(...out[i], taps[i]);
    const expected = new Float32Array(probe.memory.buffer, probe.render(), 128);
    for (let n = 0; n < 64; ++n)
      for (let ch = 0; ch < 2; ++ch) {
        const y = expected[2 * n + ch];
        nonzero ||= y !== 0;
        for (let i = 0; i < 2; ++i) {
          const x = taps[i][0][ch][n];
          assert.ok(
            Number.isFinite(x) && x === y,
            `${name} ${i ? "cold" : "replacement"}: frame ${frames + n}, channel ${ch}: runtime ${x}, SLOOP ${y}`,
          );
        }
      }
    frames += 64;
  }
  assert.ok(nonzero, `${name}: reference was silent`);
  total += frames * 2;
  console.log(
    `${name}: ${frames} cold and ${frames} post-replacement frames match the original dry bus.`,
  );
}
console.log(
  `Total including cold and replacement: ${total} part-renders compared.`,
);
