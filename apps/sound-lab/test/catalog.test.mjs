import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { sounds, sources } from "../src/catalog.ts";

test("complete distinct native IDs and source labels", () => {
  assert.deepEqual(sources, { sloop: "SLOOP 3", loom: "LOOM-8", peak: "PEAK" });
  assert.equal(sounds.length, 551);
  assert.equal(new Set(sounds.map((s) => s.key)).size, sounds.length);
  for (const [source, count] of Object.entries({
    sloop: 158,
    loom: 138,
    peak: 255,
  })) {
    const bank = sounds.filter((s) => s.source === source);
    assert.equal(bank.length, count);
    for (const s of bank) {
      assert.equal(s.key, `${source}:${s.id}`);
      assert.ok(
        Number.isInteger(s.id) && s.id >= 0 && s.name && s.engine && s.role,
      );
    }
  }
  assert.equal(sounds.find((s) => s.key === "sloop:194").name, "INIT");
  assert.equal(sounds.find((s) => s.key === "peak:77").name, "INIT");
  const jacquard = sounds.filter((s) => s.engine === "jacquard");
  assert.equal(jacquard.length, 14);
  assert.ok(jacquard.every((s) => s.source === "loom"));
  assert.equal(sounds.find((s) => s.key === "loom:74").name, "morph pad");
  assert.equal(sounds.find((s) => s.key === "sloop:6").role, "Bass");
  assert.equal(sounds.find((s) => s.key === "sloop:22").role, "Keys");
  assert.equal(sounds.find((s) => s.key === "sloop:121").role, "Percussion");
});

test("SLOOP IDs, names and engines match the packaged synth bank", () => {
  const factory = JSON.parse(
    readFileSync(
      new URL(
        "../../../packages/instrument/assets/factory.json",
        import.meta.url,
      ),
    ),
  );
  const expected = factory.engines
    .filter((engine) => engine.name !== "JACQUARD")
    .flatMap((engine) =>
      engine.presets.map((p) => [p.id, p.name, engine.name.toLowerCase()]),
    );
  assert.deepEqual(
    sounds
      .filter((s) => s.source === "sloop")
      .map((s) => [s.id, s.name, s.engine]),
    expected,
  );
});
