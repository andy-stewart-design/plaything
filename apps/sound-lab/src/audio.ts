import worklet from "../assets/reference.mjs?worker&url";
import sloop from "../assets/sloop.wasm?url";
import loom from "../assets/loom.wasm?url";
import peak from "../assets/peak.wasm?url";
import comparison from "../assets/runtime.mjs?worker&url";
import drySloop from "../assets/dry-sloop.wasm?url";
import dryLoom from "../assets/dry-loom.wasm?url";
import runtime from "@plaything/runtime/assets/runtime.wasm?url";
import { changes, type Patch } from "./patch";

const urls = { sloop, loom, peak, drySloop, dryLoom, runtime };
export const recipes = {
  "TRAP PLUCK": 52,
  "WARM PAD": 52,
  rayon: 58,
  "dusty pad": 100,
};
export type Recipe = keyof typeof recipes;
export type DryPatch = { preset: Recipe; value: number };
export type Slot = 0 | 1;
export type Pair = [Patch, Patch];

async function compile(source: keyof typeof urls, signal: AbortSignal) {
  const response = await fetch(urls[source], { signal });
  if (!response.ok)
    throw new Error(`Could not load ${source} (${response.status})`);
  return WebAssembly.compile(await response.arrayBuffer());
}

function whenReady(
  node: AudioWorkletNode,
  signal: AbortSignal,
  fail: (error: Error) => void,
) {
  return new Promise<void>((resolve, reject) => {
    let started = false;
    const error = (reason: Error) => (started ? fail(reason) : reject(reason));
    signal.addEventListener("abort", () => reject(signal.reason), {
      once: true,
    });
    node.onprocessorerror = () => error(new Error("Audio processor failed"));
    node.port.onmessageerror = () =>
      error(new Error("Audio communication failed"));
    node.port.onmessage = ({ data }) => {
      if (data === "ready") {
        started = true;
        resolve();
      } else if (data.error) error(new Error(data.error));
    };
  });
}

async function startComparison(
  context: AudioContext,
  parts: DryPatch[],
  signal: AbortSignal,
  fail: (error: Error) => void,
  close: () => void,
) {
  const [sloop, loom, runtime] = await Promise.all([
    compile("drySloop", signal),
    compile("dryLoom", signal),
    compile("runtime", signal),
    context.resume(),
    context.audioWorklet.addModule(comparison),
  ]);
  signal.throwIfAborted();
  const node = new AudioWorkletNode(context, "lab-runtime", {
    numberOfInputs: 0,
    numberOfOutputs: 8,
    outputChannelCount: Array.from({ length: 8 }, () => 2),
    processorOptions: { modules: { sloop, loom, runtime }, parts },
  });
  const ready = whenReady(node, signal, fail);
  const gains = Array.from({ length: 8 }, (_, i) => {
    const gain = context.createGain();
    gain.gain.value = 0;
    node.connect(gain, i).connect(context.destination);
    return gain.gain;
  });
  await ready;
  return {
    monitor(side: Slot, level: number, solo: number | null) {
      const selected = 4 * side + (solo === null ? 0 : solo + 1);
      // Solo taps precede the runtime's fixed quarter-gain summing stage.
      const target = solo === null ? level : level * 0.25;
      const time = context.currentTime;
      gains.forEach((gain, i) =>
        gain.setTargetAtTime(i === selected ? target : 0, time, 0.003),
      );
    },
    tempo(bpm: number) {
      node.port.postMessage({ type: "tempo", bpm });
    },
    note(pitch: number, velocity: number) {
      node.port.postMessage({ type: "note", pitch, velocity });
    },
    editPart(part: number, value: number) {
      node.port.postMessage({ type: "edit", part, value });
    },
    loadPart(
      part: number,
      patch: DryPatch,
      notes: ReadonlyMap<number, number>,
    ) {
      node.port.postMessage({ type: "load", part, patch, notes: [...notes] });
    },
    close,
  };
}

// Both slots stay connected and receive the same gestures, including key-ups
// while inaudible. Switching A/B only moves the post-render monitor gains.
export async function startAudio(
  pair: Pair,
  bpm: number,
  fail: (error: Error) => void,
  signal: AbortSignal,
  parts?: DryPatch[],
) {
  const context = new AudioContext({
    sampleRate: 44100,
    latencyHint: "interactive",
  });
  const close = () => void context.close().catch(console.error);
  signal.addEventListener("abort", close, { once: true });
  try {
    if (parts)
      return await startComparison(context, parts, signal, fail, close);
    const [sloop, loom, peak] = await Promise.all([
      compile("sloop", signal),
      compile("loom", signal),
      compile("peak", signal),
      context.resume(),
      context.audioWorklet.addModule(worklet),
    ]);
    signal.throwIfAborted();
    const modules = { sloop, loom, peak };
    const options = (patch: Patch) => ({
      source: patch.sound.source,
      preset: patch.sound.id,
      changes: changes(patch),
    });
    const channels = pair.map((patch) => {
      const node = new AudioWorkletNode(context, "lab-reference", {
        numberOfInputs: 0,
        outputChannelCount: [2],
        processorOptions: { ...options(patch), modules, bpm },
      });
      const gain = context.createGain();
      gain.gain.value = 0;
      const ready = whenReady(node, signal, fail);
      node.connect(gain).connect(context.destination);
      return { node, gain: gain.gain, ready };
    });
    await Promise.all(channels.map((channel) => channel.ready));
    return {
      tempo(bpm: number) {
        for (const { node } of channels)
          node.port.postMessage({ type: "tempo", bpm });
      },
      monitor(slot: Slot, level: number) {
        const time = context.currentTime;
        channels.forEach(({ gain }, i) => {
          gain.setTargetAtTime(i === slot ? level : 0, time, 0.003);
        });
      },
      edit(slot: Slot, before: Patch, next: Patch) {
        channels[slot]!.node.port.postMessage({
          type: "edit",
          changes: changes(next, before),
        });
      },
      replace(slot: Slot, patch: Patch, notes: ReadonlyMap<number, number>) {
        const { node, gain } = channels[slot]!;
        // Don't play a new attack through the previous preset's boost.
        gain.cancelScheduledValues(context.currentTime);
        gain.setValueAtTime(0, context.currentTime);
        node.port.postMessage({ type: "reset", ...options(patch) });
        for (const [pitch, velocity] of notes)
          node.port.postMessage({ type: "note", pitch, velocity });
      },
      note(pitch: number, velocity: number) {
        for (const { node } of channels)
          node.port.postMessage({ type: "note", pitch, velocity });
      },
      close,
    };
  } catch (error) {
    if (!signal.aborted) close();
    throw error;
  } finally {
    signal.removeEventListener("abort", close);
  }
}
