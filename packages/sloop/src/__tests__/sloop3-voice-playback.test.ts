import assert from "node:assert/strict";
import { test } from "node:test";
import { engines, Score, type VoiceSettings } from "@plaything/sloop/sloop3";
import { queuedPlayer } from "./support/player.ts";

const chord = [60, 64, 67];

test("every factory synth can play a three-voice chord", async (t) => {
  const { player, dsp, render } = await queuedPlayer(t);
  const synth = player.track(1).instrument("synth");
  for (const { name, presets } of engines) {
    for (const preset of presets) {
      player.panic();
      synth.engine(name, preset);
      synth.voice.set({ mode: "poly", voices: 3, glide: 0 });
      for (const pitch of chord) synth.noteOn(pitch);
      const pcm = await render(512);
      assert.equal(dsp.voices, 3, `${name}/${preset}`);
      assert.ok(
        pcm.some((channel) => channel.some(Boolean)),
        `${name}/${preset}`,
      );
    }
  }
});

test("queued voicing edits and factory restoration govern the first chord on the downbeat", async (t) => {
  const { player, dsp, render, acknowledge } = await queuedPlayer(t);
  const score = new Score();
  score.set("bpm", 240);
  const acid = score.track(1).instrument("synth");
  acid.engine("analog", "Acid 303");
  acid.step(0).note(chord, { duration: 4 });
  const live = player.track(1).instrument("synth").voice;
  player.apply(score);
  player.play();
  await render(512);
  assert.equal(dsp.voices, 1);

  acid.voice.set({ mode: "poly", glide: 0 });
  player.apply(score, { quantize: "bar" });
  acid.voice.reset(); // doesn't change the snapshot
  await render(44100);
  acknowledge();
  assert.equal(live.get("mode"), "poly");
  assert.equal(dsp.voices, 3);

  player.apply(score, { quantize: "bar" });
  live.set({ mode: "unison", voices: 6 });
  await render(44100);
  acknowledge();
  assert.deepEqual(live.get(), acid.voice.get());
  assert.equal(dsp.voices, 1);
});

test("note priority, glide mode and unison detune reach the renderer", async (t) => {
  // Match a held low note to a reference with no second key. Use a two-octave
  // interval so rate and time cannot produce the same pitch trajectory.
  async function phrase(settings: Partial<VoiceSettings>, overlap = true) {
    const { player, render } = await queuedPlayer(t);
    const synth = player.track(1).instrument("synth");
    synth.voice.set({ mode: "legato", ...settings });
    synth.noteOn(48);
    await render(2048);
    if (overlap) synth.noteOn(72);
    const [left] = await render(4096);
    return left!;
  }
  const held = await phrase({}, false);
  const low = await phrase({ notePriority: "low" });
  const high = await phrase({ notePriority: "high" });
  assert.deepEqual(low, held);
  assert.notDeepEqual(high, held);
  const rate = await phrase({ glide: 64, glideMode: "rate" });
  const time = await phrase({ glide: 64, glideMode: "time" });
  assert.notDeepEqual(rate, time);
  const stack = { mode: "unison", voices: 4 } as const;
  assert.notDeepEqual(
    await phrase({ ...stack, unisonDetune: 0 }),
    await phrase({ ...stack, unisonDetune: 100 }),
  );
});
