import assert from "node:assert/strict";
import { test } from "node:test";
import { Score, kits, pads, type Control } from "@plaything/sloop/sloop3";
import factory from "../../assets/sloop3/factory.json" with { type: "json" };
import { scoreCommands } from "../sloop3/commands.ts";
import { snapshot } from "../sloop3/score.ts";
import { open } from "./support/player.ts";

const factory808 = factory.kits.find(({ name }) => name === "808");
assert.ok(
  factory808 && "patch" in factory808 && Array.isArray(factory808.patch),
);
const original = Uint8Array.from(factory808.patch);

test("kit and pad parameters follow the current sound and slot ownership", () => {
  const track = new Score().track(8);
  const drums = track.instrument("drums");
  const kick = drums.pad(36);

  for (const handle of [drums, kick]) {
    const parameters: readonly Control[] = handle.parameters;
    assert.ok(Object.isFrozen(parameters));
    assert.deepEqual(
      parameters.map((p) => p.key).sort(),
      Object.keys(handle.get()).sort(),
    );
    for (const control of parameters) {
      assert.ok(Object.isFrozen(control));
      assert.equal(control.modulatable, false);
    }
  }
  assert.deepEqual(
    drums.parameters.map(({ key, min, max }) => [key, min, max]),
    [
      ["crush", 0, 15],
      ["sampleHold", 0, 15],
    ],
  );
  assert.deepEqual(
    kick.parameters.find((p) => p.key === "wave")?.options?.[1],
    { value: 1, label: "Sine" },
  );

  drums.kit("Acoustic");
  assert.deepEqual(drums.parameters, []);
  assert.throws(() => kick.parameters, /Sample/);
  drums.kit("909");
  assert.equal(drums.parameters.length, 2);
  assert.equal(kick.parameters.length, 25);
  track.instrument("synth");
  assert.throws(() => drums.parameters, /reassigned/);
  assert.throws(() => kick.parameters, /reassigned/);
});

test("drum pads expose native ranges, shared bits and signed values", () => {
  const score = new Score();
  const drums = score.track(8).instrument("drums");
  for (const kit of kits) {
    drums.kit(kit);
    assert.equal(
      drums.editable,
      !["ACOUSTIC", "DEEP", "TIGHT", "BRIGHT", "DUST"].includes(kit),
    );
    if (!drums.editable) continue;
    for (const [midi] of pads) {
      const pad = drums.pad(midi);
      const values = pad.get();
      for (const { key, min, max } of pad.parameters) {
        assert.ok(
          values[key] >= min && values[key] <= max,
          `${kit} ${midi} ${key}`,
        );
      }
    }
  }
  drums.kit("808");
  const pad = drums.pad(35);
  const before = pad.get();
  assert.deepEqual(drums.get(), {
    crush: original[0]! & 15,
    sampleHold: original[0]! >> 4,
  });
  assert.throws(() => drums.set({ crush: 1, sampleHold: 16 }), /sampleHold/);
  assert.throws(() => pad.set({ drive: 1, bend: 97 }), /bend/);
  assert.throws(() => pad.set("pitch", 36.5), /integer/);
  assert.throws(() => Reflect.apply(pad.set, pad, [{ unknown: 4 }]), /Unknown/);
  assert.deepEqual(pad.get(), before);
  assert.throws(() => drums.pad(60), /MIDI/);
  drums.set({ crush: 8, sampleHold: 7 });
  pad.set({
    wave: 5,
    clap: 1,
    noise: 3,
    filter: 2,
    filterTarget: 1,
    resonance: 31,
    level: -128,
    secondRatio: 64,
    chipPitch: 72,
    filterEnvelope: -17,
  });
  pad.set("noise", 4);
  assert.equal(pad.get("noise"), 4);
  assert.equal(pad.get("clap"), 1);
  assert.equal(pad.get("secondRatio"), 64);
  assert.equal(pad.get("chipPitch"), 72);
  assert.equal(pad.get("filterEnvelope"), -17);
  assert.equal(pad.get("level"), -128);

  const patch = original.slice();
  patch[0] = 0x78;
  const offset = 4 + 22;
  patch[offset] = 5;
  patch[offset + 1] = 0x14;
  patch[offset + 9] = 64;
  patch[offset + 15] = 0xfe;
  patch[offset + 17] = 239;
  patch[offset + 19] = 72;
  patch[offset + 21] = 0;
  const track = scoreCommands(score[snapshot]()).tracks[7]!;
  assert.deepEqual(
    track.edits.find(([tag]) => tag === "drumPatch"),
    ["drumPatch", 7, patch],
  );
  assert.ok(!track.defaults.some(([tag]) => tag === "drumPatch"));

  const copy = new Score();
  copy.replace(score);
  drums.pad(36).set("level", -127);
  pad.reset();
  assert.deepEqual(pad.get(), before);
  assert.equal(drums.pad(36).get("level"), -127);
  assert.deepEqual(drums.get(), { crush: 8, sampleHold: 7 });
  assert.deepEqual(copy[snapshot]().slots[7]!.sound, {
    kind: "drums",
    kitName: "808",
    patch,
  });
  assert.equal(
    score.track(1).instrument("drums").pad(35).get("level"),
    before.level,
  );

  drums.kit("ACOUSTIC");
  assert.throws(() => drums.get(), /Sample/);
  assert.throws(() => drums.set("crush", 1), /Sample/);
  assert.throws(() => drums.pad(35), /Sample/);
  assert.throws(() => pad.get(), /Sample/);
  assert.throws(() => pad.reset(), /Sample/);
  score.track(8).instrument("synth");
  assert.throws(() => drums.editable, /reassigned/);
  assert.throws(() => pad.set("level", 0), /reassigned/);
});

test("live pad changes flush before audition, and factory restoration clears the override", async (t) => {
  const { player, take } = await open(t);
  const drums = player.track(8).instrument("drums");
  const pad = drums.pad(36);
  for (const { key } of drums.parameters)
    assert.equal(drums.get(key), drums.get()[key]);
  for (const { key } of pad.parameters)
    assert.equal(pad.get(key), pad.get()[key]);
  const pitch = pad.get("pitch");
  pad.set("pitch", (pitch + 1) % 128);
  drums.hit(36);
  const edited = original.slice();
  edited[6] = (pitch + 1) % 128;
  assert.deepEqual(take(), [
    ["drumPatch", 7, edited],
    ["hit", 7, 0, 100],
  ]);
  pad.set("pitch", pitch);
  await Promise.resolve();
  assert.deepEqual(take(), [["drumPatch", 7, null]]);

  pad.set("pitch", (pitch + 1) % 128);
  await Promise.resolve();
  take();
  drums.kit("808");
  await Promise.resolve();
  const reload = take();
  assert.ok(reload.some((edit) => edit[0] === "preset"));
  assert.ok(!reload.some((edit) => edit[0] === "drumPatch"));
  assert.equal(drums.pad(36).get("pitch"), pitch);

  const score = new Score();
  const incoming = score.track(8).instrument("drums");
  incoming.pad(36).set("pitch", (pitch + 1) % 128);
  player.apply(score);
  assert.deepEqual(take(), [["drumPatch", 7, edited]]);
  incoming.pad(36).reset();
  const track = scoreCommands(score[snapshot]()).tracks[7]!;
  assert.ok(
    ![...track.edits, ...track.defaults].some(([tag]) => tag === "drumPatch"),
  );
  player.apply(score);
  assert.deepEqual(take(), [["drumPatch", 7, null]]);
});
