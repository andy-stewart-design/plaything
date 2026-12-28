import assert from "node:assert/strict";
import { test } from "node:test";
import { slotCommands } from "../sloop3/commands.ts";
import { createSlot } from "../sloop3/track.ts";

const emptyPattern = {
  length: 16,
  division: 2,
  swing: 0,
  locks: new Uint8Array(),
  bytes: new Uint8Array(),
};

test("initialize native sounds by ID without overwriting factory parameters or synth sends", () => {
  const synth = createSlot(1);
  const kit = createSlot(8);
  const mixer = { level: 8900 / 127, pan: 0, mute: false };
  assert.deepEqual(slotCommands(0, synth.snapshot()), [
    ["preset", 0, 194],
    ["mixer", 0, mixer],
    ["pattern", 0, emptyPattern],
  ]);
  assert.deepEqual(slotCommands(7, kit.snapshot()), [
    ["preset", 7, 158],
    ["sends", 7, [0, 0, 0]],
    ["mixer", 7, mixer],
    ["pattern", 7, emptyPattern],
  ]);
  assert.deepEqual(slotCommands(0, synth.snapshot(), synth.snapshot()), []);
  assert.deepEqual(slotCommands(7, kit.snapshot(), kit.snapshot()), []);
  assert.deepEqual(slotCommands(7, kit.snapshot(), kit.snapshot(), true), [
    ["preset", 7, 158],
    ["sends", 7, [0, 0, 0]],
  ]);
});

test("same-kind loads keep patterns and send only edits over factory values", () => {
  const { track, snapshot } = createSlot(1);
  const synth = track.instrument("synth");
  synth.step(0).note(60);
  const before = snapshot();
  synth.preset("Reese");
  const factory = snapshot();
  assert.deepEqual(slotCommands(0, factory, before), [["preset", 0, 6]]);

  synth.set("trim", -1); // Catalog ID 15, not its position in the controls list.
  track.set({ sends: { delay: 61 } });
  const edited = snapshot();
  assert.deepEqual(slotCommands(0, edited, before), [
    ["preset", 0, 6],
    ["param", 0, 15, -1],
    ["sends", 0, [22, 61, 6]],
  ]);
  synth.preset("Reese");
  assert.deepEqual(slotCommands(0, snapshot(), edited, true), [
    ["preset", 0, 6],
    ["sends", 0, [22, 61, 6]],
  ]);
  track.set({ sends: null });
  assert.deepEqual(snapshot(), factory);
  assert.deepEqual(before.events, edited.events);
});

test("motion uses public endpoints and compares copied descriptions including defaults", () => {
  const { track, snapshot } = createSlot(2);
  const synth = track.instrument("synth");
  const before = snapshot();
  synth.engine("Jacquard", "Growl");
  const factory = snapshot();
  synth.set("scan", {
    type: "lfo",
    wave: "saw",
    range: [123, 0],
    bars: 0.0625,
    phase: 1,
  });
  assert.deepEqual(slotCommands(1, snapshot(), before), [["preset", 1, 198]]);
  assert.deepEqual(slotCommands(1, snapshot(), factory), []);

  synth.set("scan", 30); // Hidden factory knob; must clear the saw route.
  assert.deepEqual(slotCommands(1, snapshot(), before), [
    ["preset", 1, 198],
    ["param", 1, 1, 30],
  ]);
  assert.deepEqual(slotCommands(1, snapshot(), factory), [["param", 1, 1, 30]]);
  synth.set("scan", {
    type: "lfo",
    wave: "saw",
    range: [100, 20],
    hz: 2,
    mode: "note",
    phase: 0.25,
  });
  const envelope = {
    type: "envelope",
    range: [90, 10],
    attack: 0.2,
    decay: 1,
    sustain: 0.4,
    release: 0.5,
  } as const;
  synth.set("cutoff", envelope);
  assert.deepEqual(slotCommands(1, snapshot(), factory), [
    ["lfo", 1, 1, [3, 100, 20, -2, 3, 0.25]],
    ["modulate", 1, 4, [5, 90, 10, 0, 0.2, 1, 0.4, 0.5, 0]],
  ]);
  const edited = snapshot();
  synth.set("cutoff", { ...envelope, loop: false });
  assert.deepEqual(slotCommands(1, snapshot(), edited), []);
});

test("mixer diff scales asymmetric pan and does not rewrite pattern bytes", () => {
  const { track, snapshot } = createSlot(5);
  const before = snapshot();
  track.set({ level: 100, pan: 32, mute: true });
  assert.deepEqual(slotCommands(4, snapshot(), before), [
    ["mixer", 4, { level: 10000 / 127, pan: 3200 / 63, mute: true }],
  ]);
  track.set({ level: 0, pan: -64, mute: false });
  assert.deepEqual(slotCommands(4, snapshot(), before), [
    ["mixer", 4, { level: 0, pan: -100, mute: false }],
  ]);
});

test("patterns encode local ticks, conditions, wrapped starts and lanes without mutation", () => {
  const { track, snapshot } = createSlot(3);
  const synth = track.instrument("synth");
  track.set({ length: 4, division: "8T" });
  const empty = snapshot();
  synth.step(0).note(64, {
    nudge: -0.1,
    duration: 3.5,
    velocity: 127,
    condition: { chance: 60 },
  });
  synth
    .step(1)
    .note(0, { duration: 1 / 96, condition: { pass: 3, of: 4 }, nudge: 0.1 });
  const notes = snapshot();
  assert.deepEqual(slotCommands(2, notes, empty), [
    [
      "pattern",
      2,
      {
        length: 4,
        division: 3,
        swing: 0,
        locks: new Uint8Array(),
        bytes: Uint8Array.of(
          118,
          1,
          80,
          1,
          64,
          127,
          0x46,
          1, // start 374, duration 336
          106,
          0,
          1,
          0,
          0,
          100,
          0xa2,
          1,
        ),
      },
    ],
  ]);
  assert.deepEqual(snapshot(), notes);
  synth.step(0).note(64, { nudge: -0.102 }); // Same native ticks.
  synth.step(127).note(60);
  assert.deepEqual(slotCommands(2, snapshot(), notes), []);
  track.set("length", 128);
  const revealed = slotCommands(2, snapshot(), notes)[0];
  assert.ok(revealed?.[0] === "pattern");
  assert.equal(revealed?.[2].bytes.length, 24);
  track.set("length", 4);
  track.set("division", "1/8");
  const redivided = slotCommands(2, snapshot(), notes)[0];
  assert.ok(redivided?.[0] === "pattern");
  assert.equal(redivided[2].division, 4);

  track.set("division", "8T");
  const drums = track.instrument("drums");
  assert.deepEqual(slotCommands(2, snapshot(), empty), [
    ["preset", 2, 158],
    ["sends", 2, [0, 0, 0]],
    [
      "pattern",
      2,
      {
        length: 4,
        division: 3,
        swing: 0,
        locks: new Uint8Array(),
        bytes: new Uint8Array(),
      },
    ],
  ]);
  drums.step(0).hit(42, { condition: "notFill" });
  drums.step(1).hit(36, { condition: "fill" });
  assert.deepEqual(slotCommands(2, snapshot(), notes), [
    ["preset", 2, 158],
    ["sends", 2, [0, 0, 0]],
    [
      "pattern",
      2,
      {
        length: 4,
        division: 3,
        swing: 0,
        locks: new Uint8Array(),
        bytes: Uint8Array.of(
          0,
          0,
          96,
          0,
          4,
          100,
          2,
          1,
          96,
          0,
          96,
          0,
          0,
          100,
          1,
          1,
        ),
      },
    ],
  ]);
});
