import { For, Show, createMemo, createSignal } from "solid-js";
import {
  divisions,
  type Instrument,
  type TrackSettings,
} from "@plaything/sloop/sloop3";
import { numberLabel, title } from "../notes";
import type { Selection, Tab } from "../selection";
import type { Session } from "../session";
import { Slider } from "./Controls";
import { Icon, trackIcons } from "./Icon";
import { SoundEditor } from "./SoundEditor";
import { StepEditor } from "./StepEditor";
import styles from "./Editor.module.css";

type Props = {
  session: Session;
  selection: Selection;
  select: (next: Selection) => void;
  tab: Tab;
  open: (tab: Tab) => void;
  clear: () => void;
};

type CellProps = Pick<Props, "session" | "selection">;
const sends = ["chorus", "delay", "reverb"] as const;
const stripTargets = [
  { key: "pan", label: "Pan", min: -64, max: 63 },
  { key: "level", label: "Level", min: 0, max: 127 },
  ...sends.map((key) => ({ key, label: title(key), min: 0, max: 127 })),
  { key: "filter", label: "Strip filter", min: -64, max: 63 },
];

function lockTargets(instrument: Instrument) {
  if (instrument.kind === "drums") return stripTargets;
  // All currently exposed catalog controls use lockable IDs. Strip names
  // take precedence, so colliding synth controls need the synth namespace.
  return [
    ...stripTargets,
    ...instrument.parameters.map(({ key, label, min, max }) => ({
      key: stripTargets.some(
        (target) => target.key.toLowerCase() === key.toLowerCase(),
      )
        ? `synth.${key}`
        : key,
      label: `Synth ${label}`,
      min,
      max,
    })),
  ];
}

function Locks(props: CellProps) {
  const slot = () => props.session.score().track(props.selection.track + 1);
  const instrument = () => slot().instrument();
  const locks = createMemo(() => instrument().step(props.selection.step).locks);
  const targets = createMemo(() => lockTargets(instrument()));
  const [key, setKey] = createSignal("pan");
  const target = () =>
    targets().find((target) => target.key === key()) ?? stripTargets[0];
  const value = () => locks()[target().key];
  const base = () => {
    const { key } = target();
    const track = slot();
    const current = instrument();
    switch (key) {
      case "pan":
      case "level":
        return track.get(key);
      case "chorus":
      case "delay":
      case "reverb":
        return track.get("sends")[key];
      case "filter":
        return 0;
      default: {
        const assigned =
          current.kind === "synth"
            ? current.get(key.replace(/^synth\./, ""))
            : target().min;
        return typeof assigned === "number" ? assigned : assigned.range[0];
      }
    }
  };
  function write(next: number | null) {
    const { track, step } = props.selection;
    const { key, min, max } = target();
    const current = instrument();
    const expected = current.kind;
    const engine = current.kind === "synth" ? current.engineName : undefined;
    void props.session.run((sloop) => {
      const slot = sloop.track(track + 1);
      const live = slot.instrument();
      if (
        live.kind !== expected ||
        step >= slot.get("length") ||
        (live.kind === "synth" && live.engineName !== engine)
      )
        return;
      const cell = live.step(step);
      if (next === null) cell.unlock(key);
      else if (next >= min && next <= max) cell.lock(key, next);
    });
  }
  return (
    <div class={styles.fields}>
      <label>
        Step lock
        <select
          value={target().key}
          onChange={(e) => setKey(e.currentTarget.value)}
        >
          <For each={targets()}>
            {({ key, label }) => (
              <option value={key} selected={target().key === key}>
                {label}
                {locks()[key] !== undefined ? " •" : ""}
              </option>
            )}
          </For>
        </select>
      </label>
      <Slider
        name="Lock value"
        min={target().min}
        max={target().max}
        value={value() ?? base()}
        change={write}
      />
      <button onClick={() => write(value() === undefined ? base() : null)}>
        {value() === undefined ? "Add lock" : "Remove lock"}
      </button>
      <p class={styles.hint}>
        Locks apply for this step even on rests, without replacing the sound's
        assigned values.
      </p>
    </div>
  );
}

function TrackEditor(props: CellProps) {
  const index = () => props.selection.track;
  const settings = createMemo(() => props.session.settings(index()));
  const sendOverrides = createMemo(
    () => props.session.score().track(index() + 1).sendOverrides,
  );
  function setSend(key: (typeof sends)[number], value: number | null) {
    const i = index();
    void props.session.run((s) =>
      s.track(i + 1).set("sends", { [key]: value }),
    );
  }
  function configure(change: Partial<TrackSettings>) {
    const i = index();
    void props.session.run((s) => s.track(i + 1).set(change));
  }
  function clear() {
    const i = index();
    const kind = props.session
      .score()
      .track(i + 1)
      .instrument().kind;
    if (
      !window.confirm(
        `Clear all events and locks on track ${i + 1}, including hidden steps?`,
      )
    )
      return;
    void props.session.run((s) => {
      const slot = s.track(i + 1);
      if (slot.instrument().kind === kind) slot.clear();
    });
  }
  return (
    <div class={styles.fields}>
      <label>
        Length
        <select
          value={settings().length}
          onChange={(e) => configure({ length: Number(e.currentTarget.value) })}
        >
          {Array.from({ length: 128 }, (_, i) => (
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
        name="Level"
        min={0}
        max={127}
        value={settings().level}
        change={(level) => configure({ level })}
      />
      <Slider
        name="Pan"
        min={-64}
        max={63}
        value={settings().pan}
        change={(pan) => configure({ pan })}
      />
      <button class={styles.clear} onClick={clear}>
        <Icon name="trash" /> Clear track
      </button>
      <div class={styles.sends}>
        {sends.map((key) => {
          const name = `${title(key)} send`;
          const overridden = () => sendOverrides()[key] !== undefined;
          const resetLabel = () =>
            overridden()
              ? `Reset ${name} to sound default`
              : `${name} uses sound default`;
          return (
            <div class={styles.send}>
              <Slider
                name={name}
                min={0}
                max={127}
                value={settings().sends[key]}
                change={(value) => setSend(key, value)}
              />
              <button
                type="button"
                class={styles.sendReset}
                aria-disabled={overridden() ? "false" : "true"}
                aria-label={resetLabel()}
                title={resetLabel()}
                onClick={() => {
                  if (overridden()) setSend(key, null);
                }}
              >
                {overridden() ? "Reset" : "Default"}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function Editor(props: Props) {
  const [locks, setLocks] = createSignal(false);
  const track = () => props.selection.track;
  const instrument = () =>
    props.session
      .score()
      .track(track() + 1)
      .instrument();
  const drums = () => instrument().kind === "drums";
  const isStep = () => props.tab === "Step";
  const cell = () => instrument().step(props.selection.step);
  const hasLock = () => Object.keys(cell().locks).length > 0;
  return (
    <section class={styles.panel} data-track={track()} aria-label="Editor">
      <header>
        <strong>
          <Icon name={drums() ? "drum" : trackIcons[track()]} size={19} />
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
            data-locked={hasLock() ? "" : undefined}
            onClick={() => setLocks((v) => !v)}
          >
            <Icon name="lock" />
            {hasLock() ? "Locked" : "Locks"}
          </button>
        </Show>
      </header>
      <Show when={isStep()}>
        <div class={styles.fields}>
          <StepEditor
            session={props.session}
            selection={props.selection}
            select={props.select}
          />
          <button
            class={styles.clear}
            onClick={props.clear}
            disabled={!cell().read(props.selection.midi)}
          >
            <Icon name="trash" />
            {drums() ? "Clear hit" : "Clear note"}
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
      </Show>
    </section>
  );
}
