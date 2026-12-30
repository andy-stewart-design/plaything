import data from "../assets/controls.json" with { type: "json" };
import { sounds, type Sound } from "./catalog.ts";

export type Patch = { sound: Sound; edits: Record<number, number> };
export type Control = (typeof data.descriptors)[number] & { value: number };

const patches: Record<string, number[]> = data.patches;
// Keep descriptor identities stable during a drag. LOOM's five LFO bytes
// have different names, defaults and ranges depending on the selected type.
function layoutFor(sound: Sound) {
  const [layout, ...values] = patches[sound.key]!;
  const all = data.layouts[layout!]!.map((i, position) => ({
    ...data.descriptors[i]!,
    value: values[position]!,
  }));
  const selector = all.find((c) => c.selector);
  if (!selector) return () => all;
  const modes = selector.choices!.map((_, mode) =>
    all.filter((c) => c.mode === undefined || c.mode === mode),
  );
  return (edits: Record<number, unknown>) => {
    const mode = edits[selector.id] ?? selector.value;
    if (typeof mode !== "number" || !modes[mode])
      throw new RangeError("Invalid mode");
    return modes[mode];
  };
}

const layouts = new Map<string, ReturnType<typeof layoutFor>>();
export function controls(
  sound: Sound,
  edits: Record<number, unknown> = {},
): Control[] {
  let layout = layouts.get(sound.key);
  if (!layout) {
    layout = layoutFor(sound);
    layouts.set(sound.key, layout);
  }
  return layout(edits);
}

function valid(c: Control, value: number) {
  return (
    Number.isInteger(value) &&
    value >= c.min &&
    value <= c.max &&
    (!c.choices || Boolean(c.choices[value - c.min]))
  );
}

export function change(patch: Patch, control: Control, value: number) {
  if (!valid(control, value)) throw new RangeError("Invalid control value");
  const edits = { ...patch.edits };
  if (value === control.value) delete edits[control.id];
  else edits[control.id] = value;
  if (control.selector) {
    // Like LOOM's tp_keep_names, retain matching knobs only. Inactive
    // overrides must never be replayed as the new mode's unrelated fields.
    const old = controls(patch.sound, patch.edits).filter(
      (c) => c.mode !== undefined,
    );
    for (const c of old) delete edits[c.id];
    for (const c of controls(patch.sound, edits)) {
      if (c.mode === undefined) continue;
      const previous = old.find((p) => p.id === c.id && p.label === c.label);
      if (!previous) continue;
      const retained = patch.edits[c.id] ?? previous.value;
      if (retained !== c.value && valid(c, retained)) edits[c.id] = retained;
    }
  }
  return { sound: patch.sound, edits };
}

// On reload send just the overrides. On a live edit send deltas, including
// factory values for any overrides that were removed.
export function changes(next: Patch, before?: Patch) {
  const result: [number, number][] = [];
  let switched = false;
  for (const c of controls(next.sound, next.edits)) {
    const value = next.edits[c.id] ?? c.value;
    const changed = value !== (before?.edits[c.id] ?? c.value);
    // Send type first, then the complete new page, even for a return to
    // factory values: the host resets these bytes on a mode change.
    if (c.selector) switched = changed;
    if (changed || (switched && c.mode !== undefined))
      result.push([c.id, value]);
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
      const parameters = controls(sound, { ...saved.edits });
      const edits: Patch["edits"] = {};
      for (const [id, value] of Object.entries(saved.edits)) {
        const c = parameters.find((c) => String(c.id) === id);
        if (!c || !valid(c, value) || value === c.value)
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
