import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { FirmwareAudio } from "../../assets/preview-worklet.js";
import { drumPattern, synthPattern } from "../pattern.ts";
import { previewState, previewSynth } from "../preview.ts";
import { sound } from "../sounds.ts";

const wasm = await WebAssembly.compile(
  await readFile(new URL("../../assets/sloop-preview.wasm", import.meta.url)),
);

function session() {
  const dsp = new FirmwareAudio(wasm);
  const tracks = ["analog", "digital", "sample"].map((name) => ({
    patch: sound(name),
    pattern: synthPattern(() => {}),
  }));
  const drums = drumPattern(() => {});
  const play = dsp.w.preview_play;
  assert(typeof play === "function");

  function sync() {
    const synths = tracks.map(({ patch, pattern }) =>
      previewSynth(patch, pattern),
    );
    // MessagePort clones each snapshot. The worklet diffs against the last one.
    dsp.sync(structuredClone(previewState(120, synths, drums, "808")));
  }

  function render(frames: number) {
    const left = new Float32Array(frames);
    const right = new Float32Array(frames);
    dsp.render(left, right);
    return { left, right };
  }

  sync();
  render(2048);
  return {
    bass: tracks[0]!.pattern.controls,
    keys: tracks[1]!.pattern.controls,
    drums: drums.controls,
    positions: () => dsp.transport().positions,
    render,
    sync,
    play,
  };
}

function audible(samples: Float32Array) {
  return samples.some((sample) => Math.abs(sample) > 0.01);
}

test("the firmware clock advances empty tracks independently and restarts on step zero", () => {
  const s = session();
  s.bass.configure({ length: 3 });
  s.keys.configure({ division: "1/8" });
  s.drums.configure({ length: 2 });
  s.sync();
  assert.deepEqual(s.positions(), [-1, -1, -1, -1]);
  s.play(1);
  s.render(128);
  assert.deepEqual(s.positions(), [0, 0, 0, 0]);
  // Three sixteenths at 120 BPM, measured in audio frames rather than wall time.
  s.render(Math.round((44100 * 3) / 8));
  assert.deepEqual(s.positions(), [0, 1, 3, 1]);
  s.play(0);
  s.render(128);
  assert.deepEqual(s.positions(), [-1, -1, -1, -1]);
  s.play(1);
  s.render(128);
  assert.deepEqual(s.positions(), [0, 0, 0, 0]);
});

test("strum delays chord notes in pitch order, reversing for negative values", () => {
  function play(notes: number[], strum = 0) {
    const s = session();
    s.keys.configure({ division: "1/4", strum });
    s.keys.step(0).note(notes);
    s.sync();
    s.play(1);
    return s.render(4096).left;
  }

  const chord = [67, 60];
  const simultaneous = play(chord);
  for (const strum of [60, -60]) {
    const first = play([strum > 0 ? 60 : 67]);
    const strummed = play(chord, strum);
    assert(audible(first));
    assert.notDeepEqual(simultaneous.slice(0, 1024), first.slice(0, 1024));
    // The waveform matches the first pitch alone until the second attack.
    const onset = strummed.findIndex((sample, i) => sample !== first[i]);
    assert(
      Math.abs(onset - 44100 * 0.06) < 128,
      `Second onset at frame ${onset}`,
    );
  }
});

test("signed pan lock affects the first note and releases on the next step", () => {
  const s = session();
  s.bass.step(0).note(60);
  s.bass.step(0).lock("pan", -64);
  s.bass.step(1).note(60);
  s.sync();
  s.play(1);
  const first = s.render(5000);
  assert(audible(first.left));
  assert(!audible(first.right));
  assert(audible(s.render(5000).right));
});

test("live drum and synth edits reach the firmware, including explicit clears", () => {
  const s = session();
  s.bass.configure({ length: 1, mute: true });
  s.drums.configure({ length: 1, level: 0 });
  s.bass.step(0).note(48);
  s.drums.step(0).hit(56);
  s.sync();
  s.render(2048); // Let the mixer ramp down before triggering the first drum.
  s.play(1);
  assert(!audible(s.render(8192).left));
  s.drums.configure({ level: 100 });
  s.sync();
  assert(audible(s.render(8192).left));
  s.drums.clear();
  s.sync();
  s.render(44100);
  assert(!audible(s.render(8192).left));
  s.bass.configure({ mute: false });
  s.sync();
  assert(audible(s.render(8192).left));
  s.bass.step(0).clear();
  s.sync();
  s.render(44100);
  assert(!audible(s.render(8192).left));
});
