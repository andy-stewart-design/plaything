import { createMemo, createSignal, onCleanup, createEffect } from "solid-js";
import { startAudio, type Pair, type Slot } from "./audio";
import { sounds, type Sound } from "./catalog";
import { connectMidi } from "./midi";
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

export function createSession() {
  const [pair, setPair] = createSignal<Pair>([
    initial("loom:35"),
    initial("peak:118"),
  ]);
  const [slot, setSlot] = createSignal<Slot>(0);
  const current = () => pair()[slot()];
  const [state, setState] = createSignal<"off" | "starting" | "live">("off");
  const [error, setError] = createSignal("");
  const [volume, setVolume] = createSignal(25);
  const [matching, setMatching] = createSignal(true);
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
    () => (volume() / 100) * (matching() ? 10 ** (trim(current()) / 20) : 1),
  );
  createEffect(
    () => (live() ? { slot: slot(), level: gain(), sound: current() } : null),
    (mix) => {
      if (mix) player?.monitor(mix.slot, mix.level);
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
  function select(sound: Sound) {
    if (starting() || sound === current()) return;
    const next: Pair = [...pair()];
    next[slot()] = sound;
    setPair(next);
    player?.replace(slot(), sound, sounding);
  }
  function clear() {
    held.clear();
    sounding.clear();
    setActive([]);
  }
  function panic() {
    clear();
    if (!player) return;
    player.replace(0, pair()[0], sounding);
    player.replace(1, pair()[1], sounding);
    player.monitor(slot(), gain());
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
  async function toggle() {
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
      const audio = await startAudio(pair(), failed, signal);
      clearTimeout(timeout);
      if (signal.aborted) return audio.close();
      player = audio;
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
    pair,
    slot,
    setSlot,
    current,
    select,
    live,
    starting,
    error,
    toggle,
    panic,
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
