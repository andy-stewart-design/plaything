import { pads } from "@plaything/sloop/sloop3";
import { createMemo, createSignal, lazy, onSettled, Show } from "solid-js";
import { Editor } from "./components/Editor";
import { Sequence } from "./components/Sequence";
import { Transport } from "./components/Transport";
import { storageKey } from "./demo";
import {
  defaultPitch,
  initialSelection,
  trackIndices,
  type Selection,
  type Tab,
} from "./selection";
import { createSession } from "./session";

const Scratchpad = lazy(() => import("./components/Scratchpad"));

type NormalizedSelection = {
  request: Selection;
  kind: "synth" | "drums";
  cell: Selection;
};

export default function App() {
  const [editorKey, setEditorKey] = createSignal(1);
  const session = createSession();
  const [selected, setSelection] = createSignal(initialSelection);
  const [tab, setTab] = createSignal<Tab>("Step");
  const lengths = createMemo(() =>
    trackIndices.map((index) => session.settings(index).length),
  );
  const normalized = createMemo<NormalizedSelection>((previous) => {
    const request = selected();
    // Keep the last clamped step and selected event after edits and swaps.
    const sameRequest = previous?.request === request;
    const { track, step, midi } = sameRequest ? previous.cell : request;
    const slot = session.score().track(track + 1);
    const instrument = slot.instrument();
    const { kind } = instrument;
    const nextStep = Math.min(step, slot.get("length") - 1);
    const changedKind = sameRequest && previous.kind !== kind;
    let nextMidi: number;
    if (kind === "drums") {
      nextMidi =
        !changedKind && pads.some(([note]) => note === midi) ? midi : 36;
    } else {
      const notes = instrument.step(nextStep).read();
      const preferred =
        !changedKind && Number.isInteger(midi) && midi >= 0 && midi <= 127
          ? midi
          : defaultPitch(track);
      nextMidi = notes.some((note) => note.midi === preferred)
        ? preferred
        : (notes[0]?.midi ?? preferred);
    }
    if (
      sameRequest &&
      previous.kind === kind &&
      nextStep === step &&
      nextMidi === midi
    )
      return previous;
    return { request, kind, cell: { track, step: nextStep, midi: nextMidi } };
  });
  const selection = () => normalized().cell;
  const offset = () => Math.floor(selection().step / 16) * 16;

  function move(track: number, step: number) {
    const current = selection();
    const midi =
      track === current.track
        ? current.midi
        : session
              .score()
              .track(track + 1)
              .instrument().kind === "drums"
          ? 36
          : defaultPitch(track);
    setSelection({ track, step, midi });
  }

  function changePage(delta: number) {
    const step = offset() + 16 * delta;
    if (step < 0) return;
    const current = selection();
    // The next page may only be used by one of the longer tracks.
    const track =
      lengths()[current.track] > step
        ? current.track
        : lengths().findIndex((length) => length > step);
    if (track >= 0) move(track, step);
  }

  function open(tab: Tab) {
    setTab(tab);
    // The Sound tab is an audition surface; unlock audio from its opener.
    if (tab === "Sound" && !session.current() && !session.loading())
      void session.run(() => {});
  }

  function select(next: Selection) {
    setSelection(next);
    open("Step");
  }

  function clear() {
    const { cell, kind } = normalized();
    const { track, step, midi } = cell;
    const instrument = session
      .score()
      .track(track + 1)
      .instrument();
    if (!instrument.step(step).read(midi)) return;
    void session.run((sloop) => {
      const slot = sloop.track(track + 1);
      const live = slot.instrument();
      if (live.kind === kind && step < slot.get("length"))
        live.step(step).remove(midi);
    });
  }

  function reset() {
    if (session.loading()) return;
    if (
      !window.confirm(
        "Clear the sequencer and replace your saved code with the demo?",
      )
    )
      return;
    try {
      localStorage.removeItem(storageKey);
    } catch {
      session.report("Could not remove the saved scratchpad code.");
      return;
    }
    if (!session.reset()) return;
    // Remount CodeMirror with the demo text and a fresh undo history.
    setEditorKey((key) => key + 1);
    select({ ...initialSelection });
  }

  onSettled(() => {
    function shortcut(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.isComposing ||
        event.repeat ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey
      )
        return;
      if (event.key === "Escape") {
        session.panic();
        return;
      }
      if (
        event
          .composedPath()
          .some(
            (target) =>
              target instanceof HTMLElement &&
              (target.isContentEditable ||
                target.matches("input,select,textarea,summary,.cm-editor")),
          )
      )
        return;
      if (
        event.code === "Space" &&
        !(event.target instanceof HTMLButtonElement)
      ) {
        event.preventDefault();
        if (!session.loading()) void session.toggle();
      }
      if (event.key === "Delete" && tab() === "Step") {
        event.preventDefault();
        clear();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  });

  return (
    <main>
      <Transport session={session} reset={reset} />
      <Show keyed when={editorKey()}>
        <Scratchpad session={session} />
      </Show>
      {session.error() && <p role="alert">{session.error()}</p>}
      <Sequence
        session={session}
        selection={selection()}
        select={select}
        offset={offset()}
        maxLength={Math.max(...lengths())}
        page={changePage}
        openSound={(track) => {
          if (track !== selection().track) move(track, selection().step);
          open("Sound");
        }}
      />
      <Editor
        session={session}
        selection={selection()}
        select={select}
        tab={tab()}
        open={open}
        clear={clear}
      />
    </main>
  );
}
