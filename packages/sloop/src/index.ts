// SLOOP's preview_hit accepts drum-track lanes, not MIDI notes.
export const pads = [
  [36, "Kick"],
  [35, "Kick 2"],
  [38, "Snare"],
  [39, "Clap"],
  [42, "Hat"],
  [46, "Open hat"],
  [44, "Pedal"],
  [37, "Rim"],
  [40, "Snare 2"],
  [43, "Low tom"],
  [48, "Hi tom"],
  [49, "Crash"],
  [51, "Ride"],
  [70, "Shaker"],
  [63, "Conga"],
  [56, "Cowbell"],
] as const;

export const kits = ["808", "909", "Trap", "Techno"] as const;
type Kit = (typeof kits)[number];

function check(value: number, name: string, min: number, max: number) {
  if (!Number.isInteger(value) || value < min || value > max) {
    throw new RangeError(`${name} must be an integer from ${min} to ${max}`);
  }
}

// SLOOP ANALOG uses P_E4/P_E5 for its filter, not the post-mix DJ filter.
export const parameters = [
  { name: "cutoff", id: 67, initial: 90 },
  { name: "resonance", id: 68, initial: 0 },
  { name: "attack", id: 1, initial: 10 },
  { name: "release", id: 4, initial: 60 },
] as const;

type Parameter = (typeof parameters)[number]["name"];

function parameterId(name: Parameter) {
  const parameter = parameters.find((p) => p.name === name);
  if (!parameter) throw new RangeError(`Unknown analog parameter: ${name}`);
  return parameter.id;
}

// The worklet uses forEach on this sparse array, leaving other firmware defaults intact.
function analogDefaults() {
  const tracks = Array.from({ length: 3 }, () => {
    const p: number[] = [];
    for (const { id, initial } of parameters) p[id] = initial;
    return { engine: 0, preset: 0, p, step: [], locks: [], fm6: [] };
  });
  return { g: [], sel: 0, solo: 0, tracks };
}

export class Sloop extends EventTarget {
  private readonly node: AudioWorkletNode;
  private readonly state = analogDefaults();

  private constructor(node: AudioWorkletNode) {
    super();
    this.node = node;
  }

  private sync() {
    this.node.port.postMessage({ type: "state", state: this.state });
  }

  static async create() {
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
        processorOptions: { module },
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
        sloop.sync();
        node.connect(context.destination);
      });
      node.port.onmessage = null;
      node.onprocessorerror = null;
      return sloop;
    } catch (error) {
      await context.close();
      throw error;
    }
  }

  track(number: number) {
    check(number, "Track", 1, 3);
    const values = this.state.tracks[number - 1]!.p;
    const send = (note: number, on: boolean) => {
      check(note, "Note", 0, 127);
      this.node.port.postMessage({ type: "note", track: number - 1, note, on });
    };
    return {
      get: (name: Parameter) => values[parameterId(name)]!,
      set: (name: Parameter, value: number) => {
        const id = parameterId(name);
        check(value, name, 0, 127);
        if (values[id] === value) return;
        values[id] = value;
        this.sync();
        this.dispatchEvent(new Event("change"));
      },
      noteOn: (note: number) => send(note, true),
      noteOff: (note: number) => send(note, false),
    };
  }

  readonly drums = {
    hit: (note: number, velocity = 100, kit: Kit = "808") => {
      const lane = pads.findIndex(([key]) => key === note);
      if (lane < 0) throw new RangeError(`No drum pad for MIDI note ${note}`);
      check(velocity, "Velocity", 1, 127);
      const index = kits.indexOf(kit);
      if (index < 0) throw new RangeError(`Unknown kit: ${kit}`);
      this.node.port.postMessage({ type: "hit", kit: index, lane, velocity });
    },
  };

  panic() {
    this.node.port.postMessage({ type: "panic" });
  }

  async dispose() {
    this.node.disconnect();
    this.node.port.close();
    if (this.node.context instanceof AudioContext)
      await this.node.context.close();
  }
}
