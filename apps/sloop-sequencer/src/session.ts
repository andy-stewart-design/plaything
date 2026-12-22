import { createSignal, onSettled } from "solid-js";
import { Sloop, Score, type CpuLoad } from "@plaything/sloop";
import { drumIndex } from "./demo";

export function part(sloop: Sloop | Score, index: number) {
  return index === drumIndex ? sloop.drums : sloop.track(index + 1);
}

export function createSession() {
  const [revision, refresh] = createSignal(0);
  const [playing, setPlaying] = createSignal(false);
  const [cpu, setCpu] = createSignal<CpuLoad | undefined>(undefined);
  const [positions, setPositions] = createSignal<number[]>([]);
  const [error, setError] = createSignal("");
  const [loading, setLoading] = createSignal(false);
  let instance: Sloop | undefined;
  let pending: Promise<void> | undefined;
  let disposed = false;

  // Pattern reads depend on edits, never on the audio clock.
  function current() {
    revision();
    return instance;
  }
  const empty = new Score();
  const score = () => current() ?? empty;
  const changed = () => refresh((n) => n + 1);
  const updateCpu = () => setCpu(instance?.cpu);
  function transport() {
    setPlaying(instance?.playing ?? false);
    setPositions(instance?.positions ?? []);
  }
  function report(reason: unknown) {
    setError(
      reason instanceof Error || reason instanceof ErrorEvent
        ? reason.message
        : "Could not start audio.",
    );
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
      sloop.addEventListener("error", report);
      changed();
    } finally {
      setLoading(false);
      pending = undefined;
    }
  }

  // The first edit or Play is the gesture that unlocks Web Audio.
  async function run(action: (sloop: Sloop) => void) {
    try {
      setError("");
      if (!instance) await (pending ??= start());
      if (!disposed && instance) action(instance);
    } catch (error) {
      report(error);
    }
  }

  onSettled(() => () => {
    disposed = true;
    instance?.removeEventListener("cpu", updateCpu);
    instance?.removeEventListener("transport", transport);
    instance?.removeEventListener("change", changed);
    instance?.removeEventListener("error", report);
    void instance?.dispose();
  });

  return {
    current,
    run,
    error,
    playing,
    positions,
    cpu,
    loading,
    reset() {
      setError("");
      // Replace any queued score before stopping would apply it.
      instance?.apply(empty);
      instance?.panic();
    },
    toggle: () => run((s) => (s.playing ? s.stop() : s.play())),
    score,
    settings(index: number) {
      return part(score(), index).settings();
    },
    synthStep(index: number, step: number) {
      return score()
        .track(index + 1)
        .step(step)
        .read();
    },
    drumStep(step: number) {
      return score().drums.step(step).read();
    },
  };
}

export type Session = ReturnType<typeof createSession>;
