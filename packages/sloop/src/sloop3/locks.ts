import { check } from "../check.ts";
import { synthControlIds } from "./catalog.ts";
import type { Sound } from "./instrument.ts";
import { fields } from "./validate.ts";

export type StepLocks = Record<string, number>;
export type PatternLock = { step: number; key: string; value: number };

const trackTargets = [
  { key: "level", id: 48, min: 0, max: 127 },
  { key: "pan", id: 49, min: -64, max: 63 },
  { key: "chorus", id: 50, min: 0, max: 127 },
  { key: "delay", id: 51, min: 0, max: 127 },
  { key: "reverb", id: 52, min: 0, max: 127 },
  { key: "filter", id: 53, min: -64, max: 63 },
];

function targets(sound: Sound) {
  if (sound.kind === "drums") return trackTargets;
  const ids = new Map(synthControlIds(sound.engineName));
  return trackTargets.concat(
    sound.parameters.flatMap(({ key, min, max }) => {
      const id = ids.get(key);
      if (id === undefined || (id > 11 && id !== 15)) return [];
      // Reserve bare strip names. E.g. `filter` is bipolar strip filtering;
      // `synth.filter` is the Jacquard filter-mode control.
      const name = trackTargets.some(
        (target) => target.key.toLowerCase() === key.toLowerCase(),
      )
        ? `synth.${key}`
        : key;
      return [{ key: name, id, min, max }];
    }),
  );
}

export function compatibleLocks(locks: PatternLock[], sound: Sound) {
  const available = new Map(
    targets(sound).map((target) => [target.key, target]),
  );
  return locks.filter(({ key, value }) => {
    const target = available.get(key);
    return target && value >= target.min && value <= target.max;
  });
}

export function lockBytes(locks: PatternLock[], sound: Sound, length: number) {
  if (!locks.length) return new Uint8Array();
  const available = new Map(
    targets(sound).map((target) => [target.key, target]),
  );
  const records = locks
    .filter(({ step }) => step < length)
    .map(({ step, key, value }) => {
      const target = available.get(key);
      if (!target) throw new Error(`Missing lock target: ${key}`);
      return [step, target.id, value - target.min] as const;
    });
  records.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return Uint8Array.from(records.flat());
}

export function stepLocks(
  index: number,
  access: () => { locks: PatternLock[]; sound: Sound },
  changed: () => void,
) {
  function resolve(sound: Sound, key: string) {
    const name = typeof key === "string" ? key.trim().toLowerCase() : "";
    const target = targets(sound).find(
      (target) => target.key.toLowerCase() === name,
    );
    if (!target) throw new RangeError(`Unknown lock target: ${key}`);
    return target;
  }

  function lock(key: string, value: number): void;
  function lock(values: StepLocks): void;
  function lock(key: string | StepLocks, value?: number) {
    const { locks, sound } = access();
    const patch = typeof key === "string" ? { [key]: value } : key;
    fields(patch, null, "step locks");
    const edits = new Map<string, PatternLock>();
    for (const [name, next] of Object.entries(patch)) {
      const { key, min, max } = resolve(sound, name);
      if (edits.has(key))
        throw new RangeError(`Duplicate lock target: ${name}`);
      if (next === undefined)
        throw new TypeError(`Missing lock value: ${name}`);
      check(next, name, min, max);
      edits.set(key, { step: index, key, value: next });
    }
    const kept = locks.filter(
      ({ step, key }) => step !== index || !edits.has(key),
    );
    if (kept.length + edits.size > 32)
      throw new RangeError("A track can hold at most 32 locks");
    if (!edits.size) return;
    locks.splice(0, locks.length, ...kept, ...edits.values());
    changed();
  }

  function clear() {
    const { locks } = access();
    const kept = locks.filter(({ step }) => step !== index);
    if (kept.length === locks.length) return false;
    locks.splice(0, locks.length, ...kept);
    return true;
  }

  function unlock(): void;
  function unlock(key: string): void;
  function unlock(key?: string) {
    if (!arguments.length) {
      if (clear()) changed();
      return;
    }
    const { locks, sound } = access();
    if (key === undefined) throw new TypeError("Expected a lock target");
    const target = resolve(sound, key);
    const pos = locks.findIndex(
      ({ step, key }) => step === index && key === target.key,
    );
    if (pos === -1) return;
    locks.splice(pos, 1);
    changed();
  }

  return {
    lock,
    unlock,
    clear,
    get locks(): StepLocks {
      return Object.fromEntries(
        access()
          .locks.filter(({ step }) => step === index)
          .map(({ key, value }) => [key, value]),
      );
    },
  };
}
