import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { modules, offline } from "../scripts/offline.mjs";
import { sounds } from "../src/catalog.ts";

// Phase 1 fixtures also have matching native reference captures.
const selected = {
  loom: [10, 35, 74, 43, 23, 148],
  peak: [70, 118, 2, 78, 106, 102],
};

// Optional independent oracle: the two native research probes have different
// output layouts. Compare their floating point mix, not LOOM's integer codec tap.
function native(probe, source, id, chord, frames) {
  const buffer = execFileSync(probe, [String(id), "0", chord ? "1" : "0"], {
    maxBuffer: 3_000_000,
  });
  const data = new Float32Array(
    buffer.buffer,
    buffer.byteOffset,
    buffer.byteLength / 4,
  );
  const stereo = new Float32Array(frames * 2);
  for (let i = 0; i < frames; i++) {
    if (source === "loom") {
      const start = Math.floor(i / 256) * 1024 + (i % 256) * 2;
      stereo[i * 2] = data[start];
      stereo[i * 2 + 1] = data[start + 1];
    } else {
      stereo[i * 2] = data[i];
      stereo[i * 2 + 1] = data[frames + i];
    }
  }
  return Buffer.from(stereo.buffer);
}

for (const source of ["loom", "peak"]) {
  const module = modules[source];
  const probe = process.env[`${source.toUpperCase()}_PROBE`];
  const make = (id) => offline(source, id);
  const bank = selected[source].map((id) =>
    sounds.find((s) => s.key === `${source}:${id}`),
  );
  const left = new Float32Array(128),
    right = new Float32Array(128);
  const render = (node) => node.process([], [[left, right]]);
  const send = (node, data) => node.port.onmessage({ data });

  test(`${source}: no imports, bad presets fail, shutdown stops processing`, () => {
    assert.deepEqual(WebAssembly.Module.imports(module), []);
    assert.throws(() => make(-1), /Unsupported/);
    const node = make(bank[0].id);
    assert.equal(render(node), true);
    assert.deepEqual(node.messages, ["ready"]);
    send(node, { type: "stop" });
    assert.equal(render(node), false);
  });

  test(`${source}: key-up after a retrigger lets the sound decay`, () => {
    const node = make(bank[0].id);
    function second() {
      let peak = 0;
      for (let i = 0; i < 345; i++) {
        render(node);
        for (let k = 0; k < left.length; k++) {
          peak = Math.max(peak, Math.abs(left[k]), Math.abs(right[k]));
        }
      }
      return peak;
    }
    const note = (velocity) =>
      send(node, { type: "note", pitch: 60, velocity });
    note(80);
    second();
    note(100);
    const held = second();
    note(0);
    assert.ok(second() > 0.001, "release keeps the tail");
    for (let i = 0; i < 4; i++) second();
    assert.ok(second() < held / 100, "no stuck voice");
  });

  test(`${source}: a new preset clears held notes and tails`, () => {
    const node = make(bank[0].id);
    send(node, { type: "note", pitch: 60, velocity: 100 });
    for (let i = 0; i < 100; ++i) render(node);
    assert.ok(left.some(Boolean));
    send(node, { type: "reset", preset: bank[1].id });
    for (let i = 0; i < 20; ++i) {
      render(node);
      assert.ok(
        left.every((v) => Math.abs(v) < 0.00001) &&
          right.every((v) => Math.abs(v) < 0.00001),
      );
    }
  });

  for (const { id, name } of bank) {
    test(`${source}: ${name} live note and chord${probe ? " vs native" : ""}`, () => {
      // Match the gate and capture lengths in docs/research/{loom,peak}/probe.c.
      const blocks = source === "loom" ? 517 * 2 : 689;
      const gate = source === "loom" ? 172 * 2 : 172;
      for (const notes of [[60], [60, 64, 67]]) {
        const node = make(id);
        const stereo = new Float32Array(blocks * 256);
        const play = (velocity) => {
          for (const pitch of notes)
            send(node, { type: "note", pitch, velocity });
        };
        play(100);
        for (let b = 0; b < blocks; ++b) {
          if (b === gate) play(0);
          assert.equal(render(node), true);
          for (let i = 0; i < 128; ++i) {
            stereo[b * 256 + i * 2] = left[i];
            stereo[b * 256 + i * 2 + 1] = right[i];
          }
        }
        assert.deepEqual(node.messages, ["ready"]);
        assert.ok(stereo.every(Number.isFinite));
        assert.ok(
          stereo.subarray(0, gate * 256).some((v) => Math.abs(v) > 0.001),
        );
        if (probe) {
          const expected = native(
            probe,
            source,
            id,
            notes.length > 1,
            blocks * 128,
          );
          assert.ok(
            expected.equals(Buffer.from(stereo.buffer)),
            "differs from the native reference",
          );
        }
      }
    });
  }
}
