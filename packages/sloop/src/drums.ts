// SLOOP's preview_hit accepts drum-track lanes, not MIDI notes.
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

export const kits = Object.freeze(["808", "909", "Trap", "Techno"] as const);
export type Kit = (typeof kits)[number];

// preview_hit auditions SYN1–4 by index. Sequencing uses track kit IDs.
export const kitIds: Record<Kit, number> = {
  "808": 5,
  "909": 6,
  Trap: 10,
  Techno: 17,
};

export function laneFor(note: number) {
  const lane = pads.findIndex(([key]) => key === note);
  if (lane < 0) throw new RangeError(`No drum pad for MIDI note ${note}`);
  return lane;
}

// The order is the two-bit firmware encoding, not velocity order.
export const drumVelocities = Object.freeze([100, 42, 72, 127] as const);
