import { check } from "../check.ts";
import { laneFor } from "../drums.ts";
import { fields, range } from "./validate.ts";

export const divisions = Object.freeze([
  "1/32",
  "16T",
  "1/16",
  "8T",
  "1/8",
  "4T",
  "1/4",
  "1/2",
  "1 bar",
  "2 bars",
] as const);

export type Condition =
  | "always"
  | "fill"
  | "notFill"
  | { chance: number; pass?: never; of?: never }
  | { pass: number; of: number; chance?: never };

type Trigger = { velocity?: number; nudge?: number; condition?: Condition };
export type HitOptions = Trigger & { duration?: never };
export type NoteOptions = Trigger & { duration?: number };

type Event = { step: number; midi: number } & Required<Trigger>;
export type TrackEvent =
  (Event & { kind: "note"; duration: number }) | (Event & { kind: "hit" });

type Kind = TrackEvent["kind"];
type Pitches = number | readonly number[];
type StepEvent<K extends Kind> = Omit<Extract<TrackEvent, { kind: K }>, "step">;
type Step<K extends Kind> = {
  read(): StepEvent<K>[];
  read(midi: number): StepEvent<K> | undefined;
  remove(midi: number): void;
  clear(): void;
};
export type SynthStep = Step<"note"> & {
  note(midi: Pitches, options?: NoteOptions): void;
};
export type DrumStep = Step<"hit"> & {
  hit(midi: Pitches, options?: HitOptions): void;
};

const ticksPerStep = 96;
const maxNudge = 47 / ticksPerStep;
const maxEvents = 128;
const hitFields = ["velocity", "nudge", "condition"];
const noteFields = [...hitFields, "duration"];

export function toTicks(steps: number) {
  const ticks = Math.round(Math.abs(steps) * ticksPerStep);
  return steps < 0 && ticks !== 0 ? -ticks : ticks;
}

function copyCondition(condition: Condition): Condition {
  if (condition === "always" || condition === "fill" || condition === "notFill")
    return condition;
  fields(condition, ["chance", "pass", "of"], "condition");
  if (condition.chance !== undefined) {
    if ("pass" in condition || "of" in condition)
      throw new TypeError("Mixed event condition");
    const { chance } = condition;
    check(chance, "chance", 10, 90);
    if (chance % 10 !== 0)
      throw new RangeError("chance must be a multiple of ten");
    return { chance };
  }
  const { pass, of } = condition;
  check(of, "of", 2, 4);
  check(pass, "pass", 1, of);
  return { pass, of };
}

function step<K extends Kind>(
  index: number,
  kind: K,
  access: () => TrackEvent[],
  changed: () => void,
) {
  check(index, "step", 0, 127);

  function validatePitch(midi: number) {
    check(midi, "MIDI pitch", 0, 127);
    if (kind === "hit") laneFor(midi);
  }

  function matches(
    event: TrackEvent,
  ): event is Extract<TrackEvent, { kind: K }> {
    return event.step === index && event.kind === kind;
  }

  function detach({
    step: omitted,
    ...event
  }: Extract<TrackEvent, { kind: K }>): StepEvent<K> {
    void omitted;
    return structuredClone(event);
  }

  function read(): StepEvent<K>[];
  function read(midi: number): StepEvent<K> | undefined;
  function read(midi?: number) {
    const events = access();
    if (arguments.length === 0) return events.filter(matches).map(detach);
    if (midi === undefined) throw new TypeError("MIDI pitch is required");
    validatePitch(midi);
    const event = events.filter(matches).find((event) => event.midi === midi);
    return event && detach(event);
  }

  function remove(midi: number) {
    const events = access();
    validatePitch(midi);
    const pos = events.findIndex(
      (event) => matches(event) && event.midi === midi,
    );
    if (pos !== -1) {
      events.splice(pos, 1);
      changed();
    }
  }

  function clear() {
    const events = access();
    const count = events.length;
    for (let i = events.length - 1; i >= 0; i--) {
      if (events[i]?.step === index) events.splice(i, 1);
    }
    if (events.length !== count) changed();
  }

  function write(midi: Pitches, options: NoteOptions = {}) {
    fields(options, kind === "note" ? noteFields : hitFields, "event options");
    const { velocity, duration, nudge, condition } = options;
    if (velocity !== undefined) check(velocity, "velocity", 1, 127);
    if (duration !== undefined)
      range(duration, "duration", 1 / ticksPerStep, 128);
    if (nudge !== undefined) range(nudge, "nudge", -maxNudge, maxNudge);
    const restriction =
      condition === undefined ? undefined : copyCondition(condition);

    if (typeof midi !== "number" && !Array.isArray(midi)) {
      throw new TypeError("Expected a MIDI pitch or an array of MIDI pitches");
    }
    const pitches: readonly number[] =
      typeof midi === "number" ? [midi] : [...midi];
    const events = access();
    const seen = new Set<number>();
    const edits: { pos: number; event: TrackEvent }[] = [];
    let count = events.length;
    for (const pitch of pitches) {
      validatePitch(pitch);
      if (seen.has(pitch))
        throw new RangeError(`Duplicate MIDI pitch ${pitch}`);
      seen.add(pitch);
      const pos = events.findIndex(
        (event) => matches(event) && event.midi === pitch,
      );
      const previous = events[pos];
      if (pos === -1) count++;
      const base = {
        step: index,
        midi: pitch,
        velocity: velocity ?? previous?.velocity ?? 100,
        nudge: nudge ?? previous?.nudge ?? 0,
        condition: restriction ?? previous?.condition ?? "always",
      } satisfies Event;
      const event: TrackEvent =
        kind === "note"
          ? {
              ...base,
              kind,
              duration:
                duration ?? (previous?.kind === "note" ? previous.duration : 1),
            }
          : { ...base, kind };
      edits.push({ pos, event });
    }
    if (count > maxEvents)
      throw new RangeError(`A track can hold at most ${maxEvents} events`);
    for (const { pos, event } of edits) {
      if (pos === -1) events.push(event);
      else events[pos] = event;
    }
    events.sort((a, b) => a.step - b.step || a.midi - b.midi);
    if (edits.length) changed();
  }

  return { read, remove, clear, write };
}

export function synthStep(
  index: number,
  access: () => TrackEvent[],
  changed: () => void,
): SynthStep {
  const { write, ...operations } = step(index, "note", access, changed);
  return { ...operations, note: write };
}

export function drumStep(
  index: number,
  access: () => TrackEvent[],
  changed: () => void,
): DrumStep {
  const { write, ...operations } = step(index, "hit", access, changed);
  return { ...operations, hit: write };
}
