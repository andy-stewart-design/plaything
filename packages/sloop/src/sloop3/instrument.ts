import { laneFor } from "../drums.ts";
import {
  drumSound,
  kitFactoryPatch,
  synthFactoryVoice,
  synthSound,
  type Sends,
} from "./catalog.ts";
import { kitControls, kitParameters, padControls } from "./drum-patch.ts";
import type { PatternLock } from "./locks.ts";
import { validateValue, type ParameterValue } from "./parameter.ts";
import { drumStep, synthStep, type TrackEvent } from "./pattern.ts";
import { fields } from "./validate.ts";
import { voiceHandle } from "./voice.ts";

type Parameters = Record<string, ParameterValue>;
type SynthSound = ReturnType<typeof synthSound>["sound"];
type DrumSound = ReturnType<typeof drumSound>["sound"];
export type Sound = SynthSound | DrumSound;

export type PatternAccess = () => {
  events: TrackEvent[];
  locks: PatternLock[];
  sound: Sound;
};
type SetSends = (sends: Sends) => void;

// A sound object lives for one assignment, across preset loads of the same
// kind. Access checks that the instrument still owns this slot.
export function synthHandle(
  sound: SynthSound,
  access: PatternAccess,
  setSends: SetSends,
  changed: () => void,
) {
  function control(name: string) {
    const key = typeof name === "string" ? name.trim().toLowerCase() : "";
    const match = sound.parameters.find((p) => p.key.toLowerCase() === key);
    if (!match)
      throw new RangeError(`Unknown ${sound.engineName} parameter: ${name}`);
    return match;
  }

  function get(): Parameters;
  function get(key: string): ParameterValue;
  function get(key?: string) {
    access();
    if (!arguments.length) return structuredClone(sound.values);
    if (key === undefined) throw new TypeError("Expected a parameter name");
    return structuredClone(sound.values[control(key).key]!);
  }

  function set(values: Parameters): void;
  function set(key: string, value: ParameterValue): void;
  function set(key: string | Parameters, value?: ParameterValue) {
    access();
    const patch = typeof key === "string" ? { [key]: value } : key;
    // Parameter names are resolved against the active engine below.
    fields(patch, null, "parameters");
    const changes: Parameters = {};
    for (const [name, next] of Object.entries(patch)) {
      const parameter = control(name);
      if (Object.hasOwn(changes, parameter.key)) {
        throw new RangeError(`Duplicate parameter: ${name}`);
      }
      if (next === undefined)
        throw new TypeError(`Missing parameter value: ${name}`);
      validateValue(parameter, next);
      changes[parameter.key] = next;
    }
    Object.assign(sound.values, structuredClone(changes));
    if (Object.keys(changes).length) changed();
  }

  function engine(name: string, preset?: string) {
    access();
    const next = synthSound(name, preset);
    Object.assign(sound, next.sound);
    setSends(next.sends);
  }

  return {
    kind: "synth" as const,
    get engineName() {
      access();
      return sound.engineName;
    },
    get presetName() {
      access();
      return sound.presetName;
    },
    get parameters() {
      access();
      return sound.parameters;
    },
    engine,
    preset(name: string) {
      if (typeof name !== "string")
        throw new TypeError("Expected a preset name");
      engine(sound.engineName, name);
    },
    get,
    set,
    voice: voiceHandle(
      sound,
      access,
      () => synthFactoryVoice(sound.engineName, sound.presetName),
      changed,
    ),
    step(index: number) {
      access();
      return synthStep(index, access, changed);
    },
  };
}

const noParameters = Object.freeze([]);

export function drumHandle(
  sound: DrumSound,
  access: PatternAccess,
  setSends: SetSends,
  changed: () => void,
) {
  function factoryPatch() {
    access();
    return kitFactoryPatch(sound.kitName);
  }
  function patchAccess() {
    const factory = factoryPatch();
    if (!factory) throw new Error("Sample kits are not editable");
    return { bytes: sound.patch ?? factory, factory };
  }
  function update(bytes: Uint8Array) {
    const { factory, bytes: before } = patchAccess();
    if (bytes.every((byte, i) => byte === before[i])) return;
    sound.patch = bytes.every((byte, i) => byte === factory[i]) ? null : bytes;
    changed();
  }
  return {
    kind: "drums" as const,
    ...kitControls(patchAccess, update),
    get editable() {
      return factoryPatch() !== undefined;
    },
    get parameters() {
      return factoryPatch() ? kitParameters : noParameters;
    },
    pad(midi: number) {
      patchAccess();
      return padControls(laneFor(midi), patchAccess, update);
    },
    get kitName() {
      access();
      return sound.kitName;
    },
    kit(name: string) {
      access();
      const next = drumSound(name);
      Object.assign(sound, next.sound);
      setSends(next.sends);
    },
    step(index: number) {
      access();
      return drumStep(index, access, changed);
    },
  };
}

export type Synth = ReturnType<typeof synthHandle>;
export type Drums = ReturnType<typeof drumHandle>;
export type Instrument = Synth | Drums;
