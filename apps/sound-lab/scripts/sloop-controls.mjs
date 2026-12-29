import factory from "../../../packages/instrument/assets/factory.json" with { type: "json" };

// The packaged renderer exposes no patch getters. Its preset ID identifies the
// exact packaged factory metadata used by its native loader, before any edits.
const effects = ["Chorus", "Delay", "Reverb"];
export function controls(dsp, sound) {
  const id = dsp.state.tracks[0].preset;
  if (sound && sound.id !== id) throw new Error("SLOOP preset mismatch");
  const engine = factory.engines.find((e) =>
    e.presets.some((p) => p.id === id),
  );
  const preset = engine?.presets.find((p) => p.id === id);
  if (!preset || engine.name === "JACQUARD")
    throw new Error("Unsupported SLOOP preset");
  return [
    ...engine.controls.map((c) => ({
      id: c.id,
      group: engine.name,
      label: c.name,
      min: c.min,
      max: c.max,
      value: preset.values[c.id],
      ...(c.options ? { choices: c.options } : {}),
      hint: "Some parameters apply to new notes only.",
    })),
    ...effects.map((name, i) => ({
      id: 19 + i,
      label: name + " send",
      group: "Bypass",
      bypass: true,
      min: 0,
      max: 1,
      value: 0,
    })),
    ...effects.map((label, i) => ({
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
