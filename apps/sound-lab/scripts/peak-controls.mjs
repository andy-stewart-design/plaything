// IDs correspond to the explicitly selected native parameters in peak.c.
const wave = ["Sine", "Triangle", "Saw", "Pulse", "Wavetable"];
const specs = [
  ...[1, 2, 3].flatMap((n) =>
    ["Wave", "Shape", "Density", "Density detune", "Vsync"].map((label, i) => ({
      group: `Oscillator ${n}`,
      label,
      ...(i === 0 ? { choices: wave } : {}),
    })),
  ),
  ...["Oscillator 1", "Oscillator 2", "Oscillator 3", "Ring", "Noise"].map(
    (label) => ({ group: "Mixer", label }),
  ),
  ...[
    "Shape",
    "Slope",
    "Frequency",
    "Resonance",
    "Overdrive",
    "Post drive",
    "Amp envelope amount",
    "Envelope 1 amount",
    "LFO 1 amount",
    "Key tracking",
  ].map((label, i) => ({
    group: "Filter",
    label,
    ...(i === 0
      ? { choices: ["Low pass", "Band pass", "High pass"] }
      : i === 1
        ? { choices: ["12 dB", "24 dB"] }
        : {}),
  })),
  ...["Amp envelope", "Envelope 1", "Envelope 2"].flatMap((group) =>
    ["Attack", "Hold", "Decay", "Sustain", "Release"].map((label) => ({
      group,
      label,
    })),
  ),
  { group: "Voice", label: "Unison detune" },
  { group: "Voice", label: "Spread" },
  ...[
    "Distortion",
    "Chorus level",
    "Chorus rate",
    "Chorus depth",
    "Delay level",
    "Delay time",
    "Delay feedback",
    "Reverb level",
    "Reverb time",
    "Reverb size",
  ].map((label) => ({ group: "Effects", label })),
  ...["Voice drive", "Bus distortion", "Chorus", "Delay", "Reverb"].map(
    (label) => ({ group: "Bypass", label, bypass: true }),
  ),
];

export function controls(dsp) {
  return specs.map((spec, id) => ({
    id,
    ...spec,
    min: dsp.control_min(id),
    max: dsp.control_max(id),
    value: dsp.control_value(id),
  }));
}
