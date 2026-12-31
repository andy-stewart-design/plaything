import factory from "../../../packages/instrument/assets/factory.json" with { type: "json" };
import {
  voiceBase,
  effectBypass,
  mixBase,
  patchBase,
  effects,
} from "../assets/sloop-edit.mjs";

// FLT and SHP are fixed modulation inputs. Label what the engine actually
// reads, not a generic filter that several of these instruments don't have.
const destinations = {
  ANALOG: ["cutoff", "pulse width"],
  DIGITAL: ["FM index", "FM index"],
  LOFI: ["tone"],
  PHASE: ["DCW", "DCW"],
  WHEEL: [],
  NOISE: ["frequency", "color"],
  VOICE: ["vowel", "buzz"],
  TRIO: ["cutoff", "pulse width"],
  PHYS: ["brightness"],
  FM6: ["mod level", "feedback"],
  SAMPLE: ["cutoff"],
  GRAIN: ["tone", "position"],
  SLICE: ["tone"],
};
const sends = ["Chorus", "Delay", "Reverb"];
const insertTypes = [
  "off",
  "soft",
  "hard",
  "fold",
  "fuzz",
  "crush",
  "phaser",
  "flanger",
  "chorus",
];
const insertKnobs = [
  ["Drive", "Tone", "Level"],
  ["Bits", "Hold", "Tone"],
  ["Rate", "Depth", "Feedback"],
];

export function controls(renderer, sound) {
  const id = renderer.state.tracks[0].preset;
  if (sound && sound.id !== id) throw new Error("SLOOP preset mismatch");
  const engine = factory.engines.find((e) =>
    e.presets.some((p) => p.id === id),
  );
  const preset = engine?.presets.find((p) => p.id === id);
  if (!preset || engine.name === "JACQUARD")
    throw new Error("Unsupported SLOOP preset");

  const dsp = renderer.dsp;
  // Read the applied patch, including defaults and recipe-specific overrides.
  function param(p, group, label, extra = {}) {
    const min = dsp.control_min(p),
      max = dsp.control_max(p);
    const value = dsp.control_value(0, p);
    if (value < min || value > max)
      throw new Error(`Invalid ${preset.name} ${label}`);
    return { id: patchBase + p, group, label, min, max, value, ...extra };
  }
  function voice(i, label, min, max, extra = {}) {
    return {
      id: voiceBase + i,
      group: "Voice",
      label,
      min,
      max,
      value: preset.voice[i],
      ...extra,
    };
  }
  function bypass(id, label) {
    return {
      id,
      group: "Bypass",
      label,
      bypass: true,
      min: 0,
      max: 1,
      value: 0,
    };
  }
  const [filter, shape] = destinations[engine.name];
  const ownEnvelope = engine.name === "FM6";
  function depths(lfo) {
    const group = lfo ? "LFO depths" : "Envelope depths";
    const fields = [
      param(lfo ? 20 : 13, group, "Pitch", {
        hint: lfo
          ? "About ±12 semitones at full depth."
          : "A separate fixed pitch decay (about 40 ms), not the amplitude ADSR.",
      }),
    ];
    if (lfo || !ownEnvelope) {
      if (filter)
        fields.push(param(lfo ? 21 : 12, group, `Filter → ${filter}`));
      if (shape) fields.push(param(lfo ? 22 : 14, group, `Shape → ${shape}`));
    }
    if (lfo && !ownEnvelope) fields.push(param(23, group, "Amplitude"));
    return fields;
  }
  const lfo = "Track LFO";
  const insert = param(36, "Insert", "Type", { choices: insertTypes });
  return [
    ...engine.controls.map((c) => ({
      id: c.id,
      group: engine.name,
      label: c.name,
      min: c.min,
      max: c.max,
      value: preset.values[c.id],
      ...(c.options ? { choices: c.options } : {}),
      hint:
        ownEnvelope && c.id >= 8 && c.id <= 11
          ? "FM6 uses its own operator envelopes; this track ADSR is inactive."
          : "Some parameters apply to new notes only.",
    })),
    ...(engine.name === "ANALOG"
      ? [
          param(34, engine.name, "Filter type", {
            choices: ["low pass", "band pass", "high pass"],
          }),
        ]
      : []),
    ...depths(false),
    ...(!ownEnvelope
      ? [param(27, "Envelope depths", "ADSR sync", { choices: ["off", "on"] })]
      : []),
    param(17, lfo, "Wave", {
      choices: ["sine", "triangle", "saw", "square", "sample & hold"],
    }),
    param(16, lfo, "Free rate", {
      display: Array.from(
        { length: 128 },
        (_, v) => `${dsp.control_hz(v).toFixed(2)} Hz`,
      ),
      hint: "Sync overrides this rate.",
    }),
    param(24, lfo, "Sync", {
      choices: [
        "off",
        "4 bars",
        "2 bars",
        "1 bar",
        "1/2",
        "1/4",
        "1/8",
        "1/8T",
        "1/16",
        "1/16T",
        "1/32",
      ],
    }),
    param(25, lfo, "Trigger", { choices: ["note", "free"] }),
    param(18, lfo, "Phase", {
      hint: "Starting phase when triggered by a note.",
    }),
    param(19, lfo, "Fade", {
      display: Array.from({ length: 128 }, (_, v) =>
        v ? `${Math.round(dsp.control_ms(v))} ms` : "off",
      ),
    }),
    param(26, lfo, "Polarity", { choices: ["bipolar", "unipolar"] }),
    ...depths(true),
    voice(0, "Mode", 0, 3, { choices: ["poly", "mono", "legato", "unison"] }),
    voice(1, "Voices", 1, 32, {
      hint: "Polyphony in poly mode; unison uses 2–8 copies.",
    }),
    voice(2, "Glide", 0, 127),
    voice(3, "Glide mode", 0, 1, { choices: ["rate", "time"] }),
    voice(4, "Note priority", 0, 2, { choices: ["last", "low", "high"] }),
    voice(5, "Unison detune", 0, 127),
    {
      id: mixBase,
      group: "Mix",
      label: "Track Level",
      min: 0,
      max: 100,
      value: 70,
    },
    {
      id: mixBase + 1,
      group: "Mix",
      label: "Pan",
      min: -100,
      max: 100,
      value: 0,
    },
    param(effects[0], "Track", "Distortion"),
    insert,
    ...["A", "B", "C"].map((label, i) =>
      param(37 + i, "Insert", label, {
        labels: {
          id: insert.id,
          value: insert.value,
          names: insertTypes.map((_, type) =>
            type === 0
              ? label
              : insertKnobs[type <= 4 ? 0 : type === 5 ? 1 : 2][i],
          ),
        },
      }),
    ),
    param(effects[1], "Insert", "Mix"),
    param(41, "Slicer", "Mode", { choices: ["off", "gate", "stutter"] }),
    param(42, "Slicer", "Pattern"),
    param(43, "Slicer", "Rate", {
      choices: ["1/8", "1/16", "1/32", "1/8T", "1/16T", "1/32T"],
    }),
    param(44, "Slicer", "Depth"),
    bypass(effectBypass, "Distortion"),
    bypass(effectBypass + 1, "Insert"),
    ...sends.map((name, i) => bypass(19 + i, name + " send")),
    ...sends.map((label, i) => ({
      id: 16 + i,
      group: "Sends",
      label,
      min: 0,
      max: 127,
      value: preset.sends[i],
      hint: "Set to zero to stop sending new audio; existing return tails continue.",
    })),
  ];
}
