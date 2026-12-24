import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test, type TestContext } from "node:test";
import {
  Score,
  Sloop,
  type LiveSynth,
  type LiveDrums,
  type LiveTrack,
  type Track,
} from "@plaything/sloop/sloop3";
import { Renderer } from "../../assets/sloop3/worklet.mjs";
import { mockAudio } from "./support/audio.ts";

async function open(t: TestContext, monitorCpu = false) {
  const browser = mockAudio(t);
  const pending = Sloop.create({ monitorCpu });
  const node = await browser.worklet;
  assert.deepEqual(browser.commands, []);
  node.emit("ready");
  const player = await pending;
  t.after(() => player.dispose());
  const messages = () => browser.commands.splice(0);
  const take = () =>
    messages().flatMap((message) =>
      Array.isArray(message) && message[0] === "batch" ? message[1] : [message],
    );
  const initial = messages();
  return { player, node, take, messages, initial };
}

test("initializes all eight slots and flushes validated edits before live commands", async (t) => {
  const { player, node, initial, take } = await open(t);
  const master = 10 ** (2 / 20);
  assert.deepEqual(player.get(), { bpm: 90, master, fill: false });
  assert.equal(node.options.processorOptions.master, master);
  assert.equal(player.playing, false);
  assert.equal(initial.length, 1);
  const [batch] = initial;
  assert.ok(Array.isArray(batch) && batch[0] === "batch");
  const edits: unknown[] = batch[1];
  assert.deepEqual(edits[0], ["tempo", 90]);
  assert.deepEqual(
    edits.filter((c) => Array.isArray(c) && c[0] === "preset"),
    Array.from({ length: 8 }, (_, i) => ["preset", i, i === 7 ? 158 : 194]),
  );
  assert.equal(edits.length, 26);
  const changes: number[] = [];
  player.addEventListener("change", () => changes.push(player.get("bpm")));
  assert.throws(() => player.set({ bpm: 120, master: 2.01 }));
  assert.throws(() => player.set({ fill: true, bpm: 40.5 }));
  assert.throws(() =>
    Reflect.apply(player.set, player, [{ master: 1, fill: 0 }]),
  );
  assert.throws(() => player.track(0));
  assert.throws(() => player.track(9));
  assert.deepEqual(changes, []);
  assert.deepEqual(player.get(), { bpm: 90, master, fill: false });
  player.set({ bpm: 120, fill: true, master: 1.25 });
  player.set("master", 1);
  assert.deepEqual(changes, [120, 120]);
  const track = player.track(2);
  const synth = track.instrument("synth");
  track.set("sends", { delay: 50 });
  synth.engine("jacquard", "Vowel Pad");
  synth.set("scan", 40);
  track.set({ sends: { delay: 18 }, mute: true });
  assert.throws(() => synth.noteOn(60, 0));
  assert.throws(() => synth.noteOff(128));
  assert.deepEqual(take(), []);
  synth.noteOn(60, 87);
  synth.noteOff(60);
  assert.deepEqual(take(), [
    ["tempo", 120],
    ["master", 1],
    ["fill", true],
    ["preset", 1, 196],
    ["param", 1, 1, 40],
    ["sends", 1, [0, 18, 40]],
    ["mixer", 1, { level: 8900 / 127, pan: 0, mute: true }],
    ["note", 1, 60, 87],
    ["note", 1, 60, 0],
  ]);
  assert.equal(track.instrument("synth"), synth);
  synth.preset("Vowel Pad");
  await Promise.resolve();
  assert.deepEqual(take(), [["preset", 1, 196]]);
  synth.preset("Vowel Pad");
  synth.noteOn(61);
  assert.deepEqual(take(), [
    ["preset", 1, 196],
    ["note", 1, 61, 100],
  ]);
  const kit = track.instrument("drums");
  assert.throws(() => synth.noteOff(61), /reassigned/);
  assert.throws(() => kit.hit(60));
  assert.throws(() => kit.hit(36, -1));
  kit.hit(42, 72);
  assert.deepEqual(take(), [
    ["preset", 1, 158],
    ["sends", 1, [0, 0, 0]],
    ["pattern", 1, { length: 16, division: 2, bytes: new Uint8Array() }],
    ["hit", 1, 4, 72],
  ]);
});

test("all step mutations sync; Play and Stop are idempotent, Panic always sends", async (t) => {
  const { player, take } = await open(t);
  const track = player.track(8);
  const step = track.instrument("drums").step(0);
  step.hit([36, 42]);
  step.hit(36, { velocity: 127 });
  player.play();
  player.play();
  const pattern = (bytes: number[]) => [
    "pattern",
    7,
    { length: 16, division: 2, bytes: Uint8Array.from(bytes) },
  ];
  const kick = [0, 0, 96, 0, 0, 127, 0, 1];
  assert.deepEqual(take(), [
    pattern([...kick, 0, 0, 96, 0, 4, 100, 0, 1]),
    ["transport", true, 1],
  ]);
  step.remove(42);
  await Promise.resolve();
  assert.deepEqual(take(), [pattern(kick)]);
  step.clear();
  player.stop();
  player.stop();
  player.panic();
  assert.deepEqual(take(), [pattern([]), ["transport", false], ["panic"]]);
  step.hit(36);
  player.play();
  take();
  track.clear();
  player.panic();
  assert.deepEqual(take(), [pattern([]), ["panic"]]);
  assert.equal(player.playing, false);
});

test("immediate apply takes a complete copy without restarting unchanged slots or transport", async (t) => {
  const { player, take } = await open(t);
  const score = new Score();
  score.set("bpm", 131);
  const source = score.track(2).instrument("synth");
  source.engine("Jacquard", "Vowel Pad");
  source.step(127).note(58, { duration: 3 });
  source.step(1).note(60);
  score.track(8).instrument("synth");
  const track = player.track(2);
  const synth = track.instrument("synth");
  const step = synth.step(1);
  const drums = player.track(8).instrument("drums");
  player.set({ master: 0.9, fill: true });
  player.apply(score);
  assert.equal(player.playing, false);
  assert.deepEqual(player.get(), { master: 0.9, fill: true, bpm: 131 });
  assert.equal(track.instrument(), synth);
  assert.equal(synth.presetName, "VOWEL PAD");
  assert.equal(step.read(60)?.velocity, 100);
  assert.throws(() => drums.hit(36), /reassigned/);
  const commands = take();
  assert.deepEqual(commands.slice(0, 4), [
    ["tempo", 131],
    ["master", 0.9],
    ["fill", true],
    ["preset", 1, 196],
  ]);
  assert.deepEqual(commands[5], ["preset", 7, 194]);
  player.play();
  synth.noteOn(65);
  take();
  player.apply(score);
  assert.deepEqual(take(), []);
  source.step(127).clear();
  assert.equal(track.events.length, 2);
  track.set("level", 32);
  synth.set("scan", 40);
  step.remove(60);
  synth.noteOff(65);
  take();
  assert.throws(
    () => Reflect.apply(player.apply, player, [score, { quantize: "bar" }]),
    /immediate/,
  );
  assert.equal(track.get("level"), 32);
  assert.equal(step.read(60), undefined);
  player.apply(score);
  assert.equal(track.get("level"), 89);
  assert.equal(track.events.length, 1);
  assert.deepEqual(take(), [
    ["lfo", 1, 1, [1, 0, 92, -0.1956, 2, 0]],
    ["mixer", 1, { level: 8900 / 127, pan: 0, mute: false }],
    [
      "pattern",
      1,
      {
        length: 16,
        division: 2,
        bytes: Uint8Array.of(96, 0, 96, 0, 60, 100, 0, 1),
      },
    ],
  ]);
  assert.equal(player.playing, true);
  player.apply(new Score());
  assert.equal(track.events.length, 0);
  assert.equal(synth.presetName, "INIT");
  assert.equal(player.track(8).instrument().kind, "drums");
  assert.deepEqual(player.get(), { bpm: 90, master: 0.9, fill: true });
});

test("apply supersedes pending loads and sends a single replacement batch", async (t) => {
  const { player, messages } = await open(t);
  const synth = player.track(1).instrument("synth");
  synth.noteOn(60);
  messages();
  synth.preset("Reese");
  const score = new Score();
  player.apply(score);
  await Promise.resolve();
  assert.deepEqual(messages(), []); // No reload of INIT to cut the held note.
  score.set("bpm", 97);
  score.track(2).instrument("synth").engine("jacquard");
  score.track(8).set("mute", true);
  player.apply(score);
  assert.deepEqual(messages(), [
    [
      "batch",
      [
        ["tempo", 97],
        ["preset", 1, 195],
        ["mixer", 7, { level: 8900 / 127, pan: 0, mute: true }],
      ],
    ],
  ]);
});

const report = {
  voices: 4,
  left: { peak: -10, hold: -8 },
  right: { peak: -8, hold: -8 },
  reduction: 0,
  momentary: -Infinity,
  shortTerm: -Infinity,
  integrated: -Infinity,
  truePeak: -7,
  average: 1,
  peak: 3,
  coarse: true,
  overruns: 0,
};

test("reports are observations, independent of edits, and disposal invalidates queued writes and handles", async (t) => {
  const { player, node, take } = await open(t, true);
  const events: string[] = [];
  for (const name of ["change", "cpu", "meters", "transport"])
    player.addEventListener(name, () => events.push(name));
  const inactive = Array(8).fill(-1);
  assert.deepEqual([player.cpu, player.meters], [undefined, undefined]);
  assert.deepEqual(player.positions, inactive);
  player.play();
  node.emit({ positions: [0, 1, 2, 3, 4, 5, 6, 7], generation: 1 });
  node.emit(report);
  assert.deepEqual(events, ["transport", "transport", "meters", "cpu"]);
  assert.equal(player.cpu?.peak, 3);
  assert.equal(player.meters?.left.peak, -10);
  player.positions[0] = 99;
  player.meters!.left.peak = 0;
  assert.equal(player.positions[0], 0);
  assert.equal(player.meters?.left.peak, -10);
  player.stop();
  node.emit({ positions: Array(8).fill(3), generation: 1 });
  assert.deepEqual(player.positions, inactive);
  player.play();
  node.emit({ positions: Array(8).fill(4), generation: 1 });
  assert.deepEqual(player.positions, inactive);
  node.emit({ positions: Array(8).fill(0), generation: 2 });
  assert.deepEqual(player.positions, Array(8).fill(0));
  player.resetLoudness();
  assert.deepEqual(take(), [
    ["transport", true, 1],
    ["transport", false],
    ["transport", true, 2],
    ["resetLoudness"],
  ]);
  const synth = player.track(1).instrument("synth");
  const step = synth.step(0);
  step.note(65);
  await player.dispose();
  assert.deepEqual(take(), []);
  assert.throws(() => synth.noteOn(60), /disposed/);
  assert.throws(() => step.clear(), /disposed/);
  assert.throws(() => player.play(), /disposed/);
});

test("processor failure stops the live player, reports the error and closes the connection", async (t) => {
  const { player, node } = await open(t);
  let message = "";
  player.addEventListener("error", (event) => {
    if (event instanceof ErrorEvent) message = event.message;
  });
  player.play();
  node.emit({ error: "Invalid edit batch" });
  assert.match(message, /Invalid edit batch/);
  assert.equal(player.playing, false);
  assert.equal(node.port.onmessage, null);
  assert.throws(() => player.play(), /disposed/);
});

test("public operations drive the packaged WASM through the real worklet renderer", async (t) => {
  const { player, node, initial, messages } = await open(t);
  const wasm = await readFile(
    new URL("../../assets/sloop3/sloop3.wasm", import.meta.url),
  );
  const dsp = new Renderer(
    await WebAssembly.compile(wasm),
    44100,
    node.options.processorOptions.master,
  );
  for (const command of initial) dsp.send(command);
  const render = () => {
    for (const command of messages()) dsp.send(command);
    const left = new Float32Array(4096);
    dsp.render(left, new Float32Array(left.length));
    return left.reduce((peak, value) => Math.max(peak, Math.abs(value)), 0);
  };
  node.emit(report);
  assert.equal(player.cpu, undefined);
  assert.equal(player.meters?.voices, 4);
  const score = new Score();
  const keys = score.track(3).instrument("synth");
  keys.engine("Jacquard", "Growl");
  keys.set({
    scan: {
      type: "lfo",
      wave: "saw",
      range: [100, 20],
      bars: 2,
      mode: "note",
      phase: 0.25,
    },
    cutoff: {
      type: "envelope",
      range: [0, 110],
      attack: 0.02,
      decay: 0.1,
      sustain: 0.4,
      release: 0.5,
    },
  });
  keys.step(0).note(60, { duration: 4 });
  player.apply(score);
  assert.equal(render(), 0);
  player.play();
  assert.ok(render() > 0);
  assert.equal(dsp.voices, 1);
  assert.equal(dsp.positions()[2], 0);
  player.stop();
  player.panic();
  assert.equal(render(), 0);
  const held = player.track(2).instrument("synth");
  held.noteOn(60);
  assert.ok(render() > 0);
  player.play();
  player.stop();
  assert.ok(render() > 0);
  assert.equal(dsp.voices, 1);
  player.panic();
  assert.equal(render(), 0);
  player.track(8).instrument("drums").hit(36);
  assert.ok(render() > 0);
});

// Check the live API retains the detached editing surface without mixing kinds.
function typeContract(player: Sloop, track: LiveTrack, key: "master" | "fill") {
  const shared: Track = track;
  const synth: LiveSynth = player.track(1).instrument("synth");
  const kit: LiveDrums = track.instrument("drums");
  synth.noteOn(60);
  kit.hit(36);
  const current = track.instrument();
  if (current.kind === "synth") current.noteOff(60);
  // @ts-expect-error A typed drum handle cannot audition a synth note
  kit.noteOn(60);
  // @ts-expect-error A typed synth handle cannot audition a pad
  synth.hit(36);
  // @ts-expect-error Not on a detached track
  shared.instrument("synth").noteOn(60);
  // @ts-expect-error Fill requires a boolean
  player.set("fill", 1);
  // @ts-expect-error Narrow the key first
  player.set(key, true);
  // @ts-expect-error Next-bar playback is not implemented yet
  player.apply(new Score(), { quantize: "bar" });
}
void typeContract;
