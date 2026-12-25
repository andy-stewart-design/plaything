import assert from "node:assert/strict";
import { test } from "node:test";
import { Score } from "@plaything/sloop/sloop3";
import { playback, queuedPlayer } from "./support/player.ts";

type Stereo = Float32Array[];
const beforeBar = 44032; // Start of the native crossing block at 240 BPM.
const dry = { chorus: 0, delay: 0, reverb: 0 };

function match(actual: Stereo, expected: Stereo, label: string) {
  for (const [i, channel] of actual.entries()) {
    assert.equal(channel.length, expected[i]!.length, label);
    assert.equal(
      channel.findIndex((sample, j) => sample !== expected[i]![j]),
      -1,
      `${label}: first different frame on channel ${i}`,
    );
  }
}

function differs(actual: Stereo, control: Stereo, label: string) {
  for (const [i, channel] of actual.entries()) {
    assert.ok(
      channel.some((sample, j) => sample !== control[i]![j]),
      `${label}: channel ${i}`,
    );
  }
}

function monoProbe() {
  const score = new Score();
  score.set("bpm", 240);
  const track = score.track(1);
  const synth = track.instrument("synth");
  // Real mono preset with no preset glide. Two brief oscillator probes,
  // with no effects or backing tracks.
  synth.engine("analog", "Mono Bass");
  synth.set({ cutoff: 110, sustain: 100, release: 0 });
  track.set({ length: 32, pan: -16, sends: dry });
  return { score, synth };
}

test("a sounding mono slide reaches the new target across a queued bar swap", async (t) => {
  const captures = new Map<string, Stereo>();
  for (const run of ["swap", "uninterrupted", "old target", "plain overlap"]) {
    await t.test(run, async (t) => {
      const { player, render, acknowledge, replies, dsp } =
        await queuedPlayer(t);
      const { score, synth } = monoProbe();
      const slide = run !== "plain overlap";
      // The plain control has exactly the same source gate as the slide
      // (one step to the target plus 12 ticks of overlap), but no glide.
      synth.step(15).note(48, { slide, duration: slide ? 0.25 : 1.125 });
      synth.step(16).note(run === "swap" || run === "old target" ? 51 : 63, {
        duration: 0.5,
      });
      player.apply(score);
      player.play();
      if (run === "swap") {
        synth.step(15).clear();
        synth.step(16).clear();
        synth.step(16).note(63, { duration: 0.5 });
        player.apply(score, { quantize: "bar" });
      }
      const source = await render(beforeBar);
      assert.ok(
        source.every((channel) => channel.subarray(-512).some(Boolean)),
      );
      assert.equal(dsp.voices, 1);
      assert.deepEqual(replies, []);
      const target = await render(2048);
      if (run === "swap") {
        assert.deepEqual(replies, [{ applied: 1 }]);
        acknowledge();
        assert.equal(player.queued, false);
        assert.equal(
          player.track(1).instrument("synth").step(16).read(51),
          undefined,
        );
      }
      assert.ok(target.every((channel) => channel.some(Boolean)));
      captures.set(run, target);
    });
  }
  match(
    captures.get("swap")!,
    captures.get("uninterrupted")!,
    "new pitch glides like the uninterrupted reference",
  );
  differs(
    captures.get("swap")!,
    captures.get("old target")!,
    "the outgoing target did not play",
  );
  differs(
    captures.get("swap")!,
    captures.get("plain overlap")!,
    "overlap without slide is audible as a different transition",
  );
});

test("a displaced mono voice cannot regain discarded slide intent", async (t) => {
  const targets: Stereo[] = [];
  for (const slide of [false, true]) {
    await t.test(slide ? "displaced slide" : "plain gate", async (t) => {
      const { player, render } = await queuedPlayer(t);
      const { score, synth } = monoProbe();
      synth.step(0).note(48, { slide, duration: 1.125 });
      synth.step(1).note(63, { duration: 0.5 });
      player.apply(score);
      player.play();
      const live = player.track(1).instrument("synth");
      await render(640);
      live.noteOn(72);
      await render(640);
      live.noteOff(72);
      targets.push(await render(3008));
    });
  }
  match(targets[1]!, targets[0]!, "restored note has no slide intent");
});

test("neither a skipped source nor a preceding event in the incoming pattern supplies a slide", async (t) => {
  const captures: (readonly [Stereo, Stereo])[] = [];
  for (const slide of [false, true]) {
    await t.test(
      slide ? "phantom slide flags" : "no slide flags",
      async (t) => {
        const { player, render, replies, dsp } = await queuedPlayer(t);
        const { score, synth } = monoProbe();
        synth.step(14).note(48, { duration: 3 });
        synth.step(15).note(48, { condition: "fill", slide }); // Never played.
        synth.step(16).note(51, { duration: 0.5 });
        player.apply(score);
        player.play();
        synth.step(14).clear();
        // The incoming preceding event matches the actual sounding pitch,
        // but it was never triggered by the incoming pattern.
        synth.step(15).note(48, { condition: "always", slide });
        synth.step(16).clear();
        synth.step(16).note(63, { duration: 0.5 });
        player.apply(score, { quantize: "bar" });
        const source = await render(beforeBar);
        assert.equal(dsp.voices, 1);
        assert.ok(
          source.every((channel) => channel.subarray(-512).some(Boolean)),
        );
        const target = await render(2048);
        assert.deepEqual(replies, [{ applied: 1 }]);
        assert.ok(target.every((channel) => channel.some(Boolean)));
        captures.push([source, target] as const);
      },
    );
  }
  assert.equal(captures.length, 2);
  match(captures[1]![0], captures[0]![0], "skipped source");
  match(
    captures[1]![1],
    captures[0]![1],
    "no phantom glide on the swapped target",
  );
});

test("a rest lock overrides a Jacquard note LFO and releases to its elapsed phase", async (t) => {
  const captures = new Map<string, Stereo>();
  for (const run of ["moving", "phase reference", "held high", "no lock"]) {
    await t.test(run, async (t) => {
      const { player, render } = await queuedPlayer(t);
      const score = new Score();
      score.set("bpm", 240);
      const track = score.track(1);
      const synth = track.instrument("synth");
      synth.engine("jacquard", "Vowel Pad");
      track.set({ pan: 16, sends: dry });
      synth.set({
        attack: 0,
        scan:
          run === "moving"
            ? {
                type: "lfo",
                wave: "square",
                range: [10, 110],
                hz: 5,
                mode: "note",
              }
            : 110,
      });
      synth.step(0).note(48, { duration: 3 });
      if (run !== "no lock") synth.step(1).lock("scan", 55);
      // The lock covers 62.5–125 ms. A square LFO flips at 100 ms,
      // so it should already be low at release, not restart high.
      if (run === "phase reference") synth.step(2).lock("scan", 10);
      player.apply(score);
      player.play();
      captures.set(run, await render(7680)); // End at 174 ms, before the next step/edge.
    });
  }
  const moving = captures.get("moving")!;
  const slice = (pcm: Stereo, from: number, to?: number) =>
    pcm.map((channel) => channel.subarray(from, to));
  assert.ok(moving.every((channel) => channel.some(Boolean)));
  match(
    moving,
    captures.get("phase reference")!,
    "static high, locked middle, elapsed low",
  );
  differs(
    slice(moving, 3008, 5504),
    slice(captures.get("no lock")!, 3008, 5504),
    "middle value overrides high scan",
  );
  differs(
    slice(moving, 5568),
    slice(captures.get("held high")!, 5568),
    "resumed low scan differs from the previous high phase",
  );
});

test("a locked envelope advances through note-off and resumes in release", async (t) => {
  const captures = new Map<string, Stereo>();
  for (const run of ["locked attack", "instant attack", "held high"]) {
    await t.test(run, async (t) => {
      const { player, render } = await queuedPlayer(t);
      const score = new Score();
      score.set("bpm", 240);
      const track = score.track(1);
      const synth = track.instrument("synth");
      synth.engine("jacquard", "Vowel Pad");
      track.set("sends", dry);
      // The lock hides the attack. At note-off (93.75 ms) it has reached
      // full sustain, so its release must match the instant-attack reference.
      synth.set({
        attack: 0,
        release: 110,
        scan:
          run === "held high"
            ? 110
            : {
                type: "envelope",
                range: [10, 110],
                attack: run === "locked attack" ? 0.05 : 0,
                decay: 0,
                sustain: 1,
                release: 0.25,
              },
      });
      synth.step(0).note(48, { duration: 1.5 });
      if (run === "locked attack") synth.step(0).lock("scan", 110);
      // Mask the first part of release on both paths, until 125 ms.
      synth.step(1).lock("scan", 110);
      player.apply(score);
      player.play();
      captures.set(run, await render(8192));
    });
  }
  match(
    captures.get("locked attack")!,
    captures.get("instant attack")!,
    "release value and age",
  );
  differs(
    captures.get("locked attack")!,
    captures.get("held high")!,
    "unlock reveals release",
  );
});

test("kit ratchets follow combined swing, with each repeat matching a timed hit", async (t) => {
  const { player, reference, compare } = await playback(t);
  const score = new Score();
  score.set({ bpm: 120, swing: 50 });
  const track = score.track(8);
  track.set("swing", 25);
  track.instrument("drums").step(1).hit(42, { velocity: 96, ratchet: 3 });
  player.apply(score);
  player.play();
  reference.send(["tempo", 120]);
  reference.send(["transport", true]);
  // 75% swing adds 36 ticks to the odd step, leaving 60 ticks.
  // A 3-way roll is 20 ticks apart and loses 1/8 velocity per hit.
  // At 120 BPM each 64-frame render advances 64 * 1141/65536 ticks;
  // tick inclusion uses the exclusive integer upper bound.
  let block = 0;
  for (const [tick, velocity] of [
    [132, 96],
    [152, 84],
    [172, 72],
  ] as const) {
    const at = Math.ceil(((tick + 1) * 65536) / (64 * 1141)) - 1;
    const audible = await compare(`before tick ${tick}`, (at - block) * 64);
    assert.equal(audible, block !== 0);
    reference.send(["hit", 7, 4, velocity]);
    block = at;
  }
  assert.ok(await compare("last hit", 2048));
});

test("kit accent plays a quiet trigger at full velocity", async (t) => {
  const peaks = new Map<string, number[]>();
  for (const [label, velocity, accent] of [
    ["quiet", 32, false],
    ["full", 127, false],
    ["accented", 32, true],
  ] as const) {
    await t.test(label, async (t) => {
      const { player, render } = await queuedPlayer(t);
      const score = new Score();
      const track = score.track(8);
      track.set({ level: 25, pan: -16, sends: dry });
      track.instrument("drums").step(0).hit(42, { velocity, accent });
      player.apply(score);
      player.play();
      peaks.set(
        label,
        (await render(2048)).map((channel) =>
          channel.reduce((peak, sample) => Math.max(peak, Math.abs(sample)), 0),
        ),
      );
    });
  }
  for (const [i, peak] of peaks.get("accented")!.entries()) {
    assert.ok(peaks.get("quiet")![i]! > 0);
    assert.ok(peaks.get("full")![i]! > peaks.get("quiet")![i]!);
    assert.equal(peak, peaks.get("full")![i]!, `accent on channel ${i}`);
  }
});
