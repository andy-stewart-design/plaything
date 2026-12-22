import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { FirmwareAudio } from "../../assets/preview-worklet.js";
import { Score } from "../index.ts";

const wasm = await WebAssembly.compile(
  await readFile(new URL("../../assets/sloop-preview.wasm", import.meta.url)),
);

test("sequenced arp settings are independent of presets and follow complete score replacements", () => {
  const score = new Score();
  const track = score.track(1);
  track.engine("lofi");
  track.preset("8BIT ARP");
  assert.equal(track.arp().mode, "off");
  const options = track.arp({
    mode: "upDown",
    rate: "8T",
    order: "play",
    octaves: 2,
  });
  track.engine("digital");
  track.preset("Rhodes");
  assert.deepEqual(track.arp(), options);
  assert.equal(score.track(2).arp().mode, "off");

  const live = new Score();
  const handle = live.track(1);
  live.replace(score);
  score.track(1).arp({ mode: "off" });
  assert.deepEqual(handle.arp(), options);
  live.replace(new Score());
  assert.equal(handle.arp().mode, "off");
});

test("arp edits validate before publishing and return detached settings", () => {
  let changes = 0;
  const track = new Score(() => changes++).track(1);
  const settings = track.arp({ mode: "walk" });
  settings.mode = "off";
  assert.throws(() => track.arp({ mode: "down", gate: 0 }), /gate/);
  assert.throws(() => track.arp({ octaves: 5 }), /octaves/);
  assert.throws(() => track.arp({ swing: 101 }), /swing/);
  assert.throws(() => track.arp({ probability: -1 }), /probability/);
  assert.equal(track.arp().mode, "walk");
  assert.equal(changes, 1);
});

// Begin with a silent bar and switch rates on its downbeat. The first pulse
// must not slip to the second sixteenth when the queued settings take effect.
function renderNextBar(score: Score) {
  const dsp = new FirmwareAudio(wasm);
  const initial = new Score();
  initial.bpm(120);
  initial.track(2).arp({ mode: "up", rate: "1/8" });
  dsp.sync(initial.preview());
  const play = dsp.w.preview_play;
  assert(typeof play === "function");
  play(1);
  dsp.queue(score.preview(), 1);
  const audio = new Float32Array(2 * 88200);
  dsp.render(audio, new Float32Array(audio.length));
  assert.equal(dsp.version, 1);
  return audio.subarray(88200);
}

test("native UP matches hand-written sixteenths through a tie, chord change and rest", () => {
  const score = new Score();
  score.bpm(120);
  const keys = score.track(2);
  keys.configure({ length: 4, division: "1/4" });
  keys.arp({ mode: "up", rate: "1/16" });
  keys.step(0).note([67, 60, 63], { slide: true, ratchet: 3, accent: true });
  keys.step(1).tie();
  keys.step(2).note([56, 60, 63]);

  const reference = new Score();
  reference.bpm(120);
  const pulses = [60, 63, 67, 60, 63, 67, 60, 63, 56, 60, 63, 56];
  pulses.forEach((note, i) => reference.track(2).step(i).note(note));

  const expected = renderNextBar(reference);
  const actual = renderNextBar(score);
  assert(expected.some((sample) => Math.abs(sample) > 0.01));
  assert.equal(
    actual.findIndex((sample, i) => sample !== expected[i]),
    -1,
  );
  keys.arp({ probability: 0 });
  assert(!renderNextBar(score).some((sample) => Math.abs(sample) > 0.01));
});
