import worklet from "../assets/reference.mjs?worker&url";
import sloop from "../../../packages/instrument/assets/sloop3.wasm?url";
import loom from "../assets/loom.wasm?url";
import peak from "../assets/peak.wasm?url";
import type { Source } from "./catalog";
import { changes, type Patch } from "./patch";
import { grid, sampleRate, type Plan } from "./phrase";

const urls = { sloop, loom, peak };
export type Slot = 0 | 1;
export type Pair = [Patch, Patch];

async function compile(source: Source, signal: AbortSignal) {
  const response = await fetch(urls[source], { signal });
  if (!response.ok)
    throw new Error(`Could not load ${source} (${response.status})`);
  return WebAssembly.compile(await response.arrayBuffer());
}

// Both slots stay connected and receive the same gestures, including key-ups
// while inaudible. Switching A/B only moves the post-render monitor gains.
export async function startAudio(
  pair: Pair,
  fail: (error: Error) => void,
  signal: AbortSignal,
  progress: (id: number, position: number | null) => void,
) {
  const context = new AudioContext({
    sampleRate,
    latencyHint: "interactive",
  });
  const close = () => void context.close().catch(console.error);
  signal.addEventListener("abort", close, { once: true });
  try {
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
        processorOptions: { ...options(patch), modules },
      });
      const gain = context.createGain();
      gain.gain.value = 0;
      const ready = new Promise<void>((resolve, reject) => {
        let started = false;
        const error = (reason: Error) =>
          started ? fail(reason) : reject(reason);
        signal.addEventListener("abort", () => reject(signal.reason), {
          once: true,
        });
        node.onprocessorerror = () =>
          error(new Error("Audio processor failed"));
        node.port.onmessageerror = () =>
          error(new Error("Audio communication failed"));
        node.port.onmessage = ({ data }) => {
          if (data === "ready") {
            started = true;
            resolve();
          } else if (data.error) error(new Error(data.error));
          else if (data.id !== undefined)
            progress(data.id, data.done ? null : data.position);
        };
      });
      node.connect(gain).connect(context.destination);
      return { node, gain: gain.gain, ready };
    });
    await Promise.all(channels.map((channel) => channel.ready));
    return {
      monitor(slot: Slot, level: number) {
        const time = context.currentTime;
        channels.forEach(({ gain }, i) => {
          gain.setTargetAtTime(i === slot ? level : 0, time, 0.003);
        });
      },
      play(id: number, patches: Pair, plan: Plan, loop: boolean) {
        // Allow both worklets time to receive the score and initialize.
        const start =
          Math.ceil(((context.currentTime + 0.1) * sampleRate) / grid) * grid;
        channels.forEach(({ node }, i) =>
          node.port.postMessage({
            type: "phrase",
            id,
            start,
            plan,
            loop,
            report: i === 0,
            ...options(patches[i]!),
          }),
        );
      },
      edit(slot: Slot, before: Patch, next: Patch) {
        channels[slot]!.node.port.postMessage({
          type: "edit",
          changes: changes(next, before),
        });
      },
      replace(
        slot: Slot,
        patch: Patch,
        notes: ReadonlyMap<number, number>,
        keepPhrase = false,
      ) {
        const { node, gain } = channels[slot]!;
        // Don't play a new attack through the previous preset's boost.
        gain.cancelScheduledValues(context.currentTime);
        gain.setValueAtTime(0, context.currentTime);
        node.port.postMessage({ type: "reset", ...options(patch), keepPhrase });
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
