import factory from "../../../packages/instrument/assets/factory.json" with { type: "json" };

const sends = new Map(
  factory.engines.flatMap((engine) =>
    engine.presets.map((preset) => [preset.id, preset.sends]),
  ),
);

// Keep the requested send amounts separate from the effective levels. Zero
// stops new input; the shared algorithms can finish playing their tails.
export function sloopEditor(dsp) {
  const levels = [...sends.get(dsp.state.tracks[0].preset)];
  const muted = [false, false, false];
  return (id, value) => {
    if (id < 16) return dsp.send(["param", 0, id, value]);
    if (id < 19) levels[id - 16] = value;
    else muted[id - 19] = Boolean(value);
    dsp.send(["sends", 0, levels.map((level, i) => (muted[i] ? 0 : level))]);
  };
}
