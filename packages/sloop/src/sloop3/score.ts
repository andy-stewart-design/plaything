import { check } from "../check.ts";
import { createSlot } from "./track.ts";
import { fields } from "./validate.ts";

export type ScoreSettings = { bpm: number; swing: number };
export const defaultBpm = 90;

// Internal copy boundary shared with the live player, not a user-facing
// serialization format.
export const snapshot = Symbol("score snapshot");

/** Editable SLOOP 3 composition. No transport, audio context or live input. */
export class Score {
  readonly #slots = Array.from({ length: 8 }, (_, i) => createSlot(i + 1));
  #settings: ScoreSettings = { bpm: defaultBpm, swing: 0 };

  track(number: number) {
    check(number, "Track", 1, this.#slots.length);
    return this.#slots[number - 1]!.track;
  }

  get(): ScoreSettings;
  get(key: keyof ScoreSettings): number;
  get(key?: keyof ScoreSettings) {
    if (!arguments.length) return { ...this.#settings };
    if (key === undefined || !Object.hasOwn(this.#settings, key))
      throw new RangeError(`Unknown score setting: ${key}`);
    return this.#settings[key];
  }

  set(patch: Partial<ScoreSettings>): void;
  set(key: keyof ScoreSettings, value: number): void;
  set(key: keyof ScoreSettings | Partial<ScoreSettings>, value?: number) {
    const patch = typeof key === "string" ? { [key]: value } : key;
    fields(patch, ["bpm", "swing"], "score");
    const next = { ...this.#settings, ...patch };
    check(next.bpm, "bpm", 40, 240);
    check(next.swing, "swing", 0, 100);
    this.#settings = next;
  }

  [snapshot]() {
    return {
      ...this.#settings,
      slots: this.#slots.map((slot) => slot.snapshot()),
    };
  }

  replace(source: Score) {
    if (source === this) return;
    const { slots, ...settings } = source[snapshot]();
    this.#settings = settings;
    this.#slots.forEach((slot, i) => slot.replace(slots[i]!));
  }
}
