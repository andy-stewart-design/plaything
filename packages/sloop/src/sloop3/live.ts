import { check } from "../check.ts";
import { laneFor } from "../drums.ts";
import { connect, type CpuLoad, type Meters, type Report } from "./audio.ts";
import { slotCommands, type Command, type Edit } from "./commands.ts";
import { defaultBpm, Score, snapshot } from "./score.ts";
import { bindSlot, type SlotState } from "./track.ts";
import { fields, range } from "./validate.ts";

const defaultMaster = 10 ** (2 / 20);
type Audio = Awaited<ReturnType<typeof connect>>;
export type LiveSettings = { bpm: number; master: number; fill: boolean };
type Setting = {
  [K in keyof LiveSettings]: [key: K, value: LiveSettings[K]];
}[keyof LiveSettings];

function liveSlot(
  index: number,
  active: () => void,
  changed: () => void,
  perform: (command: Command) => void,
) {
  let sent: SlotState | undefined;
  let dirty = true;
  let reload = false;
  const slot = bindSlot(index + 1, {
    active,
    changed(load = false) {
      dirty = true;
      // Explicitly reloading the same preset cuts voices. A state comparison
      // alone can't distinguish that action from a no-op edit.
      reload ||= load;
      changed();
    },
    synth(handle, access) {
      return Object.assign(handle, {
        noteOn(midi: number, velocity = 100) {
          access();
          check(midi, "MIDI pitch", 0, 127);
          check(velocity, "velocity", 1, 127);
          perform(["note", index, midi, velocity]);
        },
        noteOff(midi: number) {
          access();
          check(midi, "MIDI pitch", 0, 127);
          perform(["note", index, midi, 0]);
        },
      });
    },
    drums(handle, access) {
      return Object.assign(handle, {
        hit(midi: number, velocity = 100) {
          access();
          const lane = laneFor(midi);
          check(velocity, "velocity", 1, 127);
          perform(["hit", index, lane, velocity]);
        },
      });
    },
  });

  return {
    track: slot.track,
    replace(next: SlotState) {
      slot.replace(next);
      dirty = true;
      // A complete score supersedes even an unflushed explicit preset load.
      reload = false;
    },
    flush(edits: Edit[]) {
      if (!dirty) return;
      const current = slot.snapshot();
      edits.push(...slotCommands(index, current, sent, reload));
      sent = current;
      dirty = reload = false;
    },
  };
}

export type LiveTrack = ReturnType<typeof liveSlot>["track"];
export type LiveInstrument = ReturnType<LiveTrack["instrument"]>;
export type LiveSynth = Extract<LiveInstrument, { kind: "synth" }>;
export type LiveDrums = Extract<LiveInstrument, { kind: "drums" }>;

/** Live SLOOP 3 instrument. The worklet owns the DSP and the sequencer clock. */
export class Sloop extends EventTarget {
  readonly #audio: Audio;
  readonly #monitorCpu: boolean;
  #settings: LiveSettings = {
    bpm: defaultBpm,
    master: defaultMaster,
    fill: false,
  };
  #sent: LiveSettings | undefined;
  #playing = false;
  #generation = 0;
  #positions = Array<number>(8).fill(-1);
  #cpu: CpuLoad | undefined;
  #meters: Meters | undefined;
  #pending = true;
  #disposed = false;

  readonly #slots = Array.from({ length: 8 }, (_, i) =>
    liveSlot(
      i,
      () => this.#active(),
      () => this.#changed(),
      (command) => this.#perform(command),
    ),
  );

  private constructor(audio: Audio, monitorCpu: boolean) {
    super();
    this.#audio = audio;
    this.#monitorCpu = monitorCpu;
  }

  static async create(options: { monitorCpu?: boolean } = {}) {
    fields(options, ["monitorCpu"], "creation options");
    const { monitorCpu = false } = options;
    if (typeof monitorCpu !== "boolean")
      throw new TypeError("monitorCpu must be boolean");
    const audio = await connect(
      defaultMaster,
      (report) => sloop.#receive(report),
      (message) => sloop.#failed(message),
    );
    const sloop = new Sloop(audio, monitorCpu);
    try {
      sloop.#flush();
      return sloop;
    } catch (error) {
      await audio.dispose();
      throw error;
    }
  }

  #active() {
    if (this.#disposed) throw new Error("SLOOP 3 has been disposed");
  }

  // Batch synchronous edits, never performance actions. An audition or a
  // transport command must see every successful edit made before it.
  #changed() {
    if (!this.#pending) {
      this.#pending = true;
      queueMicrotask(() => this.#flush());
    }
    this.dispatchEvent(new Event("change"));
  }

  #flush() {
    if (!this.#pending || this.#disposed) return;
    this.#pending = false;
    const edits: Edit[] = [];
    const { bpm, master, fill } = this.#settings;
    if (bpm !== this.#sent?.bpm) edits.push(["tempo", bpm]);
    // The processor starts at the requested master with fill off.
    if (this.#sent && master !== this.#sent.master)
      edits.push(["master", master]);
    if (this.#sent && fill !== this.#sent.fill) edits.push(["fill", fill]);
    this.#sent = this.#settings;
    for (const slot of this.#slots) slot.flush(edits);
    // A render quantum must never see just part of a score or grouped edit.
    if (edits.length) this.#audio.send(["batch", edits]);
  }

  #perform(command: Command) {
    this.#active();
    this.#flush();
    this.#audio.send(command);
  }

  track(number: number) {
    this.#active();
    check(number, "Track", 1, this.#slots.length);
    return this.#slots[number - 1]!.track;
  }

  get(): LiveSettings;
  get<K extends keyof LiveSettings>(key: K): LiveSettings[K];
  get(key?: keyof LiveSettings) {
    if (!arguments.length) return { ...this.#settings };
    if (key === undefined || !Object.hasOwn(this.#settings, key))
      throw new RangeError(`Unknown live setting: ${key}`);
    return this.#settings[key];
  }

  set(patch: Partial<LiveSettings>): void;
  set(...args: Setting): void;
  set(...args: [Partial<LiveSettings>] | Setting) {
    this.#active();
    const patch = args.length === 1 ? args[0] : { [args[0]]: args[1] };
    fields(patch, ["bpm", "master", "fill"], "live settings");
    const next = { ...this.#settings, ...patch };
    check(next.bpm, "bpm", 40, 240);
    range(next.master, "master", 0, 2);
    if (typeof next.fill !== "boolean")
      throw new TypeError("fill must be boolean");
    this.#settings = next;
    this.#changed();
  }

  apply(score: Score) {
    this.#active();
    if (arguments.length !== 1)
      throw new RangeError("Only immediate score application is supported");
    if (!(score instanceof Score))
      throw new TypeError("Expected a SLOOP 3 Score");
    const next = score[snapshot]();
    this.#settings = { ...this.#settings, bpm: next.bpm };
    this.#slots.forEach((slot, i) => slot.replace(next.slots[i]!));
    this.#pending = true;
    this.#flush();
    this.dispatchEvent(new Event("change"));
  }

  get playing() {
    return this.#playing;
  }
  get positions() {
    return this.#positions.slice();
  }
  get cpu() {
    return this.#cpu && { ...this.#cpu };
  }
  get meters() {
    return this.#meters && structuredClone(this.#meters);
  }

  #receive(report: Report) {
    if ("positions" in report) {
      if (!this.#playing || report.generation !== this.#generation) return;
      this.#positions = report.positions;
      this.dispatchEvent(new Event("transport"));
      return;
    }
    this.#meters = report.meters;
    if (this.#monitorCpu) this.#cpu = report.cpu;
    this.dispatchEvent(new Event("meters"));
    if (this.#monitorCpu) this.dispatchEvent(new Event("cpu"));
  }

  #failed(message: string) {
    void this.dispose();
    this.dispatchEvent(new ErrorEvent("error", { message }));
  }

  resetLoudness() {
    this.#perform(["resetLoudness"]);
  }

  play() {
    this.#active();
    if (this.#playing) return;
    this.#perform(["transport", true, ++this.#generation]);
    this.#playing = true;
    this.dispatchEvent(new Event("transport"));
  }

  #stopped() {
    if (!this.#playing) return;
    this.#playing = false;
    this.#positions.fill(-1);
    this.dispatchEvent(new Event("transport"));
  }

  stop() {
    this.#active();
    if (!this.#playing) return;
    this.#perform(["transport", false]);
    this.#stopped();
  }

  panic() {
    this.#perform(["panic"]);
    this.#stopped();
  }

  dispose() {
    this.#disposed = true;
    this.#stopped();
    return this.#audio.dispose();
  }
}
