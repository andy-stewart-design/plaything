import { check } from "./check.ts";
import { kits, laneFor, type Kit } from "./drums.ts";
import { Score } from "./score.ts";
import { sound } from "./sounds.ts";

export { Score };
export { arpModes, arpRates, arpOrders, type ArpSettings } from "./arp.ts";
export { drumVelocities, kits, pads, type Kit } from "./drums.ts";
export {
  divisions,
  type TrackSettings,
  type SynthTrackSettings,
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
  private version = 0;
  private latest = 0;
  // Until the worklet replies, a previous Run may already have crossed the bar.
  private readonly awaiting = new Map<number, Score>();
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

  private readonly score = new Score(this.changed);
  private readonly synths = [1, 2, 3].map((number) => {
    const send = (note: number, on: boolean) => {
      check(note, "Note", 0, 127);
      this.flush();
      this.node.port.postMessage({ type: "note", track: number - 1, note, on });
    };
    return Object.assign(this.score.track(number), {
      noteOn: (note: number) => send(note, true),
      noteOff: (note: number) => send(note, false),
    });
  });

  private constructor(node: AudioWorkletNode) {
    super();
    this.node = node;
  }

  private flush() {
    if (!this.pending) return;
    this.pending = false;
    this.node.port.postMessage({
      type: "state",
      version: this.version,
      state: this.score.preview(),
    });
  }

  get queued() {
    return this.awaiting.size > 0;
  }

  apply(score: Score, when: "immediate" | "bar" = "immediate") {
    const version = ++this.latest;
    if (when === "bar" && this.running) {
      this.flush();
      const pending = new Score();
      pending.replace(score);
      this.awaiting.set(version, pending);
      this.node.port.postMessage({
        type: "queue",
        version,
        state: pending.preview(),
      });
      this.dispatchEvent(new Event("change"));
    } else {
      this.awaiting.clear();
      this.node.port.postMessage({
        type: "replace",
        version,
        state: score.preview(),
      });
      this.activate(score, version);
    }
  }

  private activate(score: Score, version: number) {
    this.pending = false;
    this.version = version;
    this.score.replace(score);
    this.dispatchEvent(new Event("change"));
  }

  private applied(version: number) {
    const score = this.awaiting.get(version);
    if (!score) return;
    this.awaiting.delete(version);
    this.activate(score, version);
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
        if (data.discarded) sloop.awaiting.delete(data.discarded);
        if (data.applied) sloop.applied(data.applied);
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
    return this.synths[number - 1]!;
  }

  readonly drums = {
    ...this.score.drums,
    hit: (note: number, velocity = 100, kit: Kit = this.score.drums.kit()) => {
      const lane = laneFor(note);
      check(velocity, "Velocity", 1, 127);
      const index = kits.indexOf(kit);
      if (index < 0) throw new RangeError(`Unknown kit: ${kit}`);
      this.flush();
      this.node.port.postMessage({ type: "hit", kit: index, lane, velocity });
    },
  };

  bpm(value?: number) {
    return this.score.bpm(value);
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
    const pending = this.awaiting.get(this.latest);
    if (pending) this.apply(pending);
    this.dispatchEvent(new Event("transport"));
  }

  panic() {
    this.node.port.postMessage({ type: "panic" });
    if (this.running) this.stopped();
  }

  async dispose() {
    this.pending = false;
    this.awaiting.clear();
    this.node.port.onmessage = null;
    this.node.onprocessorerror = null;
    this.node.disconnect();
    this.node.port.close();
    if (this.running) this.stopped();
    if (this.node.context instanceof AudioContext)
      await this.node.context.close();
  }
}
