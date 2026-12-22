import { check } from "./check.ts";
import { drumVelocities, laneFor } from "./drums.ts";

// In firmware division order (P_SDIV).
export const divisions = Object.freeze([
  "1/4",
  "1/8",
  "1/16",
  "1/32",
  "8T",
  "16T",
  "1/2",
  "1BAR",
  "2BAR",
] as const);

export type TrackSettings = {
  length: number;
  division: (typeof divisions)[number];
  swing: number;
  level: number;
  pan: number;
  mute: boolean;
};

export type SynthTrackSettings = TrackSettings & {
  /** Milliseconds between chord notes. Positive plays low to high. */
  strum: number;
};

const defaults: TrackSettings = {
  length: 16,
  division: "1/16",
  swing: 0,
  level: 104,
  pan: 0,
  mute: false,
};

// Only destinations that survive an engine change. The preview validates
// engine-specific locks against the *rendering* engine, not the pending one.
const synthLocks = {
  level: 0,
  attack: 1,
  decay: 2,
  sustain: 3,
  release: 4,
  pan: 39,
};
const drumLocks = { pan: 39 }; // Drum level is a global, not a track parameter.

function pattern<
  T,
  Name extends string,
  Settings extends TrackSettings | SynthTrackSettings,
>(
  empty: T,
  targets: Record<Name, number>,
  settings: Settings,
  changed: () => void,
) {
  const steps: T[] = [];
  const locks: { step: number; param: number; value: number }[] = [];

  function configure(patch: Partial<Settings>) {
    for (const key of Object.keys(patch)) {
      if (!Object.hasOwn(settings, key))
        throw new RangeError(`Unknown track setting: ${key}`);
    }
    const next = { ...settings, ...patch };
    check(next.length, "Length", 1, 64);
    if (!divisions.includes(next.division))
      throw new RangeError(`Unknown division: ${next.division}`);
    check(next.swing, "Swing", 0, 100);
    if ("strum" in next) check(next.strum, "Strum", -60, 60);
    check(next.level, "Level", 0, 127);
    check(next.pan, "Pan", -64, 63);
    if (typeof next.mute !== "boolean")
      throw new TypeError("Mute must be boolean");
    settings = next;
    changed();
  }

  // Fill gaps with rests, leaving untouched tracks empty to keep snapshots small.
  function write(index: number, value: T) {
    while (steps.length < index) steps.push(empty);
    steps[index] = value;
    changed();
  }

  function lockParam(name: Name) {
    if (!Object.hasOwn(targets, name))
      throw new RangeError(`Unknown lock: ${name}`);
    return targets[name];
  }

  function step(index: number) {
    check(index, "Step", 0, 63);
    return {
      read: () => structuredClone(steps[index] ?? empty),
      clear() {
        for (let i = locks.length - 1; i >= 0; i--) {
          if (locks[i]!.step === index) locks.splice(i, 1);
        }
        write(index, empty);
      },
      lock(name: Name, value: number | null) {
        const param = lockParam(name);
        const slot = locks.findIndex(
          (l) => l.step === index && l.param === param,
        );
        if (value === null) {
          if (slot < 0) return;
          locks.splice(slot, 1);
        } else {
          if (name === "pan") check(value, name, -64, 63);
          else check(value, name, 0, 127);
          if (slot >= 0) locks[slot]!.value = value;
          else {
            if (locks.length >= 24)
              throw new RangeError("Maximum 24 locks per track");
            locks.push({ step: index, param, value });
          }
        }
        changed();
      },
      getLock(name: Name) {
        const param = lockParam(name);
        return locks.find((l) => l.step === index && l.param === param)?.value;
      },
    };
  }

  return {
    steps,
    locks,
    // Keep handles to the live track and its cells valid across a score swap.
    replace(source: {
      steps: T[];
      locks: typeof locks;
      controls: { settings: () => Settings };
    }) {
      settings = source.controls.settings();
      steps.splice(0, steps.length, ...structuredClone(source.steps));
      locks.splice(0, locks.length, ...structuredClone(source.locks));
    },
    step,
    write,
    controls: {
      settings: () => ({ ...settings }),
      configure,
      clear() {
        steps.fill(empty);
        locks.length = 0;
        changed();
      },
    },
  };
}

export type NoteOptions = {
  velocity?: number;
  ratchet?: number;
  slide?: boolean;
  accent?: boolean;
};
export type SynthStep =
  | { type: "rest" }
  | { type: "tie" }
  | ({ type: "note"; notes: number[] } & Required<NoteOptions>);

function noteStep(pitch: number | readonly number[], options: NoteOptions) {
  const notes = typeof pitch === "number" ? [pitch] : [...pitch];
  check(notes.length, "Chord size", 1, 4);
  for (const n of notes) check(n, "Note", 0, 127);
  const {
    velocity = 100,
    ratchet = 1,
    slide = false,
    accent = false,
  } = options;
  check(velocity, "Velocity", 1, 127);
  check(ratchet, "Ratchet", 1, 4);
  if (typeof slide !== "boolean" || typeof accent !== "boolean")
    throw new TypeError("Slide and accent must be boolean");
  return {
    type: "note",
    notes,
    velocity,
    ratchet,
    slide,
    accent,
  } satisfies SynthStep;
}

export function synthPattern(changed: () => void) {
  const data = pattern<SynthStep, keyof typeof synthLocks, SynthTrackSettings>(
    { type: "rest" },
    synthLocks,
    { ...defaults, strum: 0 },
    changed,
  );
  return {
    replace: data.replace,
    steps: data.steps,
    locks: data.locks,
    controls: {
      ...data.controls,
      step(index: number) {
        return {
          ...data.step(index),
          note(pitch: number | readonly number[], options: NoteOptions = {}) {
            data.write(index, noteStep(pitch, options));
          },
          tie: () => data.write(index, { type: "tie" }),
        };
      },
    },
  };
}

export type DrumOptions = {
  velocity?: (typeof drumVelocities)[number];
  ratchet?: number;
};
export type DrumHit = { note: number } & Required<DrumOptions>;

export function drumPattern(changed: () => void) {
  const data = pattern<DrumHit[], keyof typeof drumLocks, TrackSettings>(
    [],
    drumLocks,
    { ...defaults, level: 100 },
    changed,
  );
  return {
    replace: data.replace,
    steps: data.steps,
    locks: data.locks,
    controls: {
      ...data.controls,
      step(index: number) {
        const step = data.step(index);
        function without(note: number) {
          laneFor(note);
          return (data.steps[index] ?? []).filter((hit) => hit.note !== note);
        }
        return {
          ...step,
          hit(note: number, { velocity = 100, ratchet = 1 }: DrumOptions = {}) {
            if (!drumVelocities.includes(velocity))
              throw new RangeError("Drum velocity must be 42, 72, 100 or 127");
            check(ratchet, "Ratchet", 1, 4);
            data.write(index, [...without(note), { note, velocity, ratchet }]);
          },
          remove: (note: number) => data.write(index, without(note)),
        };
      },
    },
  };
}
