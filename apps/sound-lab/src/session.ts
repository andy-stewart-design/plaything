import { createSignal, onCleanup } from "solid-js";
import { startAudio } from "./audio";
import type { Source } from "./sounds";

export function createSession() {
  const [source, setSource] = createSignal<Source>("sloop");
  const [index, setIndex] = createSignal(0);
  const [state, setState] = createSignal<"off" | "starting" | "live">("off");
  const [error, setError] = createSignal("");
  const [volume, setVolume] = createSignal(25);
  const [velocity, setVelocity] = createSignal(100);
  const [octave, setOctave] = createSignal(4);
  const [active, setActive] = createSignal<number[]>([]);
  const base = () => (octave() + 1) * 12;
  const live = () => state() === "live";
  const starting = () => state() === "starting";
  let player: Awaited<ReturnType<typeof startAudio>> | undefined;
  let current: AbortController | undefined;

  // Key presses, pointers and the chord button may share the same pitch.
  const held = new Map<string, number[]>();
  function press(id: string, intervals: number[]) {
    if (!player || held.has(id)) return;
    const notes = intervals.map((offset) => base() + offset);
    const previous = Array.from(held.values()).flat();
    for (const note of notes) {
      if (!previous.includes(note)) player.note(note, velocity());
    }
    held.set(id, notes);
    setActive([...previous, ...notes]);
  }
  function release(id: string) {
    const notes = held.get(id);
    if (!notes) return;
    held.delete(id);
    const remaining = Array.from(held.values()).flat();
    for (const note of notes) {
      if (!remaining.includes(note)) player?.note(note, 0);
    }
    setActive(remaining);
  }
  function releaseAll() {
    for (const id of held.keys()) release(id);
  }
  function select(i: number) {
    held.clear();
    setActive([]);
    setIndex(i);
    player?.select(i);
  }
  function stop() {
    current?.abort();
    current = undefined;
    held.clear();
    setActive([]);
    const old = player;
    player = undefined;
    setState("off");
    void old?.close().catch(console.error);
  }
  async function start(next: Source, i: number) {
    current = new AbortController();
    const { signal } = current;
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
      const audio = await startAudio(next, i, volume() / 100, failed, signal);
      clearTimeout(timeout);
      if (signal.aborted) return void audio.close().catch(console.error);
      player = audio;
      setState("live");
    } catch (reason) {
      failed(reason);
    }
  }
  function changeSource(next: Source) {
    if (next === source()) return;
    const restart = !!player;
    stop();
    setError("");
    setSource(next);
    setIndex(0);
    if (restart) void start(next, 0);
  }

  function adjustVolume(value: number) {
    setVolume(value);
    player?.volume(value / 100);
  }
  onCleanup(stop);
  return {
    source,
    index,
    live,
    starting,
    error,
    volume,
    velocity,
    setVelocity,
    octave,
    setOctave,
    active,
    base,
    press,
    release,
    releaseAll,
    select,
    stop,
    start,
    changeSource,
    adjustVolume,
  };
}
