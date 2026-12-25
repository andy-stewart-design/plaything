import { createSignal, onCleanup } from "solid-js";
import { Sloop, Score, type CpuLoad } from "@plaything/sloop/sloop3";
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
  let instance: Sloop | undefined;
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
          : "SLOOP could not complete the action.",
    );
  }

  function detach(sloop: Sloop) {
    sloop.removeEventListener("cpu", updateCpu);
    sloop.removeEventListener("transport", transport);
    sloop.removeEventListener("change", changed);
    sloop.removeEventListener("error", failed);
    instance = undefined;
  }

  function failed(event: Event) {
    // Sloop has already disposed its failed processor. Release our reference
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
      const sloop = await Sloop.create({ monitorCpu: true });
      if (disposed) return await sloop.dispose();
      instance = sloop;
      sloop.addEventListener("cpu", updateCpu);
      sloop.addEventListener("transport", transport);
      sloop.addEventListener("change", changed);
      sloop.addEventListener("error", failed);
      transport();
      updateCpu();
      changed();
    } finally {
      if (!disposed) setLoading(false);
      pending = undefined;
    }
  }

  // The first edit or Play is the gesture that unlocks Web Audio.
  async function run(action: (sloop: Sloop) => void) {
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
    const sloop = instance;
    if (!sloop) return;
    detach(sloop);
    void sloop.dispose().catch(() => {});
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
