import { check } from "../check.ts";
import type { Control } from "./catalog.ts";
import { fields, range } from "./validate.ts";

export type Lfo = {
  type: "lfo";
  wave: "sine" | "triangle" | "saw" | "square";
  range: readonly [number, number];
  mode?: "transport" | "free" | "note";
  phase?: number;
} & ({ bars: number; hz?: never } | { hz: number; bars?: never });

export type Envelope = {
  type: "envelope";
  range: readonly [number, number];
  attack: number;
  decay: number;
  sustain: number;
  release: number;
  loop?: boolean;
};

export type ParameterValue = number | Lfo | Envelope;

const lfoFields = ["type", "wave", "range", "mode", "phase", "bars", "hz"];
const envelopeFields = [
  "type",
  "range",
  "attack",
  "decay",
  "sustain",
  "release",
  "loop",
];

export function validateValue(control: Control, value: ParameterValue) {
  const { key, min, max, options, modulatable } = control;
  if (typeof value === "number") {
    check(value, key, min, max);
    if (options && !options.some((option) => option.value === value)) {
      throw new RangeError(`${key} is not a supported choice`);
    }
    return;
  }
  if (!modulatable) throw new TypeError(`${key} does not support modulation`);
  if (value === null || typeof value !== "object") {
    throw new TypeError(`${key} requires a number, LFO or envelope`);
  }
  fields(value, value.type === "lfo" ? lfoFields : envelopeFields, key);
  if (value.type === "lfo") {
    if (!["sine", "triangle", "saw", "square"].includes(value.wave)) {
      throw new RangeError(`${key} has an invalid LFO wave`);
    }
    const bars = Object.hasOwn(value, "bars");
    const hz = Object.hasOwn(value, "hz");
    if (bars === hz)
      throw new TypeError(`${key} LFO requires exactly one of bars or hz`);
    if (value.bars !== undefined) range(value.bars, "bars", 0.01, 32);
    else range(value.hz, "hz", 0.01, 32);
    if (
      value.mode !== undefined &&
      !["transport", "free", "note"].includes(value.mode)
    ) {
      throw new RangeError(`${key} has an invalid LFO mode`);
    }
    if (value.phase !== undefined) range(value.phase, "phase", 0, 1);
  } else if (value.type === "envelope") {
    range(value.attack, "attack", 0, 10);
    range(value.decay, "decay", 0, 10);
    range(value.sustain, "sustain", 0, 1);
    range(value.release, "release", 0, 10);
    if (value.loop !== undefined && typeof value.loop !== "boolean") {
      throw new TypeError(`${key} envelope loop must be boolean`);
    }
  } else {
    throw new TypeError(`${key} requires an LFO or envelope description`);
  }
  const endpoints = value.range;
  if (
    !Array.isArray(endpoints) ||
    endpoints.length !== 2 ||
    Object.keys(endpoints).length !== 2
  ) {
    throw new TypeError(`${key} range must contain exactly two endpoints`);
  }
  check(endpoints[0], `${key} range start`, min, max);
  check(endpoints[1], `${key} range end`, min, max);
}
