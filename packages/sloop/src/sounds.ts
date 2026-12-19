import factory from "../assets/factory.json" with { type: "json" };

// IDs are the positions in the firmware tables, not the editor's category order.
export const engines = factory.engines.map(({ name, presets }) => ({
  name,
  presets: presets.map((preset) => preset.name),
}));

function resolve(
  items: { name: string }[],
  selection: string | number,
  kind: string,
) {
  if (
    typeof selection === "number" &&
    Number.isInteger(selection) &&
    items[selection]
  )
    return selection;
  if (typeof selection === "string") {
    const name = selection.trim().toUpperCase();
    const index = items.findIndex((item) => item.name.toUpperCase() === name);
    if (index !== -1) return index;
  }
  throw new RangeError(`Unknown ${kind}: ${selection}`);
}

const fm6Slot = 70;

// The preview worklet uploads a packed voice on *every* sound change.
// Use a complete record even on non-FM6 tracks so the transfer buffer is never stale.
function voice(engine: number, p: number[]) {
  const slot = factory.engines[engine]!.name === "FM6" ? p[fm6Slot]! : 0;
  return factory.fm6[slot]!;
}

export function sound(
  engineName: string | number,
  presetName: string | number = 0,
) {
  const engine = resolve(factory.engines, engineName, "engine");
  const { presets } = factory.engines[engine]!;
  const preset = resolve(presets, presetName, "preset");
  const p = presets[preset]!.p.slice();
  return { engine, preset, p, fm6: voice(engine, p), step: [], locks: [] };
}

type Sound = ReturnType<typeof sound>;

// Keep the existing analog API; give the other engine controls readable names.
const names: Record<string, string> = {
  CUT: "cutoff",
  RES: "resonance",
  DTN: "detune",
  NOIS: "noise",
  DRV: "drive",
  KTR: "key tracking",
  ALG: "algorithm",
  IDX: "index",
  FB: "feedback",
  MDEC: "mod decay",
  CRSH: "crush",
  SWP: "sweep",
  VIB: "vibrato",
  "WAV#": "wave number",
  DCY: "chip decay",
  VOWL: "vowel",
  VOWL2: "vowel 2",
  BRTH: "breath",
  RAND: "random",
  INT2: "interval 2",
  INT3: "interval 3",
  PW: "pulse width",
  REG: "registration",
  ROTR: "rotor",
  PERC: "percussion",
  SRC: "source",
  POS: "position",
  DENS: "density",
  SPRD: "spread",
  MLVL: "mod level",
  MRAT: "mod ratio",
  MEG: "mod envelope",
  VMOD: "velocity mod",
  DTUN: "detune",
  STRC: "structure",
  BRIT: "brightness",
  CHRD: "chord",
  HARM: "harmonics",
  COLR: "color",
  FREQ: "frequency",
  TRK: "tracking",
  DRFT: "drift",
  LEN: "length",
  CLK: "clock",
};

const envelope = ["attack", "decay", "sustain", "release"].map((name, i) => ({
  name,
  id: i + 1,
  min: 0,
  max: 127,
}));

export type Control = {
  name: string;
  id: number;
  min: number;
  max: number;
  options?: readonly string[];
};

export function controls(track: Sound) {
  const engine = factory.engines[track.engine]!;
  const result: Control[] = [];
  for (const base of engine.controls) {
    const variant = engine.variants.find(
      (v) => v.control.id === base.id && track.p[v.key] === v.value,
    );
    const { id, label, min, max, options } = variant?.control ?? base;
    if (label === "-" || min === max) continue;
    // The preview has no imported FM6 banks or user sample slots.
    const count =
      engine.name === "FM6" && id === fm6Slot
        ? factory.fm6.length
        : options?.indexOf("USR1");
    const limited = count !== undefined && count > 0;
    const name =
      label === "PTCH"
        ? engine.name === "FM6"
          ? "patch"
          : "pitch"
        : (names[label] ?? label.toLowerCase());
    result.push({
      id,
      name,
      min,
      max: limited ? min + count - 1 : max,
      options: limited ? options?.slice(0, count) : options,
    });
  }
  return result.concat(envelope);
}

export function trackSound(track: Sound, changed: () => void) {
  function parameter(name: string) {
    const control = controls(track).find((c) => c.name === name);
    if (!control) throw new RangeError(`Unknown parameter: ${name}`);
    return control;
  }

  function load(next: Sound) {
    Object.assign(track, next);
    changed();
  }

  return {
    get engineName() {
      return engines[track.engine]!.name;
    },
    get presetName() {
      return engines[track.engine]!.presets[track.preset]!;
    },
    get parameters() {
      return controls(track);
    },
    engine: (name: string | number) => load(sound(name)),
    preset: (name: string | number) => load(sound(track.engine, name)),
    get: (name: string) => track.p[parameter(name).id]!,
    set: (name: string, value: number) => {
      const { id, min, max } = parameter(name);
      if (!Number.isInteger(value) || value < min || value > max)
        throw new RangeError(
          `${name} must be an integer from ${min} to ${max}`,
        );
      if (track.p[id] === value) return;
      track.p[id] = value;
      if (id === fm6Slot) track.fm6 = voice(track.engine, track.p);
      changed();
    },
  };
}
