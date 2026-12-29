import { Plaything } from "@plaything/instrument";

import loom from "../assets/loom.wasm?url";
import peak from "../assets/peak.wasm?url";
import worklet from "../assets/reference.mjs?url&no-inline";
import { sounds, sources, type Source } from "./sounds";

type Failure = (error: Error) => void;

async function startSloop(index: number, volume: number, fail: Failure) {
  const player = await Plaything.create();
  try {
    const synth = player.track(1).instrument("synth");
    function select(i: number) {
      const { engine, name } = sounds.sloop[i]!;
      player.panic();
      synth.engine(engine, name);
    }
    player.addEventListener("error", (e) =>
      fail(
        new Error(e instanceof ErrorEvent ? e.message : "SLOOP audio failed"),
      ),
    );
    player.set("master", volume);
    select(index);
    return {
      select,
      volume: (gain: number) => player.set("master", gain),
      note: (pitch: number, velocity: number) =>
        velocity ? synth.noteOn(pitch, velocity) : synth.noteOff(pitch),
      close: () => player.dispose(),
    };
  } catch (error) {
    await player.dispose();
    throw error;
  }
}

async function compile(url: string, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok)
    throw new Error(`Couldn't load ${url} (${response.status})`);
  return WebAssembly.compile(await response.arrayBuffer());
}

async function startReference(
  source: "loom" | "peak",
  index: number,
  volume: number,
  fail: Failure,
  signal: AbortSignal,
) {
  const context = new AudioContext({
    sampleRate: 44100,
    latencyHint: "interactive",
  });
  const cancel = () => void context.close().catch(console.error);
  signal.addEventListener("abort", cancel, { once: true });
  const preset = (i: number) => sounds[source][i]!.id;
  try {
    const [, module] = await Promise.all([
      context.resume(),
      compile(source === "loom" ? loom : peak, signal),
      context.audioWorklet.addModule(worklet),
    ]);
    const gain = context.createGain();
    gain.gain.value = volume;
    gain.connect(context.destination);
    const node = new AudioWorkletNode(context, "lab-reference", {
      numberOfInputs: 0,
      outputChannelCount: [2],
      processorOptions: { module, source, preset: preset(index) },
    });
    // Don't enable the keys until the processor has delivered a real block.
    await new Promise<void>((resolve, reject) => {
      signal.throwIfAborted();
      signal.addEventListener("abort", () => reject(signal.reason), {
        once: true,
      });
      let ready = false;
      function failed(error: Error) {
        if (ready) fail(error);
        else reject(error);
      }
      node.onprocessorerror = () =>
        failed(new Error(`${sources[source]} audio processor failed`));
      node.port.onmessage = ({ data }) => {
        if (data === "ready") {
          ready = true;
          resolve();
        } else if (data.error) failed(new Error(data.error));
      };
      node.connect(gain);
    });
    return {
      select: (i: number) =>
        node.port.postMessage({ type: "reset", preset: preset(i) }),
      volume: (value: number) =>
        gain.gain.setTargetAtTime(value, context.currentTime, 0.005),
      note: (pitch: number, velocity: number) =>
        node.port.postMessage({ type: "note", pitch, velocity }),
      close() {
        node.onprocessorerror = null;
        node.port.onmessage = null;
        node.port.postMessage({ type: "stop" });
        node.disconnect();
        return context.close();
      },
    };
  } catch (error) {
    if (!signal.aborted) await context.close();
    throw error;
  } finally {
    signal.removeEventListener("abort", cancel);
  }
}

export function startAudio(
  source: Source,
  index: number,
  volume: number,
  fail: Failure,
  signal: AbortSignal,
) {
  return source === "sloop"
    ? startSloop(index, volume, fail)
    : startReference(source, index, volume, fail, signal);
}
