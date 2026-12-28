import { createSignal, onCleanup } from "solid-js";
import { Plaything, Score, type CpuLoad } from "@plaything/instrument";
import { trackIndices } from "./selection";

const stoppedPositions = () => trackIndices.map(() => -1);

export function createSession() {
  const [revision, refresh] = createSignal(0);
  const [playing, setPlaying] = createSignal(false);
  const [cpu, setCpu] = createSignal<CpuLoad | undefined>(undefined);
  const [positions, setPositions] = createSignal(stoppedPositions());
  const [error, setError] = createSignal("");
  const [loading, setLoading] = createSignal(false);
  const empty = new Score();
  let instance: Plaything | undefined;
  let pending: Promise<void> | undefined;
  let disposed = false;
  // Panic must also cancel Play/Run gestures waiting for audio startup.
  let generation = 0;

  // Pattern reads depend on edits and acknowledged swaps, not playheads.
  function current() {
    revision();
    return instance;
  }

  const score = () => current() ?? empty;
  const changed = () => refresh((n) => n + 1);
  const updateCpu = () => setCpu(instance?.cpu);

  function transport() {
    setPlaying(instance?.playing ?? false);
    setPositions(instance?.positions ?? stoppedPositions());
  }

  function report(reason: unknown) {
    setError(
      reason instanceof Error || reason instanceof ErrorEvent
        ? reason.message
        : typeof reason === "string"
          ? reason
          : "Plaything could not complete the action.",
    );
  }

  function detach(thing: Plaything) {
    thing.removeEventListener("cpu", updateCpu);
    thing.removeEventListener("transport", transport);
    thing.removeEventListener("change", changed);
    thing.removeEventListener("error", failed);
    instance = undefined;
  }

  function failed(event: Event) {
    // Plaything has already disposed its failed processor. Release our reference
    // so the next gesture can try a new one rather than call the dead player.
    if (instance) detach(instance);
    transport();
    updateCpu();
    changed();
    report(event);
  }

  async function start() {
    setLoading(true);
    try {
      const thing = await Plaything.create({ monitorCpu: true });
      if (disposed) return await thing.dispose();
      instance = thing;
      thing.addEventListener("cpu", updateCpu);
      thing.addEventListener("transport", transport);
      thing.addEventListener("change", changed);
      thing.addEventListener("error", failed);
      transport();
      updateCpu();
      changed();
    } finally {
      if (!disposed) setLoading(false);
      pending = undefined;
    }
  }

  // The first edit or Play is the gesture that unlocks Web Audio.
  async function run(action: (thing: Plaything) => void) {
    if (disposed) return;
    const request = generation;
    try {
      setError("");
      if (!instance) await (pending ??= start());
      if (!disposed && request === generation && instance) action(instance);
    } catch (reason) {
      if (!disposed) report(reason);
    }
  }

  onCleanup(() => {
    disposed = true;
    const thing = instance;
    if (!thing) return;
    detach(thing);
    void thing.dispose().catch(() => {});
  });

  return {
    current,
    run,
    error,
    report,
    playing,
    positions,
    cpu,
    loading,
    queued: () => current()?.queued ?? false,
    reset() {
      generation++;
      try {
        setError("");
        // Replace any queued score before stopping would apply it.
        instance?.apply(empty);
        instance?.set("fill", false);
        instance?.panic();
        return true;
      } catch (reason) {
        report(reason);
        return false;
      }
    },
    panic() {
      generation++;
      try {
        instance?.panic();
      } catch (reason) {
        report(reason);
      }
    },
    toggle: () => run((s) => (s.playing ? s.stop() : s.play())),
    score,
    settings: (index: number) =>
      score()
        .track(index + 1)
        .get(),
  };
}

export type Session = ReturnType<typeof createSession>;
