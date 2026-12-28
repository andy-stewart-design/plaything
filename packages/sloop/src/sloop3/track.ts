import { check } from "../check.ts";
import { drumSound, synthSound, type Sends } from "./catalog.ts";
import {
  drumHandle,
  synthHandle,
  type Drums,
  type Instrument,
  type Sound,
  type Synth,
} from "./instrument.ts";
import { compatibleLocks, type PatternLock } from "./locks.ts";
import { divisions, type TrackEvent } from "./pattern.ts";
import { fields } from "./validate.ts";

export type TrackSettings = {
  length: number;
  division: (typeof divisions)[number];
  swing: number;
  level: number;
  pan: number;
  mute: boolean;
  sends: Sends;
};

type Edits = Partial<Omit<TrackSettings, "sends">> & { sends?: Partial<Sends> };

type Setting = {
  [K in keyof Edits]-?: [key: K, value: Required<Edits>[K]];
}[keyof Edits];

function configure(settings: TrackSettings, patch: Edits) {
  fields(patch, Object.keys(settings), "track");
  const next = { ...settings, ...patch, sends: settings.sends };
  check(next.length, "length", 1, 128);
  if (!divisions.includes(next.division))
    throw new RangeError(`Unknown division: ${next.division}`);
  check(next.swing, "swing", 0, 100);
  check(next.level, "level", 0, 127);
  check(next.pan, "pan", -64, 63);
  if (typeof next.mute !== "boolean")
    throw new TypeError("mute must be boolean");
  if (patch.sends !== undefined) {
    fields(patch.sends, Object.keys(settings.sends), "sends");
    next.sends = { ...settings.sends, ...patch.sends };
    for (const [key, value] of Object.entries(next.sends))
      check(value, key, 0, 127);
  }
  return next;
}

function initial(kind: Instrument["kind"]) {
  return kind === "synth" ? synthSound("analog", "INIT") : drumSound("808");
}

// Attach audition methods before freezing a live handle. Detached handles
// have neither these methods nor a reference to an audio connection.
export function bindSlot<S extends Synth, D extends Drums>(
  number: number,
  binding: {
    synth: (handle: Synth, access: () => void) => S;
    drums: (handle: Drums, access: () => void) => D;
    active?: () => void;
    changed?: (reload?: boolean) => void;
  },
) {
  const changed = binding.changed ?? (() => {});
  const first = initial(number === 8 ? "drums" : "synth");
  let sound: Sound = first.sound;
  let settings: TrackSettings = {
    length: 16,
    division: "1/16",
    swing: 0,
    level: 89,
    pan: 0,
    mute: false,
    sends: first.sends,
  };
  let events: TrackEvent[] = [];
  let locks: PatternLock[] = [];

  function bind(assigned: Sound) {
    function access() {
      binding.active?.();
      if (assigned !== sound)
        throw new Error(
          `Track ${number} was reassigned; get its current instrument`,
        );
      return { events, locks, sound };
    }
    function loaded(sends: Sends) {
      locks = compatibleLocks(locks, sound);
      settings.sends = sends;
      changed(true);
    }
    return assigned.kind === "synth"
      ? Object.freeze(
          binding.synth(synthHandle(assigned, access, loaded, changed), access),
        )
      : Object.freeze(
          binding.drums(drumHandle(assigned, access, loaded, changed), access),
        );
  }

  let current = bind(sound);
  function instrument(): S | D;
  function instrument(kind: "synth"): S;
  function instrument(kind: "drums"): D;
  function instrument(kind: Instrument["kind"]): S | D;
  function instrument(kind?: Instrument["kind"]) {
    binding.active?.();
    if (!arguments.length || kind === current.kind) return current;
    if (kind !== "synth" && kind !== "drums") {
      throw new RangeError(`Unknown instrument: ${kind}`);
    }
    const next = initial(kind);
    sound = next.sound;
    settings.sends = next.sends;
    events = [];
    locks = [];
    current = bind(sound);
    changed(true);
    return current;
  }

  function get(): TrackSettings;
  function get<K extends keyof TrackSettings>(key: K): TrackSettings[K];
  function get(key?: keyof TrackSettings) {
    if (!arguments.length) return structuredClone(settings);
    if (key === undefined || !Object.hasOwn(settings, key)) {
      throw new RangeError(`Unknown track setting: ${key}`);
    }
    return structuredClone(settings[key]);
  }

  function set(patch: Edits): void;
  function set(...args: Setting): void;
  function set(...args: [Edits] | Setting) {
    binding.active?.();
    const patch = args.length === 1 ? args[0] : { [args[0]]: args[1] };
    settings = configure(settings, patch);
    changed();
  }

  const track = Object.freeze({
    get,
    set,
    instrument,
    get events() {
      return structuredClone(events);
    },
    clear() {
      binding.active?.();
      if (!events.length && !locks.length) return;
      events = [];
      locks = [];
      changed();
    },
  });

  // Copy editable data only. Frozen catalog metadata can be shared.
  function snapshot() {
    const patch =
      sound.kind === "synth"
        ? {
            ...sound,
            values: structuredClone(sound.values),
            voice: { ...sound.voice },
          }
        : { ...sound, patch: sound.patch?.slice() ?? null };
    return {
      sound: patch,
      settings: get(),
      events: structuredClone(events),
      locks: structuredClone(locks),
    };
  }

  function replace(next: ReturnType<typeof snapshot>) {
    if (next.sound.kind === sound.kind) {
      Object.assign(sound, next.sound);
    } else {
      sound = next.sound;
      current = bind(sound);
    }
    settings = next.settings;
    events = next.events;
    locks = next.locks;
  }

  return { track, snapshot, replace };
}

export function createSlot(number: number) {
  return bindSlot(number, {
    synth: (handle) => handle,
    drums: (handle) => handle,
  });
}

export type Track = ReturnType<typeof createSlot>["track"];
export type SlotState = ReturnType<ReturnType<typeof createSlot>["snapshot"]>;
