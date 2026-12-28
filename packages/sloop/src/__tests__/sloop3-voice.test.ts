import assert from "node:assert/strict";
import { test } from "node:test";
import { Score, type VoiceSettings } from "@plaything/sloop/sloop3";
import type { Command } from "../sloop3/commands.ts";
import { open } from "./support/player.ts";

const init: VoiceSettings = {
  mode: "poly",
  voices: 8,
  glide: 0,
  glideMode: "rate",
  notePriority: "last",
  unisonDetune: 40,
};
const acid: VoiceSettings = {
  ...init,
  mode: "mono",
  glide: 34,
  glideMode: "time",
};
const edited: VoiceSettings = {
  mode: "unison",
  voices: 32,
  glide: 127,
  glideMode: "time",
  notePriority: "high",
  unisonDetune: 0,
};
const editedWire = [3, 32, 127, 1, 2, 0];

test("voice settings are detached, separately described, and validated atomically", () => {
  const score = new Score();
  const synth = score.track(1).instrument("synth");
  const voice = synth.voice;
  assert.deepEqual(voice.get(), init);
  assert.equal(Object.getPrototypeOf(voice.get()), Object.prototype);
  assert.equal("voice" in score.track(8).instrument(), false);
  assert.throws(() => synth.get("mode"));
  assert.throws(() => synth.step(0).lock("voices", 2));
  const { parameters } = voice;
  assert.ok(Object.isFrozen(parameters));
  assert.deepEqual(
    parameters.map((p) => p.key),
    Object.keys(init),
  );
  for (const parameter of parameters) {
    assert.ok(Object.isFrozen(parameter));
    const modulatable: false = parameter.modulatable;
    assert.equal(modulatable, false);
    assert.equal(typeof parameter.label, "string");
    if ("options" in parameter) {
      assert.ok(Object.isFrozen(parameter.options));
      assert.ok(parameter.options.every(Object.isFrozen));
      assert.deepEqual(
        parameter.options.map((o) => o.value),
        {
          mode: ["poly", "mono", "legato", "unison"],
          glideMode: ["rate", "time"],
          notePriority: ["last", "low", "high"],
        }[parameter.key],
      );
      assert.equal("min" in parameter, false);
    } else {
      assert.deepEqual(
        [parameter.min, parameter.max],
        parameter.key === "voices" ? [1, 32] : [0, 127],
      );
    }
  }
  const patch = { ...edited };
  voice.set(patch);
  patch.glide = 25;
  const copy = voice.get();
  copy.mode = "legato";
  assert.deepEqual(voice.get(), edited);
  for (const invalid of [
    { voices: 0 },
    { voices: 33 },
    { voices: 3.5 },
    { glide: -1 },
    { glide: 128 },
    { glide: { type: "lfo" } },
    { unisonDetune: NaN },
    { mode: "POLY" },
    { mode: 1 },
    { glideMode: "time " },
    { notePriority: "lowest" },
    { notePriority: undefined },
    { extra: true },
  ]) {
    assert.throws(() =>
      Reflect.apply(voice.set, voice, [{ glide: 45, ...invalid }]),
    );
    assert.deepEqual(voice.get(), edited);
  }
  assert.throws(() => Reflect.apply(voice.set, voice, ["voices", "8"]));
  assert.throws(() => Reflect.apply(voice.get, voice, ["Mode"]));
  voice.set("voices", 1);
  voice.set("notePriority", "low");
  const priority: VoiceSettings["notePriority"] = voice.get("notePriority");
  assert.equal(priority, "low");
  assert.equal(voice.get("voices"), 1);
});

test("reset restores only the current preset's voice, including after score replacement", () => {
  const score = new Score();
  const track = score.track(1);
  const synth = track.instrument("synth");
  const voice = synth.voice;
  voice.set(edited);
  synth.preset("Acid 303");
  assert.deepEqual(voice.get(), acid);
  voice.set(edited);
  synth.set("cutoff", 12);
  synth.step(0).note(60);
  track.set({ sends: { delay: 88 }, pan: 5 });
  const copy = new Score();
  copy.track(1).instrument("synth").voice.set("mode", "legato");
  copy.replace(score);
  const copied = copy.track(1).instrument("synth").voice;
  assert.deepEqual(copied.get(), edited);
  voice.reset();
  assert.deepEqual(copied.get(), edited);
  assert.deepEqual(voice.get(), acid);
  assert.equal(synth.get("cutoff"), 12);
  assert.equal(track.events.length, 1);
  assert.equal(track.get("pan"), 5);
  assert.equal(track.get("sends").delay, 88);
  synth.engine("Jacquard", "Chip Lead");
  assert.deepEqual(voice.get(), {
    ...init,
    mode: "legato",
    glide: 51,
    glideMode: "time",
  });
  track.instrument("drums");
  track.instrument("synth");
  for (const use of [
    () => voice.get(),
    () => voice.get("voices"),
    () => voice.set(edited),
    () => voice.reset(),
    () => voice.parameters,
  ])
    assert.throws(use, /reassigned/);
});

test("live voice writes are diffed, batched after the preset, and flushed before audition", async (t) => {
  const { player, take } = await open(t);
  const track = player.track(2);
  const synth = track.instrument("synth");
  const voice = synth.voice;
  synth.preset("Acid 303");
  voice.set(edited);
  track.set("level", 127);
  synth.noteOn(60);
  assert.deepEqual(take(), [
    ["preset", 1, 4],
    ["voice", 1, editedWire],
    ["mixer", 1, { level: 100, pan: 0, mute: false }],
    ["note", 1, 60, 100],
  ]);
  voice.set(edited);
  assert.throws(() => voice.set({ mode: "poly", glide: 128 }));
  assert.deepEqual(voice.get(), edited);
  await Promise.resolve();
  assert.deepEqual(take(), []);
  voice.reset();
  await Promise.resolve();
  assert.deepEqual(take(), [["voice", 1, [1, 8, 34, 1, 0, 40]]]);
  voice.reset();
  synth.preset("Acid 303");
  await Promise.resolve();
  assert.deepEqual(take(), [["preset", 1, 4]]);
  await player.dispose();
  assert.throws(() => voice.get(), /disposed/);
  assert.throws(() => voice.set("voices", 2), /disposed/);
  assert.throws(() => voice.reset(), /disposed/);
  assert.throws(() => voice.parameters, /disposed/);
});

test("queued snapshots copy voice overrides and include factory voice defaults for synths only", async (t) => {
  const { player, node, take } = await open(t);
  const retained = player.track(1).instrument("synth").voice;
  const score = new Score();
  const source = score.track(1).instrument("synth").voice;
  source.set(edited);
  player.play();
  take();
  player.apply(score, { quantize: "bar" });
  const [queue] = take() as Command[];
  assert.ok(Array.isArray(queue) && queue[0] === "queue");
  const { tracks } = queue[2];
  const first = tracks[0],
    second = tracks[1],
    kit = tracks[7];
  assert.ok(first && second && kit);
  assert.deepEqual(first.edits[1], ["voice", 0, editedWire]);
  assert.equal(
    first.defaults.some(([action]) => action === "voice"),
    false,
  );
  assert.deepEqual(
    second.defaults.filter(([action]) => action === "voice"),
    [["voice", 1, [0, 8, 0, 0, 0, 40]]],
  );
  assert.equal(
    [...kit.edits, ...kit.defaults].some(([action]) => action === "voice"),
    false,
  );
  source.reset();
  retained.set("mode", "legato");
  await Promise.resolve();
  assert.deepEqual(take(), [["voice", 0, [2, 8, 0, 0, 0, 40]]]);
  node.emit({ applied: queue[1] });
  assert.equal(player.queued, false);
  assert.deepEqual(retained.get(), edited);
  assert.deepEqual(source.get(), init);
  assert.deepEqual(take(), []);
});
