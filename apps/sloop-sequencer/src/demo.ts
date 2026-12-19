import type {
  DrumHit,
  Sloop,
  SynthStep,
  TrackSettings,
} from "@plaything/sloop";

export const tempo = 116;
export const kit = "909";
export const synths = [
  { engine: "ANALOG", preset: "ACID 303", pitch: 36, level: 86 },
  { engine: "DIGITAL", preset: "RHODES", pitch: 60, level: 72 },
  { engine: "PHASE", preset: "RESO PLUCK", pitch: 72, level: 61 },
];
export const drumIndex = synths.length;

export function initialSettings(index: number): TrackSettings {
  return {
    length: 16,
    division: "1/16",
    swing: 0,
    level: synths[index]?.level ?? 82,
    pan: 0,
    mute: false,
  };
}

function note(...notes: number[]): SynthStep {
  return {
    type: "note",
    notes,
    velocity: 100,
    ratchet: 1,
    slide: false,
    accent: false,
  };
}
const tie: SynthStep = { type: "tie" };
const lines: Record<number, SynthStep>[] = [
  {
    0: note(36),
    2: note(36),
    3: note(43),
    6: note(46),
    8: note(41),
    9: tie,
    11: note(39),
    14: note(43),
  },
  {
    1: note(55, 58, 63),
    2: tie,
    5: note(55, 58, 63),
    9: note(56, 60, 63),
    10: tie,
    13: note(56, 60, 63),
  },
  {
    0: note(72),
    4: note(79),
    7: note(75),
    10: note(77),
    12: note(72),
    15: note(70),
  },
];
const beats: Record<number, DrumHit[]> = {};
function lane(
  note: number,
  steps: number[],
  velocity: DrumHit["velocity"] = 100,
) {
  for (const i of steps) (beats[i] ??= []).push({ note, velocity, ratchet: 1 });
}
lane(36, [0, 4, 8, 12]);
lane(38, [4, 12], 72);
lane(39, [4, 12]);
lane(42, [0, 2, 3, 6, 8, 10, 11, 14], 72);
lane(46, [2, 10], 42);
lane(37, [7, 15], 72);

// The same score drives the first paint (before a user gesture) and the firmware.
export function synthStep(track: number, step: number): SynthStep {
  return lines[track][step] ?? { type: "rest" };
}
export function drumStep(step: number) {
  return beats[step] ?? [];
}

export function loadDemo(sloop: Sloop) {
  sloop.bpm(tempo);
  synths.forEach(({ engine, preset }, index) => {
    const track = sloop.track(index + 1);
    track.clear();
    track.configure(initialSettings(index));
    track.engine(engine);
    track.preset(preset);
    for (const [i, data] of Object.entries(lines[index])) {
      const step = track.step(Number(i));
      if (data.type === "note") step.note(data.notes, data);
      if (data.type === "tie") step.tie();
    }
  });
  const { drums } = sloop;
  drums.clear();
  drums.configure(initialSettings(drumIndex));
  drums.kit(kit);
  for (const [i, hits] of Object.entries(beats)) {
    for (const hit of hits) drums.step(Number(i)).hit(hit.note, hit);
  }
}
