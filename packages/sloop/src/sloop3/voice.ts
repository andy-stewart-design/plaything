import { check } from "../check.ts";
import { fields } from "./validate.ts";

export type VoiceSettings = {
  mode: "poly" | "mono" | "legato" | "unison";
  voices: number;
  glide: number;
  glideMode: "rate" | "time";
  notePriority: "last" | "low" | "high";
  unisonDetune: number;
};

function choice<K extends string, V extends string>(
  key: K,
  label: string,
  values: readonly V[],
) {
  return Object.freeze({
    key,
    label,
    options: Object.freeze(
      values.map((value) =>
        Object.freeze({
          value,
          label: value.charAt(0).toUpperCase() + value.slice(1),
        }),
      ),
    ),
    modulatable: false,
  });
}

function numeric<K extends string>(
  key: K,
  label: string,
  min: number,
  max: number,
) {
  return Object.freeze({ key, label, min, max, modulatable: false });
}

const modes = ["poly", "mono", "legato", "unison"] as const;
const glideModes = ["rate", "time"] as const;
const priorities = ["last", "low", "high"] as const;
const parameters = Object.freeze([
  choice("mode", "Mode", modes),
  numeric("voices", "Voices", 1, 32),
  numeric("glide", "Glide", 0, 127),
  choice("glideMode", "Glide Mode", glideModes),
  choice("notePriority", "Note Priority", priorities),
  numeric("unisonDetune", "Unison Detune", 0, 127),
]);
const keys = parameters.map(({ key }) => key);

type Setting = {
  [K in keyof VoiceSettings]: [key: K, value: VoiceSettings[K]];
}[keyof VoiceSettings];

type VoiceBytes = [number, number, number, number, number, number];

export function encodeVoice(voice: VoiceSettings): VoiceBytes {
  return [
    modes.indexOf(voice.mode),
    voice.voices,
    voice.glide,
    glideModes.indexOf(voice.glideMode),
    priorities.indexOf(voice.notePriority),
    voice.unisonDetune,
  ];
}

export function decodeVoice([
  modeId,
  voices,
  glide,
  glideModeId,
  priorityId,
  unisonDetune,
]: readonly number[]): VoiceSettings {
  const mode = modes[modeId ?? -1];
  const glideMode = glideModes[glideModeId ?? -1];
  const notePriority = priorities[priorityId ?? -1];
  if (
    !mode ||
    !glideMode ||
    !notePriority ||
    voices === undefined ||
    glide === undefined ||
    unisonDetune === undefined
  )
    throw new Error("Invalid factory voice settings");
  return { mode, voices, glide, glideMode, notePriority, unisonDetune };
}

export function sameVoice(a: VoiceSettings, b: VoiceSettings | undefined) {
  return b !== undefined && keys.every((key) => a[key] === b[key]);
}

export function voiceHandle(
  sound: { voice: VoiceSettings },
  access: () => void,
  factory: () => VoiceSettings,
  changed: () => void,
) {
  function update(next: VoiceSettings) {
    if (sameVoice(next, sound.voice)) return;
    sound.voice = next;
    changed();
  }

  function get(): VoiceSettings;
  function get<K extends keyof VoiceSettings>(key: K): VoiceSettings[K];
  function get(key?: keyof VoiceSettings) {
    access();
    if (!arguments.length) return { ...sound.voice };
    if (typeof key !== "string" || !Object.hasOwn(sound.voice, key))
      throw new RangeError(`Unknown voice setting: ${String(key)}`);
    return sound.voice[key];
  }

  function set(patch: Partial<VoiceSettings>): void;
  function set(...args: Setting): void;
  function set(...args: [Partial<VoiceSettings>] | Setting) {
    access();
    if (args.length !== 1 && typeof args[0] !== "string")
      throw new TypeError("Expected a voice setting name");
    const patch = args.length === 1 ? args[0] : { [args[0]]: args[1] };
    fields(patch, keys, "voice");
    const next = { ...sound.voice, ...patch };
    for (const parameter of parameters) {
      if ("options" in parameter) {
        const value = next[parameter.key];
        if (!parameter.options.some((option) => option.value === value))
          throw new RangeError(
            `Unknown voice ${parameter.key}: ${String(value)}`,
          );
      } else {
        check(next[parameter.key], parameter.key, parameter.min, parameter.max);
      }
    }
    update(next);
  }

  return Object.freeze({
    get,
    set,
    reset() {
      access();
      update(factory());
    },
    get parameters() {
      access();
      return parameters;
    },
  });
}
