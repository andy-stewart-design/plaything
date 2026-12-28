import factory from "../../assets/sloop3/factory.json" with { type: "json" };
import type { Lfo, ParameterValue } from "./parameter.ts";
import { decodeVoice } from "./voice.ts";

export type Control = Readonly<{
  key: string;
  label: string;
  min: number;
  max: number;
  options?: readonly Readonly<{ value: number; label: string }>[];
  modulatable: boolean;
}>;

export type Sends = { chorus: number; delay: number; reverb: number };

export const engines = Object.freeze(
  factory.engines.map(({ name, presets }) =>
    Object.freeze({
      name,
      presets: Object.freeze(presets.map((preset) => preset.name)),
    }),
  ),
);
export const kits = Object.freeze(factory.kits.map(({ name }) => name));

const labels: Record<string, string> = {
  ACC: "Accent",
  ALG: "Algorithm",
  ATK: "Attack",
  BRIT: "Brightness",
  BRTH: "Breath",
  COLR: "Color",
  CRSH: "Crush",
  CUT: "Cutoff",
  DCAY: "Slice Decay",
  DEC: "Decay",
  DENS: "Density",
  DIV: "Division",
  DRFT: "Drift",
  DRV: "Drive",
  DTN: "Detune",
  DTUN: "Detune",
  EXC: "Excitation",
  FB: "Feedback",
  FREQ: "Frequency",
  IDX: "Index",
  INT2: "Interval 2",
  INT3: "Interval 3",
  KTR: "Key Tracking",
  MDEC: "Mod Decay",
  MEG: "Mod Envelope",
  MLVL: "Mod Level",
  MRAT: "Mod Ratio",
  NOIS: "Noise",
  PERC: "Percussion",
  POS: "Position",
  PW: "Pulse Width",
  R2: "Ratio 2",
  R3: "Ratio 3",
  R4: "Ratio 4",
  RAND: "Random",
  REG: "Registration",
  REL: "Release",
  RES: "Resonance",
  REV: "Reverse",
  ROTR: "Rotor",
  SPRD: "Spread",
  SRC: "Source",
  STRC: "Structure",
  STRT: "Start",
  SUS: "Sustain",
  SWP: "Sweep",
  TRK: "Tracking",
  VIB: "Vibrato",
  VMOD: "Velocity Mod",
  VOWL: "Vowel",
  VOWL2: "Vowel 2",
  WAVE2: "Wave 2",
};

type FactoryPreset = {
  id: number;
  name: string;
  values: readonly number[];
  sends: readonly number[];
  voice: readonly number[];
  routes?: readonly (readonly number[])[];
};

const catalog = factory.engines.map((engine) => ({
  ...engine,
  parameters: Object.freeze(
    engine.controls.map<Control>(({ id, name, min, max, options }) => {
      const label =
        name === "PTCH"
          ? engine.name === "FM6"
            ? "Patch"
            : "Pitch"
          : (labels[name] ?? name.charAt(0) + name.slice(1).toLowerCase());
      return Object.freeze({
        key: label
          .toLowerCase()
          .replace(/ (\w)/g, (_, letter: string) => letter.toUpperCase()),
        label,
        min,
        max,
        ...(options && {
          options: Object.freeze(
            options.map((label, i) => Object.freeze({ value: min + i, label })),
          ),
        }),
        modulatable: engine.name === "JACQUARD" && id >= 1 && id <= 5,
      });
    }),
  ),
}));

function resolve<T extends { name: string }>(
  items: readonly T[],
  selection: string,
  kind: string,
) {
  const name =
    typeof selection === "string" ? selection.trim().toUpperCase() : undefined;
  const item = items.find((item) => item.name.toUpperCase() === name);
  if (!item) throw new RangeError(`Unknown ${kind}: ${selection}`);
  return item;
}

const waves: readonly Lfo["wave"][] = ["sine", "triangle", "saw", "square"];

function decodeRoute(route: readonly number[]): ParameterValue {
  // Factory route layout: target ID, kind, endpoints, signed rate, ADSR, loop.
  const [, kind, low, high, rate, attack, decay, sustain, release, loop] =
    route;
  if (low === undefined || high === undefined)
    throw new Error("Missing factory route range");
  if (
    kind === 5 &&
    attack !== undefined &&
    decay !== undefined &&
    sustain !== undefined &&
    release !== undefined
  ) {
    return {
      type: "envelope",
      range: [low, high],
      attack,
      decay,
      sustain,
      release,
      ...(loop === 1 && { loop: true }),
    };
  }
  const wave = waves[(kind ?? 0) - 1];
  if (!wave || !rate) throw new Error("Invalid factory modulation route");
  // Native saw falls at phase zero; the public saw rises.
  const range: Lfo["range"] = wave === "saw" ? [high, low] : [low, high];
  return rate < 0
    ? { type: "lfo", wave, range, hz: -rate, mode: "free" }
    : { type: "lfo", wave, range, bars: rate, mode: "transport" };
}

function sends([chorus, delay, reverb]: readonly number[]): Sends {
  if (chorus === undefined || delay === undefined || reverb === undefined) {
    throw new Error("Missing factory sends");
  }
  return { chorus, delay, reverb };
}

// Internal IDs are not part of the public parameter descriptors.
export function synthControlIds(engineName: string) {
  const { parameters, controls } = resolve(catalog, engineName, "engine");
  return parameters.map(({ key }, i) => [key, controls[i]?.id] as const);
}

function synthFactory(engineName: string, presetName?: string) {
  const engine = resolve(catalog, engineName, "engine");
  const presets: readonly FactoryPreset[] = engine.presets;
  const preset =
    presetName === undefined
      ? presets[0]
      : resolve(presets, presetName, "preset");
  if (!preset) throw new Error(`No factory presets for ${engine.name}`);
  return { engine, preset };
}

export function synthPresetId(engineName: string, presetName: string) {
  return synthFactory(engineName, presetName).preset.id;
}

export function synthFactoryVoice(engineName: string, presetName: string) {
  return decodeVoice(synthFactory(engineName, presetName).preset.voice);
}

export function synthSound(engineName: string, presetName?: string) {
  const { engine, preset } = synthFactory(engineName, presetName);
  const values: Record<string, ParameterValue> = {};
  for (const [i, control] of engine.parameters.entries()) {
    const id = engine.controls[i]?.id;
    const value = id === undefined ? undefined : preset.values[id];
    if (value === undefined)
      throw new Error(`Missing factory value for ${control.key}`);
    const route = preset.routes?.find(([target]) => target === id);
    values[control.key] = route ? decodeRoute(route) : value;
  }
  return {
    sound: {
      kind: "synth" as const,
      engineName: engine.name,
      presetName: preset.name,
      parameters: engine.parameters,
      values,
      voice: decodeVoice(preset.voice),
    },
    sends: sends(preset.sends),
  };
}

const kitCatalog: readonly {
  id: number;
  name: string;
  sends: readonly number[];
  patch?: readonly number[];
}[] = factory.kits;

export function kitFactoryPatch(kitName: string) {
  return resolve(kitCatalog, kitName, "kit").patch;
}

export function kitPresetId(kitName: string) {
  return resolve(kitCatalog, kitName, "kit").id;
}

export function drumSound(kitName: string) {
  const kit = resolve(kitCatalog, kitName, "kit");
  return {
    sound: {
      kind: "drums" as const,
      kitName: kit.name,
      patch: null as Uint8Array | null,
    },
    sends: sends(kit.sends),
  };
}
