import assert from "node:assert/strict";
import { test } from "node:test";
import { Score } from "@plaything/sloop/sloop3";
import { Renderer } from "../../assets/sloop3/worklet.mjs";
import { queuedPlayer } from "./support/player.ts";

const bar = { quantize: "bar" } as const;
// At 240 BPM the first native block crossing the bar starts at frame 44032.
const beforeBar = 44032;

test("queue copies a complete score, leaves editing live, and switches handles only on acknowledgement", async (t) => {
  const { player, dsp, render, replies, acknowledge } = await queuedPlayer(t);
  player.set({ bpm: 240, master: 0.7, fill: true });
  const track = player.track(1);
  const old = track.instrument("synth");
  const retained = player.track(2).instrument("synth");
  const step = retained.step(127);
  // These slots have identical resolved sends across the swap, but not ownership.
  const release = player.track(3);
  const acquire = player.track(4);
  release.set("sends", { reverb: 0 });
  const score = new Score();
  score.set("bpm", 97);
  score.track(1).instrument("drums").kit("909");
  score.track(1).instrument("drums").step(1).hit(36);
  score.track(1).set({ length: 5, pan: 30, sends: { delay: 33 } });
  const sound = score.track(2).instrument("synth");
  sound.engine("Jacquard", "Vowel Pad");
  sound.step(127).note(60, { duration: 2.5 });
  score.track(2).set("length", 7);
  score.track(4).set("sends", { reverb: 0 });
  score.track(8).instrument("synth");
  const changes: boolean[] = [];
  player.play();
  player.addEventListener("change", () => changes.push(player.queued));
  player.apply(score, bar);
  assert.deepEqual(changes, [true]);
  score.set("bpm", 180);
  sound.set("scan", 0);
  score.track(1).clear();
  score.track(1).set("sends", { delay: 88 });
  score.track(4).set("sends", null);
  score.track(2).clear();
  assert.throws(() => Reflect.apply(player.apply, player, [score, "bar"]));
  assert.throws(() =>
    Reflect.apply(player.apply, player, [score, { quantize: "beat" }]),
  );
  assert.throws(() => Reflect.apply(player.apply, player, [{}, bar]));
  assert.equal(player.get("bpm"), 240);
  assert.equal(track.instrument(), old);
  player.track(2).set({ mute: true, sends: { reverb: 100 } });
  player.track(6).instrument("drums").kit("909");
  await render(beforeBar - 1);
  assert.deepEqual(replies, []);
  await render(1);
  assert.deepEqual(replies, []);
  await render(192);
  assert.deepEqual(replies, [{ applied: 1 }]);
  assert.equal(dsp.voices, 1);
  assert.deepEqual(dsp.positions(), [1, 2, 0, 0, 0, 0, 0, 0]);
  assert.equal(player.queued, true);
  assert.equal(track.instrument(), old);
  assert.deepEqual(release.sendOverrides, { reverb: 0 });
  assert.deepEqual(acquire.sendOverrides, {});
  acknowledge();
  assert.equal(changes.at(-1), false);
  assert.equal(player.queued, false);
  assert.equal(player.playing, true);
  assert.deepEqual(player.get(), {
    bpm: 97,
    swing: 0,
    master: 0.7,
    fill: true,
  });
  assert.equal(player.track(1), track);
  assert.throws(() => old.noteOn(60), /reassigned/);
  assert.equal(track.instrument("drums").kitName, "909");
  assert.equal(track.get("pan"), 30);
  assert.equal(track.get("sends").delay, 33);
  assert.deepEqual(track.sendOverrides, { delay: 33 });
  assert.equal(track.events.length, 1);
  assert.equal(player.track(2).instrument(), retained);
  assert.equal(step.read(60)?.duration, 2.5);
  assert.equal(player.track(2).get("mute"), false);
  assert.equal(player.track(2).get("sends").reverb, 40);
  assert.equal(typeof retained.get("scan"), "object");
  assert.equal(player.track(6).instrument().kind, "synth");
  assert.equal(player.track(8).instrument().kind, "synth");
  assert.deepEqual(player.track(2).sendOverrides, {});
  assert.deepEqual(release.sendOverrides, {});
  assert.deepEqual(acquire.sendOverrides, { reverb: 0 });
  release.instrument("synth").engine("jacquard", "Vowel Pad");
  acquire.instrument("synth").engine("jacquard", "Vowel Pad");
  assert.equal(release.get("sends").reverb, 40);
  assert.equal(acquire.get("sends").reverb, 0);
});

test("latest success wins, including when the first acknowledgement trails the next queue", async (t) => {
  const { player, render, replies, acknowledge, dsp } = await queuedPlayer(t);
  player.set("bpm", 240);
  player.play();
  const score = new Score();
  score.set("bpm", 240);
  const track = score.track(1);
  track.set("length", 5);
  player.apply(score, bar);
  track.set("length", 7);
  player.apply(score, bar);
  await render(beforeBar + 64);
  assert.deepEqual(replies, [{ discarded: 1 }, { applied: 2 }]);
  assert.equal(dsp.positions()[0], 2);
  track.set("length", 12);
  player.apply(score, bar);
  await render(128);
  acknowledge();
  assert.equal(player.queued, true);
  assert.equal(player.track(1).get("length"), 7);
  await render(44100);
  assert.deepEqual(replies, [{ applied: 3 }]);
  assert.equal(dsp.positions()[0], 8);
  acknowledge();
  assert.equal(player.queued, false);
  assert.equal(player.track(1).get("length"), 12);
});

test("stale edits cannot overwrite the new pattern, but master, fill and live releases survive", async (t) => {
  const { player, render, dsp, acknowledge } = await queuedPlayer(t);
  player.set("bpm", 240);
  const synth = player.track(1).instrument("synth");
  synth.set("release", 0);
  synth.noteOn(65);
  player.play();
  const score = new Score();
  score.set("bpm", 240);
  score.track(1).instrument("synth").set("release", 0);
  score.track(2).set("length", 7);
  player.apply(score, bar);
  await render(beforeBar + 64);
  assert.equal(dsp.voices, 1);
  player.set({ bpm: 40, master: 0.25, fill: true });
  player.track(2).set("length", 3);
  synth.noteOn(61);
  synth.noteOff(65);
  await render(1024);
  assert.equal(dsp.voices, 0);
  assert.equal(dsp.positions()[1], 2);
  acknowledge();
  assert.deepEqual(player.get(), {
    bpm: 240,
    swing: 0,
    master: 0.25,
    fill: true,
  });
  player.track(2).set("length", 4);
  synth.noteOn(64);
  await render(128);
  assert.equal(dsp.positions()[1], 0);
  assert.equal(dsp.voices, 1);
});

test("immediate apply cancels before or after the crossing, even for a locally identical score", async (t) => {
  const { player, render, dsp, replies, acknowledge } = await queuedPlayer(t);
  const original = new Score();
  original.set("bpm", 240);
  const next = new Score();
  next.set("bpm", 240);
  next.track(1).set("length", 7);
  next.track(1).instrument("drums").step(2).hit(36);
  player.apply(original, bar);
  assert.equal(player.queued, false);
  assert.equal(player.playing, false);
  for (const crossed of [false, true]) {
    player.play();
    player.apply(next, bar);
    if (crossed) await render(beforeBar + 192);
    player.apply(original);
    assert.equal(player.queued, false);
    await render(crossed ? 128 : beforeBar + 192);
    assert.equal(dsp.positions()[0], 0);
    assert.equal(dsp.voices, 0);
    assert.ok(replies.length >= 2);
    acknowledge();
    assert.equal(player.track(1).instrument().kind, "synth");
    assert.equal(player.get("bpm"), 240);
    player.panic();
  }
});

test("a held Jacquard voice and a gate outlive replacement, including a new division and restored factory modulation", async (t) => {
  const { player, render, dsp, acknowledge, module } = await queuedPlayer(t);
  const score = new Score();
  score.set("bpm", 240);
  const track = score.track(1);
  const synth = track.instrument("synth");
  synth.engine("jacquard", "Vowel Pad");
  synth.set({
    attack: 0,
    bend: {
      type: "lfo",
      wave: "saw",
      range: [90, 10],
      hz: 1.5,
      mode: "note",
      phase: 0.25,
    },
  });
  track.set("length", 32);
  synth.step(15).note(60, { duration: 3 });
  player.apply(score);
  player.play();
  const live = player.track(1).instrument("synth");
  live.noteOn(67, 88);
  // Independent reference runs the old sequence through its release,
  // without a score swap. Only the temporary controls are restored.
  const reference = new Renderer(module, 44100);
  reference.send(["tempo", 240]);
  reference.send(["preset", 0, 196]);
  reference.send(["param", 0, 8, 0]);
  reference.send(["lfo", 0, 2, [3, 90, 10, -1.5, 3, 0.25]]);
  reference.send(["mixer", 0, { level: 8900 / 127, pan: 0, mute: false }]);
  reference.send([
    "pattern",
    0,
    {
      length: 32,
      division: 2,
      bytes: Uint8Array.of(160, 5, 32, 1, 60, 100, 0, 1),
    },
  ]);
  reference.send(["transport", true]);
  reference.send(["note", 0, 67, 88]);
  async function match(frames: number) {
    const actual = await render(frames);
    const left = new Float32Array(frames),
      right = new Float32Array(frames);
    reference.render(left, right);
    for (const [i, expected] of [left, right].entries())
      assert.equal(
        actual[i]!.findIndex((x, j) => x !== expected[j]),
        -1,
        `first difference on channel ${i}`,
      );
    assert.ok(left.some(Boolean));
  }
  await match(4000);
  track.clear();
  track.set({ length: 5, division: "2 bars" });
  player.apply(score, bar);
  live.set("scan", 40);
  player.track(1).set("sends", { delay: 60 });
  reference.send(["param", 0, 1, 40]);
  reference.send(["sends", 0, [0, 60, 40]]);
  await match(beforeBar - 4000);
  assert.equal(dsp.voices, 2);
  reference.send(["lfo", 0, 1, [1, 0, 92, -0.1956, 2, 0]]);
  reference.send(["sends", 0, [0, 0, 40]]);
  await match(12000);
  acknowledge();
  assert.equal(player.track(1).events.length, 0);
  assert.equal(player.track(1).get("division"), "2 bars");
  assert.equal(typeof live.get("scan"), "object");
  live.noteOff(67);
  reference.send(["note", 0, 67, 0]);
  await match(18000);
});

test("Stop and Panic promote the latest score once without auto-playing", async (t) => {
  const { player, render, dsp, acknowledge } = await queuedPlayer(t);
  for (const action of ["stop", "panic"] as const) {
    player.apply(new Score());
    player.play();
    player.track(3).instrument("synth").noteOn(60);
    const next = new Score();
    player.apply(next, bar);
    next.set("bpm", 123);
    next.track(1).instrument("drums").step(0).hit(42);
    player.apply(next, bar);
    player[action]();
    assert.equal(player.queued, false);
    assert.equal(player.playing, false);
    assert.equal(player.get("bpm"), 123);
    player.set("bpm", 127);
    await render(1024);
    assert.equal(dsp.voices, action === "stop" ? 1 : 0);
    assert.deepEqual(dsp.positions(), Array(8).fill(-1));
    acknowledge();
    assert.equal(player.get("bpm"), 127);
    player.panic();
    player.play();
    await render(256);
    assert.equal(dsp.voices, 1);
    player.panic();
  }
});
