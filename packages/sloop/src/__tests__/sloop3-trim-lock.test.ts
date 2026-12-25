import assert from "node:assert/strict";
import { test } from "node:test";
import { Score } from "@plaything/sloop/sloop3";
import { queuedPlayer } from "./support/player.ts";

test("a rest-step trim lock changes a held voice, then restores its assigned trim", async (t) => {
  const captures = new Map<string, Float32Array[]>();
  for (const [label, trim, lock] of [
    ["locked", -8, true],
    ["base reference", -8, false],
    ["attenuated reference", -32, false],
  ] as const) {
    await t.test(label, async (t) => {
      const { player, render, dsp } = await queuedPlayer(t);
      const score = new Score();
      score.set("bpm", 240);
      const track = score.track(1);
      const synth = track.instrument("synth");
      synth.engine("jacquard", "Vowel Pad");
      track.set({ level: 25, sends: { chorus: 0, delay: 0, reverb: 0 } });
      synth.set({ attack: 0, trim });
      synth.step(0).note(48, { duration: 3 });
      if (lock) synth.step(1).lock("trim", -32);
      player.apply(score);
      player.play();
      captures.set(label, await render(7680));
      assert.equal(dsp.voices, 1);
    });
  }

  // Compare inside each step, away from the native blocks crossing the edges.
  for (const [reference, start, end] of [
    ["base reference", 512, 2560],
    ["attenuated reference", 3008, 5504],
    ["base reference", 5632, 7680],
  ] as const) {
    for (const [i, channel] of captures.get("locked")!.entries()) {
      const actual = channel.subarray(start, end);
      const expected = captures.get(reference)![i]!.subarray(start, end);
      assert.ok(expected.some(Boolean));
      assert.equal(
        actual.findIndex((sample, j) => sample !== expected[j]),
        -1,
        `channel ${i}, frames ${start}–${end} should match ${reference}`,
      );
    }
  }
});
