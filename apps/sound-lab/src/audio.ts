import worklet from "../assets/reference.mjs?worker&url";
import sloop from "../assets/sloop.wasm?url";
import loom from "../assets/loom.wasm?url";
import peak from "../assets/peak.wasm?url";
import full from "../assets/full.mjs?worker&url";
import comparison from "../assets/runtime.mjs?worker&url";
import drySloop from "../assets/dry-sloop.wasm?url";
import dryLoom from "../assets/dry-loom.wasm?url";
import runtime from "@plaything/runtime/assets/runtime.wasm?url";
import { sounds } from "./catalog";
import { changes, type Patch } from "./patch";

const urls = { sloop, loom, peak, drySloop, dryLoom, runtime };
export const recipes = {
  "TRAP PLUCK": 52,
  "WARM PAD": 52,
  rayon: 58,
  "dusty pad": 100,
};
export const fullPresets = sounds
  .filter(({ source, engine }) => source === "sloop" && engine === "analog")
  .sort((a, b) => a.id - b.id);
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
  registerCleanup: (cleanup: () => void) => void,
  closeContext: () => void,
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
  let retired = false;
  const gainNodes: GainNode[] = [];
  const disconnect = () => {
    if (retired) return;
    retired = true;
    node.port.postMessage({ type: "stop" });
    node.onprocessorerror = null;
    node.port.onmessage = null;
    node.port.onmessageerror = null;
    node.disconnect();
    gainNodes.forEach((gain) => gain.disconnect());
    node.port.close();
  };
  registerCleanup(disconnect);
  const ready = whenReady(node, signal, (error) => {
    if (!retired) fail(error);
  });
  const gains = Array.from({ length: 8 }, (_, i) => {
    const gain = context.createGain();
    gain.gain.value = 0;
    gainNodes.push(gain);
    node.connect(gain, i).connect(context.destination);
    return gain.gain;
  });
  await ready;
  return {
    kind: "dry" as const,
    context,
    disconnect,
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
    close() {
      disconnect();
      closeContext();
    },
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
  fullPatch?: { preset: number; dry?: boolean; edits?: [number, number][] },
  existingContext?: AudioContext,
) {
  const context =
    existingContext ??
    new AudioContext({
      sampleRate: 44100,
      latencyHint: "interactive",
    });
  const close = () => void context.close().catch(console.error);
  let cleanup: (() => void) | undefined;
  const abort = () => {
    cleanup?.();
    if (!existingContext) close();
  };
  signal.addEventListener("abort", abort, { once: true });
  try {
    signal.throwIfAborted();
    if (fullPatch) {
      const [sloop, runtime] = await Promise.all([
        compile(fullPatch.dry ? "drySloop" : "sloop", signal),
        compile("runtime", signal),
        context.resume(),
        context.audioWorklet.addModule(full),
      ]);
      signal.throwIfAborted();
      type FullNode = {
        node: AudioWorkletNode;
        gains: GainNode[];
        preset: number;
      };
      type PendingLoad = {
        controller: AbortController;
        node?: FullNode;
        edits: Map<number, number>;
      };
      let active: FullNode | undefined;
      let pending: PendingLoad | undefined;
      let closed = false;
      let currentBpm = bpm;
      let side: Slot = 0;
      let level = 0;
      let matchedGains: ReadonlyMap<number, number> | undefined;
      const retire = (channel?: FullNode) => {
        if (!channel) return;
        channel.node.port.postMessage({ type: "stop" });
        channel.node.onprocessorerror = null;
        channel.node.port.onmessage = null;
        channel.node.port.onmessageerror = null;
        channel.node.disconnect();
        channel.gains.forEach((gain) => gain.disconnect());
        channel.node.port.close();
      };
      const cancelPending = () => {
        if (!pending) return;
        pending.controller.abort();
        retire(pending.node);
        pending = undefined;
      };
      const disconnect = () => {
        if (closed) return;
        closed = true;
        cancelPending();
        retire(active);
        active = undefined;
      };
      cleanup = disconnect;
      const applyMonitor = (channel: FullNode) => {
        // Use the sounding node's preset, not the one currently being loaded.
        const multiplier = fullPatch.dry
          ? 0.25
          : (matchedGains?.get(channel.preset) ?? 1);
        channel.gains.forEach((gain, i) =>
          gain.gain.setTargetAtTime(
            i === side ? level * multiplier : 0,
            context.currentTime,
            0.003,
          ),
        );
      };
      const create = (
        preset: number,
        controller: AbortController,
        edits?: [number, number][],
      ) => {
        const node = new AudioWorkletNode(context, "lab-full", {
          numberOfInputs: 0,
          numberOfOutputs: 2,
          outputChannelCount: [2, 2],
          processorOptions: {
            modules: { sloop, runtime },
            bpm: currentBpm,
            preset,
            dry: fullPatch.dry,
            edits,
          },
        });
        const channel: FullNode = { node, preset, gains: [] };
        try {
          for (const i of [0, 1]) {
            const gain = context.createGain();
            channel.gains.push(gain);
            gain.gain.value = 0;
            node.connect(gain, i).connect(context.destination);
          }
          const ready = whenReady(node, controller.signal, (error) => {
            if (!closed && (active === channel || pending?.node === channel))
              fail(error);
          });
          return { channel, ready };
        } catch (error) {
          retire(channel);
          throw error;
        }
      };
      const initialController = new AbortController();
      const abortInitial = () => initialController.abort(signal.reason);
      signal.addEventListener("abort", abortInitial, { once: true });
      const initial = create(
        fullPatch.preset,
        initialController,
        fullPatch.edits,
      );
      active = initial.channel;
      try {
        await initial.ready;
      } catch (error) {
        disconnect();
        throw error;
      } finally {
        signal.removeEventListener("abort", abortInitial);
      }
      active = initial.channel;
      const editControls = (changes: readonly [number, number][]) => {
        if (pending) {
          for (const [id, value] of changes) {
            pending.edits.delete(id);
            pending.edits.set(id, value);
          }
        } else active?.node.port.postMessage({ type: "edits", edits: changes });
      };
      return {
        kind: "full" as const,
        context,
        disconnect,
        monitor(
          nextSide: Slot,
          nextLevel: number,
          map?: ReadonlyMap<number, number>,
        ) {
          side = nextSide;
          level = nextLevel;
          matchedGains = map;
          if (active) applyMonitor(active);
        },
        loadPreset(preset: number, notes: ReadonlyMap<number, number>) {
          if (closed) return;
          cancelPending();
          const request: PendingLoad = {
            controller: new AbortController(),
            edits: new Map(),
          };
          pending = request;
          try {
            const candidate = create(preset, request.controller);
            request.node = candidate.channel;
            void candidate.ready
              .then(() => {
                if (closed || pending !== request) return;
                const next = candidate.channel;
                next.node.port.postMessage({ type: "tempo", bpm: currentBpm });
                if (request.edits.size)
                  next.node.port.postMessage({
                    type: "edits",
                    edits: [...request.edits],
                  });
                for (const [pitch, velocity] of notes)
                  next.node.port.postMessage({ type: "note", pitch, velocity });
                const previous = active;
                active = next;
                pending = undefined;
                retire(previous);
                applyMonitor(next);
              })
              .catch((error) => {
                if (pending !== request || closed) return;
                pending = undefined;
                retire(request.node);
                fail(error instanceof Error ? error : new Error(String(error)));
              });
          } catch (error) {
            if (pending === request) pending = undefined;
            retire(request.node);
            fail(error instanceof Error ? error : new Error(String(error)));
          }
        },
        tempo(nextBpm: number) {
          currentBpm = nextBpm;
          active?.node.port.postMessage({ type: "tempo", bpm: nextBpm });
        },
        note(pitch: number, velocity: number) {
          active?.node.port.postMessage({ type: "note", pitch, velocity });
        },
        editControls,
        panic() {
          cancelPending();
          active?.node.port.postMessage({ type: "panic" });
        },
        close() {
          disconnect();
          close();
        },
      };
    }
    if (parts)
      return await startComparison(
        context,
        parts,
        signal,
        fail,
        (fn) => {
          cleanup = fn;
        },
        close,
      );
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
      kind: "presets" as const,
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
    cleanup?.();
    if (!existingContext && !signal.aborted) close();
    throw error;
  } finally {
    signal.removeEventListener("abort", abort);
  }
}
