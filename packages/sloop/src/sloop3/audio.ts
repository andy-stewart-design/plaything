import type { Command } from "./commands.ts";

export type CpuLoad = {
  average: number;
  peak: number;
  overruns: number;
  coarse: boolean;
};

type Channel = { peak: number; hold: number };

export type Meters = {
  voices: number;
  left: Channel;
  right: Channel;
  reduction: number;
  momentary: number;
  shortTerm: number;
  integrated: number;
  truePeak: number;
};

type PositionReport = { positions: number[]; generation: number };
type ScoreReport = { applied: number } | { discarded: number };
export type Report =
  PositionReport | ScoreReport | { cpu: CpuLoad; meters: Meters };

type WorkletMessage =
  | "ready"
  | { error: string }
  | PositionReport
  | ScoreReport
  | (CpuLoad & Meters);

const workletUrl = new URL("../../assets/sloop3/worklet.mjs", import.meta.url);
const wasmUrl = new URL("../../assets/sloop3/sloop3.wasm", import.meta.url);

async function loadWasm() {
  const response = await fetch(wasmUrl);
  if (!response.ok)
    throw new Error(`Could not load SLOOP 3 WASM (${response.status})`);
  return WebAssembly.compile(await response.arrayBuffer());
}

export async function connect(
  master: number,
  receive: (report: Report) => void,
  fail: (message: string) => void,
) {
  const context = new AudioContext({ sampleRate: 44100 });
  let node: AudioWorkletNode | undefined;
  let closing: Promise<void> | undefined;
  let live = false;

  function dispose() {
    return (closing ??= shutdown());
  }

  async function shutdown() {
    live = false;
    try {
      if (node) {
        node.onprocessorerror = null;
        node.port.onmessage = null;
        node.port.onmessageerror = null;
        node.port.close();
        node.disconnect();
      }
    } finally {
      await context.close();
    }
  }

  try {
    if (context.sampleRate !== 44100)
      throw new Error("SLOOP 3 requires 44.1 kHz audio");
    if (!context.audioWorklet)
      throw new Error("Use HTTPS or localhost for Web Audio");
    // Start resume in the gesture, before waiting for either asset.
    const [, , module] = await Promise.all([
      context.resume(),
      context.audioWorklet.addModule(workletUrl.href),
      loadWasm(),
    ]);
    const worklet = new AudioWorkletNode(context, "sloop3", {
      numberOfInputs: 0,
      numberOfOutputs: 1,
      outputChannelCount: [2],
      processorOptions: { module, master },
    });
    node = worklet;
    await new Promise<void>((ready, reject) => {
      function onError(message: string) {
        if (live) fail(message);
        else reject(new Error(message));
      }
      worklet.onprocessorerror = () =>
        onError("SLOOP 3 audio processor failed");
      worklet.port.onmessageerror = () =>
        onError("Could not read SLOOP 3 audio report");
      worklet.port.onmessage = ({ data }: MessageEvent<WorkletMessage>) => {
        if (data === "ready") ready();
        else if ("error" in data) onError(data.error);
        else if (live) {
          if ("positions" in data || "applied" in data || "discarded" in data)
            receive(data);
          else {
            const { average, peak, overruns, coarse, ...meters } = data;
            receive({ cpu: { average, peak, overruns, coarse }, meters });
          }
        }
      };
      worklet.connect(context.destination);
    });
    live = true;
    return {
      send(command: Command) {
        if (live) worklet.port.postMessage(command);
      },
      dispose,
    };
  } catch (error) {
    // A cleanup failure must not hide the original startup error.
    await dispose().catch(() => {});
    throw error;
  }
}
