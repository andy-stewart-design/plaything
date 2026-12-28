import assert from "node:assert/strict";
import { test } from "node:test";
import { Score } from "@plaything/sloop/sloop3";
import factory from "../../assets/sloop3/factory.json" with { type: "json" };
import { playback } from "./support/player.ts";

test("public auditions match every factory ID and every kit lane in stereo", async (t) => {
  const { player, reference, compare } = await playback(t);
  // Put synths in the boot kit slot and kits in a synth slot.
  const synth = player.track(8).instrument("synth");
  for (const engine of factory.engines) {
    for (const preset of engine.presets) {
      const label = `${engine.name}/${preset.name}`;
      player.panic();
      synth.engine(engine.name, preset.name);
      const pitch = preset.name === "GM KIT" ? 36 : 60;
      synth.noteOn(pitch);
      reference.send(["panic"]);
      reference.send(["preset", 7, preset.id]);
      reference.send(["note", 7, pitch, 100]);
      assert.ok(await compare(label, 8192), label);
      synth.noteOff(pitch);
      reference.send(["note", 7, pitch, 0]);
      await compare(label, 1536);
    }
  }

  // Keep the expected GM mapping independent of the package's lane lookup.
  const pitches = [
    36, 35, 38, 39, 42, 46, 44, 37, 40, 43, 48, 49, 51, 70, 63, 56,
  ];
  const drums = player.track(1).instrument("drums");
  for (const kit of factory.kits) {
    drums.kit(kit.name);
    reference.send(["preset", 0, kit.id]);
    reference.send(["sends", 0, [0, 0, 0]]);
    for (const [lane, midi] of pitches.entries()) {
      const label = `${kit.name}/${midi}`;
      player.panic();
      drums.hit(midi, 110);
      reference.send(["panic"]);
      reference.send(["hit", 0, lane, 110]);
      assert.ok(await compare(label, 2048), label);
    }
  }
});

test("fractional sequencer gates match independently timed key presses across a wrap", async (t) => {
  const { player, reference, compare } = await playback(t);
  const score = new Score();
  score.set("bpm", 120);
  const track = score.track(1);
  track.set("length", 4);
  const synth = track.instrument("synth");
  synth.set("release", 0);
  const first = synth.step(0);
  first.note(60, { duration: 1.5, velocity: 99 });
  first.note(64, { nudge: 0.1, duration: 0.5, velocity: 101 });
  first.note(67, {
    nudge: -0.1,
    duration: 1 / 96,
    velocity: 87,
    condition: { pass: 1, of: 2 },
  });
  synth.step(4).note(74); // hidden, not a second downbeat
  player.apply(score);
  player.play();
  reference.send(["tempo", 120]);
  reference.send(["param", 0, 11, 0]);
  reference.send([
    "pattern",
    0,
    { length: 4, division: 2, bytes: new Uint8Array() },
  ]);
  reference.send(["transport", true]);
  // The reference has no events. At 120 BPM sixteenths advance by
  // 1141/65536 local ticks/frame. Each 64-frame block ends at an
  // exclusive integer tick; e.g. +10 ticks starts in block 9, not 8.
  // The -10 tick event lands at 374 and is skipped on the second pass.
  let block = 0;
  for (const [at, pitch, velocity] of [
    [0, 60, 99],
    [9, 64, 101],
    [52, 64, 0],
    [130, 60, 0],
    [336, 67, 87],
    [337, 67, 0],
    [345, 60, 99],
    [354, 64, 101],
    [397, 64, 0],
    [474, 60, 0],
  ] as const) {
    if (at > block)
      await compare(`blocks ${block}–${at - 1}`, (at - block) * 64);
    reference.send(["note", 0, pitch, velocity]);
    block = at;
  }
  await compare("second wrap", (689 - block) * 64);
});

test("two kit clocks, conditional hits and a role switch keep the other slots running", async (t) => {
  const { player, reference, compare } = await playback(t);
  const score = new Score();
  score.set("bpm", 120);
  const a = score.track(1);
  a.set({ length: 3, division: "1/16", pan: -64 });
  const kit = a.instrument("drums");
  kit.step(0).hit(36, { condition: "notFill" });
  kit.step(0).hit(38, { condition: "fill", velocity: 88 });
  const b = score.track(8);
  b.set({ length: 5, division: "1/8", pan: 63 });
  b.instrument("drums").step(1).hit(42, { nudge: 0.25, velocity: 73 });
  player.apply(score);
  player.play();
  player.track(3).instrument("synth").noteOn(58);
  reference.send(["tempo", 120]);
  reference.send(["preset", 0, 158]);
  reference.send(["sends", 0, [0, 0, 0]]);
  for (const [index, length, division, pan] of [
    [0, 3, 2, -100],
    [7, 5, 4, 100],
  ] as const) {
    reference.send(["mixer", index, { level: 8900 / 127, pan, mute: false }]);
    reference.send([
      "pattern",
      index,
      { length, division, bytes: new Uint8Array() },
    ]);
  }
  reference.send(["transport", true]);
  reference.send(["note", 2, 58, 100]);
  reference.send(["hit", 0, 0, 100]);
  // On the eighth-note clock the event is at local tick 120. The first
  // block with an exclusive upper bound of 121 (242 global ticks) is 217.
  await compare("notFill", 217 * 64);
  player.set("fill", true);
  reference.send(["hit", 7, 4, 73]);
  await compare("delayed pad", 42 * 64);
  reference.send(["hit", 0, 2, 88]);
  await compare("fill at the next three-step loop", 120 * 64);
  b.instrument("synth");
  player.apply(score);
  reference.send(["preset", 7, 194]);
  await compare("new synth, no old hits or phase reset", 138 * 64);
  assert.equal(reference.positions()[7], 3);
  player.track(8).instrument("synth").noteOn(60, 110);
  reference.send(["note", 7, 60, 110]);
  reference.send(["hit", 0, 2, 88]);
  await compare("held keys and independent kit", 128 * 64);
});

test("a full eight-slot score matches native records across all ten divisions", async (t) => {
  const { player, reference, compare } = await playback(t);
  const score = new Score();
  const clocks = [
    "1/32",
    "16T",
    "1/16",
    "8T",
    "1/8",
    "4T",
    "1/4",
    "1/2",
    "1 bar",
    "2 bars",
  ] as const;
  score.set("bpm", 123);
  reference.send(["tempo", 123]);
  // Independent native records: one pitch, half-step gates, every third
  // onset wrapped/early, a fill on step 1 and a seeded 60% chance elsewhere.
  const bytes = new Uint8Array(128 * 8);
  for (let j = 0; j < 128; j++) {
    const tick = (96 * j + 10 * ((j % 3) - 1) + 12288) % 12288;
    const condition = j === 1 ? 1 : j % 3 ? 0x46 : 0;
    bytes.set([tick & 255, tick >> 8, 48, 0, 60, 100, condition, 1], 8 * j);
  }
  for (let i = 0; i < 8; i++) {
    const track = score.track(i + 1);
    track.set({ length: 128, division: clocks[i]!, level: 20 });
    const synth = track.instrument("synth");
    for (let j = 0; j < 128; j++) {
      synth.step(j).note(60, {
        duration: 0.5,
        nudge: ((j % 3) - 1) * 0.1,
        condition: j === 1 ? "fill" : j % 3 ? { chance: 60 } : "always",
      });
    }
    if (i === 7) reference.send(["preset", 7, 194]);
    reference.send(["mixer", i, { level: 2000 / 127, pan: 0, mute: false }]);
    reference.send(["pattern", i, { length: 128, division: i, bytes }]);
  }
  player.apply(score);
  player.play();
  reference.send(["transport", true]);
  assert.ok(await compare("1,024 events", 44100));
  player.set("fill", true);
  reference.send(["fill", true]);
  for (let i = 0; i < 8; i++) {
    score.track(i + 1).set("division", clocks[i + 2]!);
    reference.send(["pattern", i, { length: 128, division: i + 2, bytes }]);
  }
  player.apply(score);
  assert.ok(await compare("running division changes", 44100));
});

test("copied scores keep staggered Jacquard motion, live voices and effect tails continuous", async (t) => {
  const { player, reference, compare } = await playback(t);
  const score = new Score();
  const track = score.track(4);
  const keys = track.instrument("synth");
  track.set("sends", { reverb: 12 });
  keys.engine("jacquard", "Vowel Pad");
  keys.set({
    scan: 40, // Explicitly clear the preset LFO, even at the static knob value.
    bend: {
      type: "lfo",
      wave: "saw",
      range: [103, 15],
      mode: "note",
      bars: 0.25,
      phase: 0.25,
    },
    ripple: {
      type: "lfo",
      wave: "triangle",
      range: [0, 90],
      mode: "transport",
      hz: 2,
    },
    cutoff: {
      type: "envelope",
      range: [100, 32],
      attack: 0.1,
      decay: 0.2,
      sustain: 0.5,
      release: 0.4,
    },
    resonance: {
      type: "lfo",
      wave: "sine",
      range: [5, 45],
      mode: "free",
      bars: 2,
    },
    filter: 2,
    attack: 0,
  });
  track.set({ sends: { chorus: 17, delay: 26 }, level: 100, pan: -32 });
  keys.step(0).lock("reverb", 90);
  player.set({ master: 1, fill: true });
  player.apply(score);
  const live = player.track(4).instrument("synth");
  live.noteOn(64, 101);

  reference.send(["master", 1]);
  reference.send(["preset", 3, 196]);
  reference.send(["param", 3, 1, 40]);
  reference.send(["lfo", 3, 2, [3, 103, 15, 0.25, 3, 0.25]]);
  reference.send(["lfo", 3, 3, [2, 0, 90, -2, 1, 0]]);
  reference.send(["modulate", 3, 4, [5, 100, 32, 0, 0.1, 0.2, 0.5, 0.4, 0]]);
  reference.send(["lfo", 3, 5, [1, 5, 45, 2, 2, 0]]);
  reference.send(["param", 3, 6, 2]);
  reference.send(["param", 3, 8, 0]);
  reference.send(["sends", 3, [17, 26, 12]]);
  reference.send([
    "pattern",
    3,
    {
      length: 16,
      division: 2,
      locks: Uint8Array.of(0, 52, 90), // Step 0: temporary reverb level.
      bytes: new Uint8Array(),
    },
  ]);
  reference.send(["mixer", 3, { level: 10000 / 127, pan: -50, mute: false }]);
  reference.send(["note", 3, 64, 101]);
  assert.ok(await compare("first voice", 8371));
  player.play();
  live.noteOn(67, 87);
  reference.send(["transport", true]);
  reference.send(["note", 3, 67, 87]);
  assert.ok(await compare("second voice under reverb lock", 5219));
  assert.deepEqual(player.track(4).get("sends"), {
    chorus: 17,
    delay: 26,
    reverb: 12,
  });
  assert.deepEqual(player.track(4).sendOverrides, {
    chorus: 17,
    delay: 26,
    reverb: 12,
  });
  const copy = new Score();
  copy.replace(score);
  player.apply(copy);
  assert.ok(await compare("no-op apply and lock expiry", 10451));
  copy.track(4).set({ sends: { reverb: null } });
  player.apply(copy);
  reference.send(["sends", 3, [17, 26, 40]]);
  assert.deepEqual(player.track(4).sendOverrides, { chorus: 17, delay: 26 });
  live.noteOff(64);
  player.set("bpm", 157);
  reference.send(["note", 3, 64, 0]);
  reference.send(["tempo", 157]);
  await compare("release and tempo change", 10031);
  player.stop();
  live.noteOff(67);
  reference.send(["transport", false]);
  reference.send(["note", 3, 67, 0]);
  assert.ok(await compare("stopped tails", 22050));
});
