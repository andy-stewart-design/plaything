import { check } from "../check.ts";
import type { Control } from "./catalog.ts";
import { fields } from "./validate.ts";

// Byte offsets from xb_dsnd_pack. Masks select fields that share a byte.
const layout = [
  {
    key: "wave",
    label: "Wave",
    byte: 0,
    options: ["Off", "Sine", "Triangle", "Square", "FM", "Bell"],
  },
  { key: "pitch", label: "Pitch", byte: 2 },
  { key: "fine", label: "Fine", byte: 3, max: 15 },
  { key: "bend", label: "Bend", byte: 4, max: 96 },
  { key: "bendTime", label: "Bend Time", byte: 5 },
  { key: "hold", label: "Hold", byte: 6, max: 255 },
  { key: "decay", label: "Decay", byte: 7 },
  { key: "toneLevel", label: "Tone Level", byte: 8 },
  { key: "secondRatio", label: "Second Ratio", byte: 9, max: 255 },
  { key: "secondLevel", label: "Second Level", byte: 10 },
  { key: "click", label: "Click", byte: 11 },
  {
    key: "noise",
    label: "Noise",
    byte: 1,
    mask: 15,
    options: ["Off", "White", "Metal", "Cymbal", "Chip"],
  },
  {
    key: "clap",
    label: "Clap",
    byte: 1,
    mask: 16,
    shift: 4,
    options: ["Off", "On"],
  },
  { key: "noiseLevel", label: "Noise Level", byte: 12 },
  { key: "noiseHold", label: "Noise Hold", byte: 13, max: 255 },
  { key: "noiseDecay", label: "Noise Decay", byte: 14 },
  { key: "highPass", label: "High Pass", byte: 18 },
  { key: "chipPitch", label: "Chip Pitch", byte: 19 },
  {
    key: "filter",
    label: "Filter",
    byte: 15,
    mask: 3,
    options: ["Off", "Low Pass", "Band Pass", "High Pass"],
  },
  {
    key: "filterTarget",
    label: "Filter Target",
    byte: 15,
    mask: 4,
    shift: 2,
    options: ["Noise", "All"],
  },
  { key: "cutoff", label: "Cutoff", byte: 16 },
  {
    key: "resonance",
    label: "Resonance",
    byte: 15,
    mask: 248,
    shift: 3,
    max: 31,
  },
  { key: "filterEnvelope", label: "Filter Env", byte: 17, min: -128 },
  { key: "drive", label: "Drive", byte: 20 },
  { key: "level", label: "Level", byte: 21, min: -128, bias: 128 },
] as const;

type PadKey = (typeof layout)[number]["key"];
export type DrumPadValues = Record<PadKey, number>;
export type DrumKitValues = { crush: number; sampleHold: number };

type Layout<K extends string> = {
  key: K;
  label: string;
  byte: number;
  min?: number;
  max?: number;
  mask?: number;
  shift?: number;
  bias?: number;
  options?: readonly string[];
};

function parameters<K extends string>(entries: readonly Layout<K>[]) {
  return entries.map(
    ({
      key,
      label,
      byte,
      min = 0,
      max,
      mask = 255,
      shift = 0,
      bias = 0,
      options,
    }) => ({
      descriptor: Object.freeze({
        key,
        label,
        min,
        max: max ?? (options ? options.length - 1 : 127),
        modulatable: false,
        ...(options && {
          options: Object.freeze(
            options.map((label, value) => Object.freeze({ value, label })),
          ),
        }),
      } satisfies Control),
      byte,
      mask,
      shift,
      bias,
    }),
  );
}

const padFields = parameters(layout);
const kitFields = parameters<keyof DrumKitValues>([
  { key: "crush", label: "Crush", byte: 0, mask: 15, max: 15 },
  {
    key: "sampleHold",
    label: "Sample Hold",
    byte: 0,
    mask: 240,
    shift: 4,
    max: 15,
  },
]);
export const kitParameters = Object.freeze(
  kitFields.map(({ descriptor }) => descriptor),
);
const padParameters = Object.freeze(
  padFields.map(({ descriptor }) => descriptor),
);

type PatchAccess = () => {
  bytes: ArrayLike<number>;
  factory: readonly number[];
};

function controls<K extends string>(
  spec: ReturnType<typeof parameters<K>>,
  access: PatchAccess,
  update: (bytes: Uint8Array) => void,
  offset: number,
) {
  const keys = spec.map(({ descriptor }) => descriptor.key);
  function read(bytes: ArrayLike<number>, field: (typeof spec)[number]) {
    const raw =
      ((bytes[offset + field.byte]! & field.mask) >> field.shift) - field.bias;
    // Level is biased by 128; filterEnvelope is stored as a signed byte.
    return field.descriptor.min < 0 && raw > 127 ? raw - 256 : raw;
  }
  function get(): Record<K, number>;
  function get(key: K): number;
  function get(key?: K) {
    const { bytes } = access();
    if (!arguments.length) {
      return Object.fromEntries(
        spec.map((field) => [field.descriptor.key, read(bytes, field)]),
      ) as Record<K, number>;
    }
    const field = spec.find(({ descriptor }) => descriptor.key === key);
    if (!field) throw new RangeError(`Unknown drum parameter: ${key}`);
    return read(bytes, field);
  }
  function set(patch: Partial<Record<K, number>>): void;
  function set(key: K, value: number): void;
  function set(key: K | Partial<Record<K, number>>, value?: number) {
    const { bytes } = access();
    const patch = typeof key === "string" ? { [key]: value } : key;
    fields(patch, keys, "drum parameters");
    const next = Uint8Array.from(bytes);
    for (const { descriptor, byte, mask, shift, bias } of spec) {
      if (!Object.hasOwn(patch, descriptor.key)) continue;
      const val = (patch as Partial<Record<K, number>>)[descriptor.key]!;
      check(val, descriptor.key, descriptor.min, descriptor.max);
      const at = offset + byte;
      next[at] = (next[at]! & ~mask) | (((val + bias) << shift) & mask);
    }
    update(next);
  }
  return { get, set };
}

export function kitControls(
  access: PatchAccess,
  update: (bytes: Uint8Array) => void,
) {
  return controls(kitFields, access, update, 0);
}

export function padControls(
  lane: number,
  access: PatchAccess,
  update: (bytes: Uint8Array) => void,
) {
  const offset = 4 + lane * 22;
  return Object.freeze({
    ...controls(padFields, access, update, offset),
    get parameters() {
      access();
      return padParameters;
    },
    reset() {
      const { bytes, factory } = access();
      const next = Uint8Array.from(bytes);
      next.set(factory.slice(offset, offset + 22), offset);
      update(next);
    },
  });
}
