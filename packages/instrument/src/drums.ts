export const pads = Object.freeze([
  [36, "Kick"],
  [35, "Kick 2"],
  [38, "Snare"],
  [39, "Clap"],
  [42, "Hat"],
  [46, "Open hat"],
  [44, "Pedal"],
  [37, "Rim"],
  [40, "Snare 2"],
  [43, "Low tom"],
  [48, "Hi tom"],
  [49, "Crash"],
  [51, "Ride"],
  [70, "Shaker"],
  [63, "Conga"],
  [56, "Cowbell"],
] as const);
for (const pad of pads) Object.freeze(pad);

export function laneFor(note: number) {
  const lane = pads.findIndex(([key]) => key === note);
  if (lane < 0) throw new RangeError(`No drum pad for MIDI note ${note}`);
  return lane;
}
