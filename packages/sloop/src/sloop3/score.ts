import { check } from "../check.ts";
import { createSlot } from "./track.ts";
import { fields } from "./validate.ts";

export type ScoreSettings = { bpm: number };
export const defaultBpm = 90;

// Internal copy boundary shared with the live player, not a user-facing
// serialization format.
export const snapshot = Symbol("score snapshot");

/** Editable SLOOP 3 composition. No transport, audio context or live input. */
export class Score {
  readonly #slots = Array.from({ length: 8 }, (_, i) => createSlot(i + 1));
  #bpm = defaultBpm;

  track(number: number) {
    check(number, "Track", 1, this.#slots.length);
    return this.#slots[number - 1]!.track;
  }

  get(): ScoreSettings;
  get(key: "bpm"): number;
  get(key?: "bpm") {
    if (!arguments.length) return { bpm: this.#bpm };
    if (key !== "bpm") throw new RangeError(`Unknown score setting: ${key}`);
    return this.#bpm;
  }

  set(patch: Partial<ScoreSettings>): void;
  set(key: "bpm", value: number): void;
  set(key: "bpm" | Partial<ScoreSettings>, value?: number) {
    const patch = typeof key === "string" ? { [key]: value } : key;
    fields(patch, ["bpm"], "score");
    if (patch.bpm !== undefined) {
      check(patch.bpm, "bpm", 40, 240);
      this.#bpm = patch.bpm;
    }
  }

  [snapshot]() {
    return {
      bpm: this.#bpm,
      slots: this.#slots.map((slot) => slot.snapshot()),
    };
  }

  replace(source: Score) {
    if (source === this) return;
    const { bpm, slots } = source[snapshot]();
    this.#bpm = bpm;
    this.#slots.forEach((slot, i) => slot.replace(slots[i]!));
  }
}
