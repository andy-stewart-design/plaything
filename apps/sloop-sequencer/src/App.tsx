import { createMemo, createSignal, lazy, onSettled, Show } from "solid-js";
import { Editor } from "./components/Editor";
import { Sequence } from "./components/Sequence";
import { Transport } from "./components/Transport";
import { drumIndex, demoScore, storageKey } from "./demo";
import { initialSelection, type Selection, type Tab } from "./selection";
import { createSession } from "./session";

const Scratchpad = lazy(() => import("./components/Scratchpad"));

export default function App() {
  const [codeOpen, setCodeOpen] = createSignal(false);
  const session = createSession();
  const [selected, setSelection] = createSignal(initialSelection);
  const [tab, setTab] = createSignal<Tab>("Step");
  const lengths = createMemo(() =>
    [0, 1, 2, 3].map((i) => session.settings(i).length),
  );
  const selection = createMemo(() => {
    const cell = selected();
    return { ...cell, step: Math.min(cell.step, lengths()[cell.track] - 1) };
  });
  const offset = () => Math.floor(selection().step / 16) * 16;

  function changePage(delta: number) {
    const step = offset() + 16 * delta;
    const current = selection();
    // The next page may only be used by one of the longer tracks.
    const track =
      lengths()[current.track] > step
        ? current.track
        : lengths().findIndex((length) => length > step);
    if (track >= 0 && step >= 0) setSelection({ ...current, track, step });
  }

  function open(tab: Tab) {
    if (tab === "Sound") void session.run(() => setTab(tab));
    else setTab(tab);
  }

  function select(next: Selection) {
    setSelection(next);
    open("Step");
  }

  function clear() {
    const { track, step, pad } = selection();
    void session.run((s) => {
      if (track === drumIndex) s.drums.step(step).remove(pad);
      else
        s.track(track + 1)
          .step(step)
          .clear();
    });
  }

  function reset() {
    if (
      !window.confirm(
        "Restore the demo? This replaces the saved code and all instrument edits.",
      )
    )
      return;
    void session.run((s) => {
      s.panic();
      s.apply(demoScore);
      localStorage.removeItem(storageKey);
      setCodeOpen(false);
      select(initialSelection);
    });
  }

  onSettled(() => {
    function shortcut(event: KeyboardEvent) {
      if (event.repeat || event.metaKey || event.ctrlKey || event.altKey)
        return;
      if (event.key === "Escape") session.current()?.panic();
      if (
        event.target instanceof HTMLElement &&
        (event.target.isContentEditable ||
          event.target.matches("input,select,textarea"))
      )
        return;
      if (
        event.code === "Space" &&
        !(event.target instanceof HTMLButtonElement)
      ) {
        event.preventDefault();
        void session.toggle();
      }
      if (event.key === "Delete" && tab() === "Step") clear();
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  });

  return (
    <main>
      <Transport
        session={session}
        reset={reset}
        codeOpen={codeOpen()}
        toggleCode={() => setCodeOpen((v) => !v)}
      />
      <Show when={codeOpen()}>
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
          setSelection({ ...selection(), track });
          open("Sound");
        }}
      />
      <Editor
        session={session}
        selection={selection()}
        tab={tab()}
        open={open}
        clear={clear}
      />
    </main>
  );
}
