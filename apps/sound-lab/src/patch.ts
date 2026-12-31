import data from "../assets/controls.json" with { type: "json" };
import { sounds, type Sound } from "./catalog.ts";

export type Patch = { sound: Sound; edits: Record<number, number> };
// selectorId associates a dependent mode with its selector. Older descriptors
// without it belong to the first selector. resetOnSwitch opts out of retaining
// matching ID + label values when the selector changes.
export type Control = (typeof data.descriptors)[number] & {
  value: number;
  selectorId?: number;
  resetOnSwitch?: boolean;
};

const patches: Record<string, number[]> = data.patches;
// Cache each combination as well as each descriptor for stable drag identities.
function layoutFor(sound: Sound) {
  const [layout, ...overrides] = patches[sound.key]!;
  const values = data.bases[layout!]!.slice();
  for (let i = 0; i < overrides.length; i += 2)
    values[overrides[i]!] = overrides[i + 1]!;
  const all: Control[] = data.layouts[layout!]!.map((i, position) => ({
    ...data.descriptors[i]!,
    value: values[position]!,
  }));
  const selectors = all.filter((c) => c.selector);
  const cache = new Map<string, Control[]>();
  return (edits: Record<number, unknown>) => {
    const modes = selectors.map((selector) => {
      const mode = edits[selector.id] ?? selector.value;
      if (typeof mode !== "number" || !valid(selector, mode))
        throw new RangeError("Invalid mode");
      return mode;
    });
    const key = modes.join(",");
    let result = cache.get(key);
    if (!result) {
      result = all.filter((c) => {
        if (c.mode === undefined) return true;
        const index =
          c.selectorId === undefined
            ? 0
            : selectors.findIndex((selector) => selector.id === c.selectorId);
        return index >= 0 && modes[index] === c.mode;
      });
      cache.set(key, result);
    }
    return result;
  };
}

function belongsTo(c: Control, selector: Control, firstSelector?: Control) {
  return (
    c.mode !== undefined && (c.selectorId ?? firstSelector?.id) === selector.id
  );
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

// A zero mix on a factory-empty insert can be an intentional edit, rather
// than the unconfigured default. Preserve that distinction in sparse patches.
function explicitEmptyMix(sound: Sound, c: Control) {
  return (
    c.label === "Mix" &&
    c.value === 0 &&
    controls(sound).some(
      (selector) =>
        selector.group === c.group &&
        selector.resetOnSwitch &&
        selector.value === 0,
    )
  );
}

export function change(patch: Patch, control: Control, value: number) {
  if (!valid(control, value)) throw new RangeError("Invalid control value");
  const edits = { ...patch.edits };
  if (
    value === control.value &&
    !(value === 0 && explicitEmptyMix(patch.sound, control))
  )
    delete edits[control.id];
  else edits[control.id] = value;
  if (
    control.selector &&
    (patch.edits[control.id] ?? control.value) !== value
  ) {
    const previousControls = controls(patch.sound, patch.edits);
    // An initially empty insert becomes wet on first activation, matching the
    // native host. Keep this explicit so reload and copy replay the same mix.
    if (
      control.resetOnSwitch &&
      control.value === 0 &&
      (patch.edits[control.id] ?? control.value) === 0 &&
      value !== 0
    ) {
      const mix = previousControls.find(
        (c) => c.group === control.group && c.label === "Mix",
      );
      if (mix && mix.value === 0 && edits[mix.id] === undefined)
        edits[mix.id] = 127;
    }
    const firstSelector = previousControls.find((c) => c.selector);
    const old = previousControls.filter((c) =>
      belongsTo(c, control, firstSelector),
    );
    for (const c of old) delete edits[c.id];
    if (!control.resetOnSwitch) {
      for (const c of controls(patch.sound, edits)) {
        if (!belongsTo(c, control, firstSelector)) continue;
        const previous = old.find((p) => p.id === c.id && p.label === c.label);
        if (!previous) continue;
        const retained = patch.edits[c.id] ?? previous.value;
        if (retained !== c.value && valid(c, retained)) edits[c.id] = retained;
      }
    }
  }
  return { sound: patch.sound, edits };
}

// On reload send just the overrides. On a live edit send deltas, including
// factory values for any overrides that were removed.
export function changes(next: Patch, before?: Patch) {
  const result: [number, number][] = [];
  const active = controls(next.sound, next.edits);
  const firstSelector = active.find((c) => c.selector);
  const switched = new Set<number>();
  // Selectors always precede dependent writes, regardless of layout order.
  for (const c of active.filter((c) => c.selector)) {
    const value = next.edits[c.id] ?? c.value;
    if (value !== (before?.edits[c.id] ?? c.value)) {
      switched.add(c.id);
      result.push([c.id, value]);
    }
  }
  for (const c of active) {
    if (c.selector) continue;
    const value = next.edits[c.id] ?? c.value;
    const owner = c.selectorId ?? firstSelector?.id;
    if (
      value !== (before?.edits[c.id] ?? c.value) ||
      (explicitEmptyMix(next.sound, c) &&
        next.edits[c.id] === 0 &&
        before?.edits[c.id] !== 0) ||
      (c.mode !== undefined && owner !== undefined && switched.has(owner))
    )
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
        if (
          !c ||
          !valid(c, value) ||
          (value === c.value && !explicitEmptyMix(sound, c))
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
