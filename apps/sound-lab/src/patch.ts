import data from "../assets/controls.json" with { type: "json" };
import { sounds, type Sound } from "./catalog.ts";

export type Patch = { sound: Sound; edits: Record<number, number> };
export type Control = (typeof data.descriptors)[number] & { value: number };

const patches: Record<string, number[]> = data.patches;
export function controls(sound: Sound): Control[] {
  const [layout, ...values] = patches[sound.key]!;
  return data.layouts[layout!]!.map((i, position) => ({
    ...data.descriptors[i]!,
    value: values[position]!,
  }));
}

export function change(patch: Patch, control: Control, value: number) {
  if (!Number.isInteger(value) || value < control.min || value > control.max)
    throw new RangeError("Invalid control value");
  const edits = { ...patch.edits };
  if (value === control.value) delete edits[control.id];
  else edits[control.id] = value;
  return { sound: patch.sound, edits };
}

// On reload send just the overrides. On a live edit send deltas, including
// factory values for any overrides that were removed.
export function changes(next: Patch, before?: Patch) {
  const result: [number, number][] = [];
  for (const c of controls(next.sound)) {
    const value = next.edits[c.id] ?? c.value;
    if (value !== (before?.edits[c.id] ?? c.value)) result.push([c.id, value]);
  }
  return result;
}

// Bump for an incompatible control ID, meaning or factory bank change.
const revisions = { loom: "052be23:1", peak: "044211b:1", sloop: "74f5a83:1" };
const prefix = "sound-lab:variation:v1:";
export type Variation = Patch & { name: string };

export function readVariations(storage: Storage) {
  const items: Variation[] = [];
  let skipped = 0;
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix)) continue;
    const name = key.slice(prefix.length);
    const raw = storage.getItem(key);
    try {
      const saved: unknown = JSON.parse(raw ?? "null");
      if (
        !name.trim() ||
        !saved ||
        typeof saved !== "object" ||
        !("basis" in saved) ||
        !("revision" in saved) ||
        !("edits" in saved)
      )
        throw new Error("Invalid variation");
      const sound = sounds.find((s) => s.key === saved.basis);
      if (
        !sound ||
        saved.revision !== revisions[sound.source] ||
        !saved.edits ||
        typeof saved.edits !== "object" ||
        Array.isArray(saved.edits)
      )
        throw new Error("Incompatible variation");
      const parameters = controls(sound);
      const edits: Patch["edits"] = {};
      for (const [id, value] of Object.entries(saved.edits)) {
        const c = parameters.find((c) => String(c.id) === id);
        if (
          !c ||
          !Number.isInteger(value) ||
          value < c.min ||
          value > c.max ||
          value === c.value
        )
          throw new Error("Invalid override");
        edits[c.id] = value;
      }
      if (!Object.keys(edits).length) throw new Error("Empty variation");
      items.push({ sound, name, edits });
    } catch {
      // Do not overwrite, delete or partially replay incompatible data.
      skipped++;
    }
  }
  return { items: items.sort((a, b) => a.name.localeCompare(b.name)), skipped };
}

export function saveVariation(storage: Storage, patch: Patch, name: string) {
  const key = prefix + name.trim();
  if (!name.trim() || !Object.keys(patch.edits).length)
    throw new Error("Name and edits required.");
  if (storage.getItem(key) !== null)
    throw new Error("Choose a different variation name.");
  storage.setItem(
    key,
    JSON.stringify({
      basis: patch.sound.key,
      revision: revisions[patch.sound.source],
      edits: patch.edits,
    }),
  );
}

export function deleteVariation(storage: Storage, name: string) {
  storage.removeItem(prefix + name);
}
