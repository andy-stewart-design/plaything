import { createMemo, createSignal, onCleanup, createEffect } from "solid-js";
import {
  startAudio,
  fullPresets,
  recipes,
  type DryPatch,
  type Recipe,
  type Pair,
  type Slot,
} from "./audio";
import { sounds, type Sound } from "./catalog";
import { connectMidi } from "./midi";
import {
  change,
  controls,
  readVariations,
  saveVariation,
  deleteVariation,
  type Patch,
  type Control,
  type Variation,
} from "./patch";
import {
  collectionNames,
  emptyLibrary,
  entry,
  readLibrary,
  saveLibrary,
  updateEntry,
  type Entry,
} from "./library";
import trims from "../assets/trims.json" with { type: "json" };

const measured: Record<string, number> = trims;
const initial = (key: string) => sounds.find((sound) => sound.key === key)!;

function loadLibrary() {
  try {
    return { library: readLibrary(), error: "" };
  } catch (reason) {
    return { library: emptyLibrary(), error: String(reason) };
  }
}

function loadVariations() {
  try {
    return { ...readVariations(localStorage), error: "" };
  } catch (reason) {
    return { items: [] as Variation[], skipped: 0, error: String(reason) };
  }
}

function loadBpm() {
  try {
    const raw = localStorage.getItem("sound-lab:bpm:v1");
    const value = raw === null ? NaN : Number(raw);
    return Number.isInteger(value) && value >= 40 && value <= 240 ? value : 120;
  } catch {
    return 120;
  }
}

export function createSession() {
  const [pair, setPair] = createSignal<Pair>([
    { sound: initial("loom:35"), edits: {} },
    { sound: initial("peak:118"), edits: {} },
  ]);
  const [catalogSlot, setCatalogSlot] = createSignal<Slot>(0);
  const [runtimeMode, setRuntimeMode] = createSignal(false);
  const [side, setSide] = createSignal<Slot>(1);
  const [comparisonMode, setComparisonModeValue] = createSignal<
    "parts" | "analog-dry" | "full"
  >("parts");
  const [fullPreset, setFullPresetValue] = createSignal(fullPresets[0]!);
  const [fullDelayEdit, setFullDelayEdit] = createSignal<number | undefined>(
    undefined,
  );
  const factoryDelay = () => fullPreset().delay;
  const fullDelay = () => fullDelayEdit() ?? factoryDelay();
  function setComparisonMode(value: "parts" | "analog-dry" | "full") {
    if (starting() || live()) return;
    setComparisonModeValue(value);
  }
  function setFullPreset(id: number) {
    if (starting()) return;
    const preset = fullPresets.find((entry) => entry.id === id);
    if (!preset) return;
    setFullPresetValue(preset);
    setFullDelayEdit(undefined);
    if (player?.kind === "full") player.loadPreset(id, sounding);
  }
  function setFullDelay(value: number) {
    if (
      comparisonMode() !== "full" ||
      !Number.isInteger(value) ||
      value < 0 ||
      value > 127 ||
      starting()
    )
      return;
    setFullDelayEdit(value === factoryDelay() ? undefined : value);
    if (player?.kind === "full") player.delay(value);
  }
  const resetFullDelay = () => setFullDelay(factoryDelay());
  const [solo, setSolo] = createSignal<number | null>(0);
  const factory = (preset: Recipe) => ({ preset, value: recipes[preset] });
  const [parts, setParts] = createSignal<DryPatch[]>([
    factory("TRAP PLUCK"),
    factory("WARM PAD"),
    factory("rayon"),
  ]);
  const slot = () => (runtimeMode() ? side() : catalogSlot());
  const setSlot = (target: Slot) =>
    runtimeMode() ? setSide(target) : setCatalogSlot(target);
  const patch = () => pair()[catalogSlot()];
  const current = createMemo(() => patch().sound);
  const parameters = createMemo(() => controls(current(), patch().edits));
  const [variations, setVariations] = createSignal(loadVariations());
  // Override keys are integer control IDs, so JSON always orders them numerically.
  const signature = (p: Patch) => p.sound.key + ":" + JSON.stringify(p.edits);
  const savedPatches = createMemo(
    () => new Map(variations().items.map((v) => [signature(v), v])),
  );
  const variation = (p: Patch) => savedPatches().get(signature(p));
  function save(name: string) {
    try {
      saveVariation(localStorage, patch(), name);
      setVariations(loadVariations());
      return true;
    } catch (reason) {
      setVariations({ ...variations(), error: String(reason) });
      return false;
    }
  }
  function remove(name: string) {
    if (!window.confirm(`Delete “${name}” from this browser?`)) return;
    try {
      deleteVariation(localStorage, name);
      setVariations(loadVariations());
    } catch (reason) {
      setVariations({ ...variations(), error: String(reason) });
    }
  }
  const [state, setState] = createSignal<"off" | "starting" | "live">("off");
  const [error, setError] = createSignal("");
  const [bpm, setBpmValue] = createSignal(loadBpm());
  function setBpm(value: number) {
    if (!Number.isInteger(value) || value < 40 || value > 240) return;
    setBpmValue(value);
    player?.tempo(value);
    try {
      localStorage.setItem("sound-lab:bpm:v1", String(value));
    } catch {
      /* Storage is optional. */
    }
  }
  const [volume, setVolume] = createSignal(50);
  const [matching, setMatching] = createSignal(true);
  const [fullMatching, setFullMatching] = createSignal(false);
  const [velocity, setVelocity] = createSignal(100);
  const [octave, setOctave] = createSignal(4);
  const [active, setActive] = createSignal<number[]>([]);
  const base = () => (octave() + 1) * 12;
  const live = () => state() === "live";
  const starting = () => state() === "starting";
  let player: Awaited<ReturnType<typeof startAudio>> | undefined;
  let request: AbortController | undefined;

  const saved = loadLibrary();
  const [saveError, setSaveError] = createSignal(saved.error);
  const [library, setLibrary] = createSignal(saved.library);
  const collections = createMemo(() => collectionNames(library()));
  const details = createMemo(() => entry(library(), current().key));
  function update(key: string, patch: Partial<Entry>) {
    const next = updateEntry(library(), key, patch);
    setLibrary(next);
    try {
      saveLibrary(next);
      setSaveError("");
    } catch (reason) {
      setSaveError(String(reason));
    }
  }
  const favorite = (key: string) =>
    update(key, { favorite: !library()[key]?.favorite });
  const trim = (sound: Sound) =>
    (measured[sound.key] ?? 0) + (library()[sound.key]?.trim ?? 0);
  const gain = createMemo(
    () =>
      (volume() / 100) *
      (!runtimeMode() && matching() ? 10 ** (trim(current()) / 20) : 1),
  );
  const fullSounds = sounds.filter(
    (sound) => sound.source === "sloop" && sound.engine === "analog",
  );
  const fullTrim = () =>
    trim(fullSounds.find((sound) => sound.id === fullPreset().id)!);
  const fullGains = createMemo(
    () =>
      new Map(fullSounds.map((sound) => [sound.id, 10 ** (trim(sound) / 20)])),
  );
  createEffect(
    () =>
      live()
        ? {
            slot: slot(),
            level: gain(),
            sound: current(),
            solo: solo(),
            matched:
              runtimeMode() && comparisonMode() === "full" && fullMatching()
                ? fullGains()
                : undefined,
          }
        : null,
    (mix) => {
      if (!mix || !player) return;
      if (player.kind === "full")
        player.monitor(mix.slot, mix.level, mix.matched);
      else player.monitor(mix.slot, mix.level, mix.solo);
    },
  );

  // Different inputs may own the same pitch. Keep the original attack and
  // release the pitch only when its last owner lets go.
  const held = new Map<string, number[]>();
  const sounding = new Map<number, number>();
  function attack(id: string, notes: number[], strength: number) {
    if (!player || held.has(id)) return;
    held.set(id, notes);
    for (const note of notes) {
      if (sounding.has(note)) continue;
      player.note(note, strength);
      sounding.set(note, strength);
    }
    setActive([...sounding.keys()]);
  }
  function press(id: string, intervals: number[]) {
    attack(
      id,
      intervals.map((n) => base() + n),
      velocity(),
    );
  }
  function release(id: string) {
    const notes = held.get(id);
    if (!notes) return;
    held.delete(id);
    for (const note of notes) {
      if ([...held.values()].some((pitches) => pitches.includes(note)))
        continue;
      sounding.delete(note);
      player?.note(note, 0);
    }
    setActive([...sounding.keys()]);
  }
  function releaseAll() {
    for (const id of held.keys()) release(id);
  }
  function loadPart(index: number, preset: Recipe) {
    if (starting()) return;
    const patch = factory(preset);
    setParts((all) => all.with(index, patch));
    if (player?.kind === "dry") player.loadPart(index, patch, sounding);
  }
  function editPart(index: number, value: number) {
    if (starting()) return;
    setParts((all) => all.with(index, { ...all[index]!, value }));
    if (player?.kind === "dry") player.editPart(index, value);
  }
  function apply(target: Slot, next: Patch) {
    if (starting() || runtimeMode()) return;
    const before = pair()[target];
    const updated: Pair = [...pair()];
    updated[target] = next;
    setPair(updated);
    if (player?.kind === "presets") {
      if (before.sound === next.sound) player.edit(target, before, next);
      else player.replace(target, next, sounding);
    }
  }
  function load(next: Patch, target = slot()) {
    if (starting()) return;
    const before = pair()[target];
    if (
      Object.keys(before.edits).length &&
      !variation(before) &&
      !window.confirm(`Discard unsaved edits in ${target === 0 ? "A" : "B"}?`)
    )
      return;
    apply(target, next);
    setSlot(target);
  }
  function select(sound: Sound) {
    if (sound !== current() || Object.keys(patch().edits).length)
      load({ sound, edits: {} });
  }
  function edit(control: Control, value: number) {
    apply(slot(), change(patch(), control, value));
  }
  const reset = () => apply(slot(), { sound: current(), edits: {} });
  const copy = () => load(patch(), slot() === 0 ? 1 : 0);
  function clear() {
    held.clear();
    sounding.clear();
    setActive([]);
  }
  function panic() {
    if (runtimeMode() && comparisonMode() !== "parts") {
      if (player?.kind === "full") player.panic();
      stop();
      return;
    }
    clear();
    if (!player) return;
    if (player.kind === "dry") {
      for (const [i, part] of parts().entries())
        player.loadPart(i, part, sounding);
    } else if (player.kind === "presets") {
      player.replace(0, pair()[0], sounding);
      player.replace(1, pair()[1], sounding);
    }
    if (player.kind === "full") player.monitor(slot(), gain());
    else player.monitor(slot(), gain(), solo());
  }
  function stop() {
    request?.abort();
    request = undefined;
    clear();
    midi?.close();
    midi = undefined;
    setMidiState("off");
    player?.close();
    player = undefined;
    setState("off");
  }
  async function switchMode(runtime: boolean) {
    if (runtime === runtimeMode() || starting()) return;
    const restart = live();
    const reconnect = !!midi;
    if (restart) stop();
    setError("");
    setRuntimeMode(runtime);
    if (restart) {
      await toggle(runtime);
      if (reconnect && player) await toggleMidi();
    }
  }
  async function toggle(runtime = runtimeMode()) {
    if (request) return stop();
    request = new AbortController();
    const { signal } = request;
    setState("starting");
    setError("");
    function failed(reason: unknown) {
      if (signal.aborted) return;
      stop();
      setError(reason instanceof Error ? reason.message : String(reason));
    }
    const timeout = window.setTimeout(
      () => failed(new Error("Audio startup timed out")),
      10000,
    );
    signal.addEventListener("abort", () => clearTimeout(timeout), {
      once: true,
    });
    try {
      const audio = await startAudio(
        pair(),
        bpm(),
        failed,
        signal,
        runtime && comparisonMode() === "parts" ? parts() : undefined,
        runtime && comparisonMode() !== "parts"
          ? comparisonMode() === "analog-dry"
            ? { preset: fullPreset().id, dry: true }
            : { preset: fullPreset().id, delay: fullDelayEdit() }
          : undefined,
      );
      clearTimeout(timeout);
      if (signal.aborted) return audio.close();
      player = audio;
      player.tempo(bpm());
      setState("live");
    } catch (reason) {
      failed(reason);
    }
  }

  const [midiNames, setMidiNames] = createSignal<string[]>([]);
  const [midiState, setMidiState] = createSignal<"off" | "waiting" | "on">(
    "off",
  );
  const [midiError, setMidiError] = createSignal("");
  let midi: Awaited<ReturnType<typeof connectMidi>> | undefined;

  async function toggleMidi() {
    if (!request || !player) return;
    const { signal } = request;
    if (midi) {
      midi.close();
      midi = undefined;
      setMidiState("off");
      return;
    }
    setMidiError("");
    setMidiState("waiting");
    try {
      const connection = await connectMidi(
        (id, pitch, v) => attack(id, [pitch], v),
        release,
        (names) => {
          if (!signal.aborted) setMidiNames(names);
        },
      );
      if (signal.aborted) return connection.close();
      midi = connection;
      setMidiState("on");
    } catch (reason) {
      if (signal.aborted) return;
      setMidiState("off");
      setMidiError(reason instanceof Error ? reason.message : String(reason));
    }
  }
  onCleanup(stop);
  return {
    runtimeMode,
    comparisonMode,
    setComparisonMode,
    fullPreset,
    setFullPreset,
    fullDelay,
    setFullDelay,
    resetFullDelay,
    switchMode,
    parts,
    loadPart,
    editPart,
    solo,
    setSolo,
    pair,
    slot,
    setSlot,
    current,
    patch,
    parameters,
    edit,
    reset,
    copy,
    save,
    load,
    remove,
    variations,
    variation,
    select,
    live,
    starting,
    error,
    toggle,
    panic,
    bpm,
    setBpm,
    volume,
    setVolume,
    velocity,
    setVelocity,
    octave,
    setOctave,
    active,
    base,
    press,
    release,
    releaseAll,
    matching,
    setMatching,
    fullMatching,
    setFullMatching,
    fullTrim,
    trim,
    details,
    library,
    collections,
    update,
    favorite,
    saveError,
    toggleMidi,
    midiState,
    midiNames,
    midiError,
  };
}
export type Session = ReturnType<typeof createSession>;
