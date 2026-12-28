import { laneFor } from "../drums.ts";
import {
  kitPresetId,
  synthControlIds,
  synthPresetId,
  synthSound,
} from "./catalog.ts";
import { lockBytes } from "./locks.ts";
import type { Lfo, ParameterValue } from "./parameter.ts";
import { divisions, toTicks, type Condition } from "./pattern.ts";
import type { SlotState } from "./track.ts";
import { encodeVoice, sameVoice } from "./voice.ts";

type Mixer = { level: number; pan: number; mute: boolean };
type Pattern = {
  length: number;
  division: number;
  bytes: Uint8Array;
  swing: number;
  locks: Uint8Array;
};
type LfoSource = [number, number, number, number, number, number];
type EnvelopeSource = [
  5,
  number,
  number,
  0,
  number,
  number,
  number,
  number,
  0 | 1,
];

export type Command =
  | ["batch", Edit[], number?]
  | ["queue" | "replace", number, ReturnType<typeof scoreCommands>]
  | ["transport", true, number]
  | ["transport", false]
  | ["panic"]
  | ["resetLoudness"]
  | ["note", number, number, number, number?]
  | ["hit", number, number, number, number?];

export type Edit =
  | ["master", number]
  | ["fill", boolean]
  | ["tempo", number]
  | ["swing", number]
  | ["preset", number, number]
  | ["drumPatch", number, Uint8Array | null]
  | ["param", number, number, number]
  | ["voice", number, ReturnType<typeof encodeVoice>]
  | ["sends", number, [number, number, number]]
  | ["mixer", number, Mixer]
  | ["pattern", number, Pattern]
  | ["lfo", number, number, LfoSource]
  | ["modulate", number, number, EnvelopeSource];

const waves = { sine: 1, triangle: 2, saw: 3, square: 4 };
const modes = { transport: 1, free: 2, note: 3 };

function mode(value: Lfo) {
  return value.mode ?? (value.bars === undefined ? "free" : "transport");
}

function phase(value: Lfo) {
  return value.phase === 1 ? 0 : (value.phase ?? 0);
}

function sameValue(a: ParameterValue, b: ParameterValue | undefined) {
  if (typeof a === "number" || typeof b === "number" || b === undefined)
    return a === b;
  if (a.range[0] !== b.range[0] || a.range[1] !== b.range[1]) return false;
  if (a.type === "lfo" && b.type === "lfo") {
    return (
      a.wave === b.wave &&
      a.bars === b.bars &&
      a.hz === b.hz &&
      mode(a) === mode(b) &&
      phase(a) === phase(b)
    );
  }
  return (
    a.type === "envelope" &&
    b.type === "envelope" &&
    a.attack === b.attack &&
    a.decay === b.decay &&
    a.sustain === b.sustain &&
    a.release === b.release &&
    (a.loop ?? false) === (b.loop ?? false)
  );
}

function parameterCommand(
  index: number,
  id: number,
  value: ParameterValue,
): Edit {
  // Native param writes clear any route on the target, even at the hidden knob value.
  if (typeof value === "number") return ["param", index, id, value];
  const [from, to] = value.range;
  if (value.type === "lfo") {
    const period = value.bars ?? -value.hz;
    return [
      "lfo",
      index,
      id,
      [waves[value.wave], from, to, period, modes[mode(value)], phase(value)],
    ];
  }
  return [
    "modulate",
    index,
    id,
    [
      5,
      from,
      to,
      0,
      value.attack,
      value.decay,
      value.sustain,
      value.release,
      value.loop ? 1 : 0,
    ],
  ];
}

function conditionByte(condition: Condition) {
  if (condition === "always") return 0;
  if (condition === "fill") return 1;
  if (condition === "notFill") return 2;
  if (condition.chance !== undefined) return 0x40 + condition.chance / 10;
  return 0x80 + condition.of * 8 + condition.pass - 1;
}

function patternBytes({ settings: { length }, events }: SlotState) {
  const visible = events.filter(({ step }) => step < length);
  const bytes = new Uint8Array(visible.length * 8);
  const records = new DataView(bytes.buffer);
  const loop = toTicks(length);
  visible.forEach((event, i) => {
    const at = i * 8;
    const start = (toTicks(event.step) + toTicks(event.nudge) + loop) % loop;
    records.setUint16(at, start, true);
    records.setUint16(
      at + 2,
      toTicks(event.kind === "note" ? event.duration : 1),
      true,
    );
    records.setUint8(
      at + 4,
      event.kind === "note" ? event.midi : laneFor(event.midi),
    );
    records.setUint8(at + 5, event.velocity);
    records.setUint8(at + 6, conditionByte(event.condition));
    records.setUint8(
      at + 7,
      event.ratchet |
        (event.accent ? 32 : 0) |
        (event.kind === "note" && event.slide ? 16 : 0),
    );
  });
  return bytes;
}

// The receiver may be on a different score by the time this arrives.
// Send both the fresh-preset edits and the defaults needed to undo live
// edits if the same preset is still playing. Never reload it just to reset.
export function scoreCommands({
  bpm,
  swing,
  slots,
}: {
  bpm: number;
  swing: number;
  slots: SlotState[];
}) {
  const tracks = slots.map((slot, index) => {
    const defaults: Edit[] = [];
    const edits = slotCommands(index, slot, undefined, false, defaults);
    return { drums: slot.sound.kind === "drums", edits, defaults };
  });
  return { bpm, swing, tracks };
}

export function slotCommands(
  index: number,
  current: SlotState,
  previous?: SlotState,
  reload = false,
  defaults?: Edit[],
) {
  const commands: Edit[] = [];
  const {
    sound,
    settings: { length, division, level, pan, mute, sends, swing },
  } = current;
  const before = previous?.sound;
  const prior = previous?.settings;
  const kindChanged = before?.kind !== sound.kind;
  let presetLoaded = false;
  let sendBaseline = prior?.sends;

  if (sound.kind === "synth") {
    const load =
      reload ||
      before?.kind !== "synth" ||
      before.engineName !== sound.engineName ||
      before.presetName !== sound.presetName;
    const factory = load
      ? synthSound(sound.engineName, sound.presetName)
      : undefined;
    if (factory) {
      presetLoaded = true;
      commands.push([
        "preset",
        index,
        synthPresetId(sound.engineName, sound.presetName),
      ]);
      sendBaseline = factory.sends;
    }
    const baseline =
      factory?.sound.values ??
      (before?.kind === "synth" ? before.values : undefined);
    const voiceBaseline =
      factory?.sound.voice ??
      (before?.kind === "synth" ? before.voice : undefined);
    const voiceTarget = sameVoice(sound.voice, voiceBaseline)
      ? defaults
      : commands;
    voiceTarget?.push(["voice", index, encodeVoice(sound.voice)]);
    for (const [key, id] of synthControlIds(sound.engineName)) {
      const value = sound.values[key];
      if (id === undefined || value === undefined) continue;
      const target = sameValue(value, baseline?.[key]) ? defaults : commands;
      target?.push(parameterCommand(index, id, value));
    }
  } else {
    const load =
      reload || before?.kind !== "drums" || before.kitName !== sound.kitName;
    if (load) {
      presetLoaded = true;
      commands.push(["preset", index, kitPresetId(sound.kitName)]);
      // A native kit load retains the previous strip's sends, even for a dry kit.
      sendBaseline = undefined;
    }
    const baseline = load ? null : before.patch;
    if (sound.patch && (!baseline || !sameBytes(sound.patch, baseline))) {
      commands.push(["drumPatch", index, sound.patch]);
    } else if (!sound.patch && baseline) {
      commands.push(["drumPatch", index, null]);
    }
  }

  const sameSends =
    sends.chorus === sendBaseline?.chorus &&
    sends.delay === sendBaseline.delay &&
    sends.reverb === sendBaseline.reverb;
  const target = sameSends ? defaults : commands;
  target?.push(["sends", index, [sends.chorus, sends.delay, sends.reverb]]);
  if (level !== prior?.level || pan !== prior.pan || mute !== prior.mute) {
    commands.push([
      "mixer",
      index,
      {
        level: (level * 100) / 127,
        pan: (pan * 100) / (pan < 0 ? 64 : 63),
        mute,
      },
    ]);
  }
  const bytes = patternBytes(current);
  const locks = lockBytes(current.locks, sound, length);
  if (
    !previous ||
    kindChanged ||
    length !== prior?.length ||
    division !== prior.division ||
    swing !== prior.swing ||
    (presetLoaded && locks.length > 0) ||
    !sameBytes(bytes, patternBytes(previous)) ||
    !sameBytes(locks, lockBytes(previous.locks, previous.sound, length))
  ) {
    commands.push([
      "pattern",
      index,
      { length, division: divisions.indexOf(division), bytes, swing, locks },
    ]);
  }
  return commands;
}

function sameBytes(a: Uint8Array, b: Uint8Array) {
  return a.length === b.length && a.every((byte, i) => byte === b[i]);
}
