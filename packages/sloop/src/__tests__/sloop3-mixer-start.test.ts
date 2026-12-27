import assert from "node:assert/strict";
import { test } from "node:test";
import { Score } from "@plaything/sloop/sloop3";
import { queuedPlayer } from "./support/player.ts";

const onset = 512; // Entirely within step zero at 240 BPM.
const settle = 44160; // About one second, aligned to native blocks.
const beforeBar = 44032; // Start of the native crossing block at 240 BPM.
const bar = { quantize: "bar" } as const;

function probe(kind: "synth" | "drums", level = 70, lock?: number) {
  const score = new Score();
  score.set("bpm", 240);
  const track = score.track(1);
  track.set({ level, sends: { chorus: 0, delay: 0, reverb: 0 } });
  if (kind === "synth") {
    const synth = track.instrument("synth");
    synth.engine("analog", "Mono Bass");
    synth.set({ attack: 0, cutoff: 110, release: 0 });
    synth.step(0).note(48);
    if (lock !== undefined) synth.step(0).lock("level", lock);
  } else {
    const drums = track.instrument("drums");
    drums.kit("909");
    drums.step(0).hit(42);
    if (lock !== undefined) drums.step(0).lock("level", lock);
  }
  return score;
}

function audible(pcm: Float32Array[]) {
  return pcm.some((channel) => channel.some(Boolean));
}

for (const kind of ["synth", "drums"] as const) {
  for (const mode of ["cold", "restart", "zero lock"] as const) {
    test(`${kind}: zero effective level on ${mode} is silent without suppressing step zero`, async (t) => {
      const { player, render, dsp } = await queuedPlayer(t);
      if (mode === "restart") {
        player.apply(probe(kind));
        player.play();
        assert.ok(audible(await render(onset)), "warm onset was audible");
        player.stop();
        await render(settle);
        assert.equal(dsp.voices, 0);
        assert.equal(audible(await render(onset)), false);
      }
      player.apply(mode === "zero lock" ? probe(kind, 70, 0) : probe(kind, 0));
      player.play();
      const pcm = await render(onset);
      assert.equal(dsp.positions()[0], 0);
      assert.equal(dsp.voices, 1, "step-zero event still triggered");
      assert.equal(audible(pcm), false, "no leak from the old strip level");
    });
  }

  test(`${kind}: a step-zero level lock opens a silent strip without a fade-in`, async (t) => {
    const locked = await queuedPlayer(t);
    locked.player.apply(probe(kind, 0));
    await locked.render(settle);
    locked.player.apply(probe(kind, 0, 70));
    locked.player.play();
    const actual = await locked.render(onset);

    const reference = await queuedPlayer(t);
    reference.player.apply(probe(kind));
    await reference.render(settle);
    reference.player.play();
    const expected = await reference.render(onset);
    assert.ok(audible(expected));
    for (const [i, channel] of actual.entries()) {
      assert.equal(
        channel.findIndex((sample, frame) => sample !== expected[i]![frame]),
        -1,
        `locked onset matches the unattenuated onset on channel ${i}`,
      );
    }
  });
}

for (const action of ["stop", "panic"] as const) {
  test(`${action} promotes queued zero before an immediate Play`, async (t) => {
    const { player, render, dsp, acknowledge } = await queuedPlayer(t);
    player.apply(probe("drums"));
    player.play();
    assert.ok(audible(await render(onset)));
    await render(beforeBar - onset);
    assert.equal(dsp.voices, 0);
    player.apply(probe("drums", 0), bar);
    assert.equal(player.queued, true);
    player[action]();
    player.play(); // No intervening render to move the strip level.
    const pcm = await render(onset);
    acknowledge();
    assert.equal(player.queued, false);
    assert.equal(player.track(1).get("level"), 0);
    assert.equal(dsp.positions()[0], 0);
    assert.equal(dsp.voices, 1);
    assert.equal(audible(pcm), false);
  });
}

for (const quantize of ["immediate", "bar"] as const) {
  test(`continuous ${quantize} apply still smooths the strip level at the next onset`, async (t) => {
    const { player, render, dsp, acknowledge } = await queuedPlayer(t);
    player.apply(probe("drums"));
    player.play();
    assert.ok(audible(await render(onset)));
    await render(beforeBar - onset);
    assert.equal(dsp.voices, 0);
    player.apply(probe("drums", 0), quantize === "bar" ? bar : undefined);
    const pcm = await render(onset);
    acknowledge();
    assert.equal(player.track(1).get("level"), 0);
    assert.equal(dsp.positions()[0], 0);
    assert.equal(dsp.voices, 1);
    assert.ok(audible(pcm), "the level ramp is still audible on the downbeat");
    await render(beforeBar - onset);
    assert.equal(
      audible(await render(onset)),
      false,
      "the next downbeat is silent",
    );
  });
}
