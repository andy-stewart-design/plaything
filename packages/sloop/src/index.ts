import { check } from "./check.ts";
import { kits, laneFor, type Kit } from "./drums.ts";
import { drumPattern, synthPattern } from "./pattern.ts";
import { previewState, previewSynth } from "./preview.ts";
import { sound, trackSound } from "./sounds.ts";

export { drumVelocities, kits, pads, type Kit } from "./drums.ts";
export {
  divisions,
  type TrackSettings,
  type SynthStep,
  type NoteOptions,
  type DrumHit,
  type DrumOptions,
} from "./pattern.ts";
export { engines, type Control } from "./sounds.ts";

// Compatibility for the original four analog controls. For current controls use track.parameters.
const analog = sound("analog").p;
export const parameters = [
  { name: "cutoff", id: 67, initial: analog[67]! },
  { name: "resonance", id: 68, initial: analog[68]! },
  { name: "attack", id: 1, initial: analog[1]! },
  { name: "release", id: 4, initial: analog[4]! },
] as const;

/** Render time as a percentage of the audio budget, across all tracks. */
export type CpuLoad = {
  readonly average: number;
  readonly peak: number;
  readonly overruns: number;
  readonly coarse: boolean;
};

export class Sloop extends EventTarget {
  private load: CpuLoad | undefined;
  private readonly node: AudioWorkletNode;
  private tempo = 90;
  private kit: Kit = "808";
  private running = false;
  private playheads = [-1, -1, -1, -1];
  private pending = true; // Send initial settings before the first render.

  // Coalesce synchronous edits into one state message. Live commands flush
  // first so a note or play request never overtakes its pattern or preset.
  private readonly changed = () => {
    if (!this.pending) {
      this.pending = true;
      queueMicrotask(() => this.flush());
    }
    this.dispatchEvent(new Event("change"));
  };

  private readonly synths = [
    sound("analog"),
    sound("digital"),
    sound("sample", "LOFI FLUTE"),
  ].map((patch, index) => {
    const pattern = synthPattern(this.changed);
    const send = (note: number, on: boolean) => {
      check(note, "Note", 0, 127);
      this.flush();
      this.node.port.postMessage({ type: "note", track: index, note, on });
    };
    return {
      patch,
      pattern,
      controls: Object.assign(
        trackSound(patch, this.changed),
        pattern.controls,
        {
          noteOn: (note: number) => send(note, true),
          noteOff: (note: number) => send(note, false),
        },
      ),
    };
  });
  private readonly rhythm = drumPattern(this.changed);

  private constructor(node: AudioWorkletNode) {
    super();
    this.node = node;
  }

  private flush() {
    if (!this.pending) return;
    this.pending = false;
    const tracks = this.synths.map(({ patch, pattern }) =>
      previewSynth(patch, pattern),
    );
    const state = previewState(this.tempo, tracks, this.rhythm, this.kit);
    this.node.port.postMessage({ type: "state", state });
  }

  static async create({ monitorCpu = false } = {}) {
    const wasmUrl = new URL("../assets/sloop-preview.wasm", import.meta.url);
    const workletUrl = new URL("../assets/preview-worklet.js", import.meta.url);
    const context = new AudioContext({
      sampleRate: 44100,
      latencyHint: "interactive",
    });
    try {
      await context.resume();
      if (context.sampleRate !== 44100)
        throw new Error("SLOOP requires 44.1 kHz audio.");
      if (!context.audioWorklet)
        throw new Error("Use HTTPS or localhost for Web Audio.");
      const [module] = await Promise.all([
        fetch(wasmUrl).then(async (response) => {
          if (!response.ok)
            throw new Error(`Could not load SLOOP WASM (${response.status}).`);
          return WebAssembly.compile(await response.arrayBuffer());
        }),
        context.audioWorklet.addModule(workletUrl.href),
      ]);
      const node = new AudioWorkletNode(context, "sloop-preview", {
        numberOfInputs: 0,
        outputChannelCount: [2],
        processorOptions: { module, monitorCpu },
      });
      const sloop = new Sloop(node);
      // The first transport report confirms that the worklet rendered a block.
      await new Promise<void>((resolve, reject) => {
        node.onprocessorerror = () =>
          reject(new Error("SLOOP failed to initialize."));
        node.port.onmessage = ({ data }) => {
          if (data.error) reject(new Error(data.error));
          else if (data.transport) resolve();
        };
        sloop.flush();
        node.connect(context.destination);
      });
      const reportError = (message: string) => {
        if (sloop.running) sloop.stopped();
        sloop.dispatchEvent(new ErrorEvent("error", { message }));
      };
      node.port.onmessage = ({ data }) => {
        if (data.error) reportError(data.error);
        if (data.cpu) {
          sloop.load = data.cpu;
          sloop.dispatchEvent(new Event("cpu"));
        }
        if (data.transport) {
          sloop.playheads = data.transport.positions;
          if (sloop.running) sloop.dispatchEvent(new Event("transport"));
        }
      };
      node.onprocessorerror = () =>
        reportError("SLOOP audio processor failed.");
      return sloop;
    } catch (error) {
      await context.close();
      throw error;
    }
  }

  track(number: number) {
    check(number, "Track", 1, 3);
    return this.synths[number - 1]!.controls;
  }

  readonly drums = {
    ...this.rhythm.controls,
    kit: (name?: Kit) => {
      if (name !== undefined && name !== this.kit) {
        if (!kits.includes(name)) throw new RangeError(`Unknown kit: ${name}`);
        this.kit = name;
        this.changed();
      }
      return this.kit;
    },
    hit: (note: number, velocity = 100, kit: Kit = this.kit) => {
      const lane = laneFor(note);
      check(velocity, "Velocity", 1, 127);
      const index = kits.indexOf(kit);
      if (index < 0) throw new RangeError(`Unknown kit: ${kit}`);
      this.flush();
      this.node.port.postMessage({ type: "hit", kit: index, lane, velocity });
    },
  };

  bpm(value?: number) {
    if (value !== undefined && value !== this.tempo) {
      check(value, "BPM", 40, 240);
      this.tempo = value;
      this.changed();
    }
    return this.tempo;
  }

  get cpu() {
    return this.load;
  }

  get playing() {
    return this.running;
  }

  get positions() {
    // Keep the last report internally: a stop/start inside one audio block
    // can leave positions unchanged, so the worklet won't repeat them.
    return this.running ? this.playheads.slice() : [-1, -1, -1, -1];
  }

  play() {
    if (this.running) return;
    this.flush();
    this.node.port.postMessage({ type: "play", on: true });
    this.running = true;
    this.dispatchEvent(new Event("transport"));
  }

  stop() {
    if (!this.running) return;
    this.node.port.postMessage({ type: "play", on: false });
    this.stopped();
  }

  private stopped() {
    this.running = false;
    this.dispatchEvent(new Event("transport"));
  }

  panic() {
    this.node.port.postMessage({ type: "panic" });
    if (this.running) this.stopped();
  }

  async dispose() {
    this.pending = false;
    this.node.port.onmessage = null;
    this.node.onprocessorerror = null;
    this.node.disconnect();
    this.node.port.close();
    if (this.running) this.stopped();
    if (this.node.context instanceof AudioContext)
      await this.node.context.close();
  }
}
