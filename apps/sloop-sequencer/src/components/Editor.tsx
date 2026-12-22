import { Show, createMemo, createSignal } from "solid-js";
import { divisions, type TrackSettings } from "@plaything/sloop";
import { drumIndex } from "../demo";
import { numberLabel, title } from "../notes";
import type { Selection, Tab } from "../selection";
import { part, type Session } from "../session";
import { ArpEditor } from "./ArpEditor";
import { Slider } from "./Controls";
import { Icon, trackIcons } from "./Icon";
import { SoundEditor } from "./SoundEditor";
import { DrumEditor, SynthEditor } from "./StepEditor";
import styles from "./Editor.module.css";

type Props = {
  session: Session;
  selection: Selection;
  tab: Tab;
  open: (tab: Tab) => void;
  clear: () => void;
};

const targets = [
  "pan",
  "level",
  "attack",
  "decay",
  "sustain",
  "release",
] as const;
type Target = (typeof targets)[number];

function Locks(props: Pick<Props, "session" | "selection">) {
  const drums = () => props.selection.track === drumIndex;
  const [target, setTarget] = createSignal<Target>("pan");
  const name = () => (drums() ? "pan" : target());
  function read(key: Target) {
    const { track, step } = props.selection;
    const s = props.session.current();
    return drums()
      ? s?.drums.step(step).getLock("pan")
      : s
          ?.track(track + 1)
          .step(step)
          .getLock(key);
  }
  const base = () => {
    const key = name();
    const track = props.selection.track;
    if (key === "pan" || key === "level")
      return props.session.settings(track)[key];
    return (
      props.session
        .current()
        ?.track(track + 1)
        .get(key) ?? 0
    );
  };
  function write(value: number | null) {
    const { track, step } = props.selection;
    const key = name();
    void props.session.run((s) => {
      if (track === drumIndex) s.drums.step(step).lock("pan", value);
      else
        s.track(track + 1)
          .step(step)
          .lock(key, value);
    });
  }
  return (
    <div class={styles.fields}>
      <label>
        Step lock
        <select
          value={name()}
          onChange={(e) => setTarget(targets[e.currentTarget.selectedIndex])}
        >
          {targets.slice(0, drums() ? 1 : targets.length).map((key) => (
            <option value={key}>
              {title(key)}
              {read(key) !== undefined ? " •" : ""}
            </option>
          ))}
        </select>
      </label>
      <Slider
        name="Lock value"
        min={name() === "pan" ? -64 : 0}
        max={name() === "pan" ? 63 : 127}
        value={read(name()) ?? base()}
        change={write}
      />
      <button onClick={() => write(read(name()) === undefined ? base() : null)}>
        {read(name()) === undefined ? "Add lock" : "Remove lock"}
      </button>
    </div>
  );
}

function TrackEditor(props: Pick<Props, "session" | "selection">) {
  const index = () => props.selection.track;
  const settings = createMemo(() => props.session.settings(index()));
  function configure(change: Partial<TrackSettings>) {
    const i = index();
    void props.session.run((s) => part(s, i).configure(change));
  }
  return (
    <div class={styles.fields}>
      <label>
        Length
        <select
          value={settings().length}
          onChange={(e) => configure({ length: Number(e.currentTarget.value) })}
        >
          {Array.from({ length: 64 }, (_, i) => (
            <option value={i + 1}>
              {i + 1} {i ? "steps" : "step"}
            </option>
          ))}
        </select>
      </label>
      <label>
        Division
        <select
          value={settings().division}
          onChange={(e) =>
            configure({ division: divisions[e.currentTarget.selectedIndex] })
          }
        >
          {divisions.map((value) => (
            <option value={value}>{value}</option>
          ))}
        </select>
      </label>
      <Slider
        name="Swing"
        min={0}
        max={100}
        value={settings().swing}
        change={(swing) => configure({ swing })}
      />
      <Slider
        name="Pan"
        min={-64}
        max={63}
        value={settings().pan}
        change={(pan) => configure({ pan })}
      />
      <button
        class={styles.clear}
        onClick={() => {
          const i = index();
          if (window.confirm("Clear all steps and locks on this track?"))
            void props.session.run((s) => part(s, i).clear());
        }}
      >
        <Icon name="trash" />
        Clear track
      </button>
    </div>
  );
}

export function Editor(props: Props) {
  const [locks, setLocks] = createSignal(false);
  const track = () => props.selection.track;
  const isStep = () => props.tab === "Step";
  const hasLock = () => {
    const s = props.session.current();
    const { track, step } = props.selection;
    if (!s) return false;
    if (track === drumIndex)
      return s.drums.step(step).getLock("pan") !== undefined;
    const cell = s.track(track + 1).step(step);
    return targets.some((key) => cell.getLock(key) !== undefined);
  };
  return (
    <section class={styles.panel} data-track={track()} aria-label="Editor">
      <header>
        <strong>
          <Icon name={trackIcons[track()]} size={19} />
          Track {numberLabel(track() + 1)}
        </strong>
        <nav>
          {(["Step", "Sound", "Track"] as const).map((tab) => (
            <button
              aria-pressed={props.tab === tab ? "true" : "false"}
              onClick={() => props.open(tab)}
            >
              {tab}
              {tab === "Step"
                ? " " + numberLabel(props.selection.step + 1)
                : ""}
            </button>
          ))}
        </nav>
        <Show when={isStep()}>
          <button
            class={styles.lock}
            aria-expanded={locks() ? "true" : "false"}
            data-locked={hasLock()}
            onClick={() => setLocks((v) => !v)}
          >
            <Icon name="lock" />
            {hasLock() ? "Locked" : "Locks"}
          </button>
        </Show>
      </header>
      <Show when={isStep()}>
        <div class={styles.fields}>
          <Show
            when={track() === drumIndex}
            fallback={
              <SynthEditor
                session={props.session}
                selection={props.selection}
              />
            }
          >
            <DrumEditor session={props.session} selection={props.selection} />
          </Show>
          <button class={styles.clear} onClick={props.clear}>
            <Icon name="trash" />
            {track() === drumIndex ? "Clear hit" : "Clear step"}
          </button>
        </div>
        <Show when={locks()}>
          <Locks session={props.session} selection={props.selection} />
        </Show>
      </Show>
      <Show when={props.tab === "Sound"}>
        <SoundEditor session={props.session} track={track()} />
      </Show>
      <Show when={props.tab === "Track"}>
        <TrackEditor session={props.session} selection={props.selection} />
        <Show when={track() !== drumIndex}>
          <ArpEditor session={props.session} track={track()} />
        </Show>
      </Show>
    </section>
  );
}
