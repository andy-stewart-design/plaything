import { For, createMemo, Show } from "solid-js";
import {
  pads,
  type Condition,
  type HitOptions,
  type LiveTrack,
  type NoteOptions,
} from "@plaything/sloop/sloop3";
import { noteName } from "../notes";
import type { Session } from "../session";
import type { Selection } from "../selection";
import { NumberField, Ratchet, Slider } from "./Controls";
import { Icon } from "./Icon";
import styles from "./Editor.module.css";

type Props = {
  session: Session;
  selection: Selection;
  select: (next: Selection) => void;
};

const pitches = Array.from(
  { length: 128 },
  (_, midi) => [midi, noteName(midi)] as const,
);
const conditions = [
  ["Always", "always"],
  ["Fill", "fill"],
  ["Not fill", "notFill"],
  ...Array.from({ length: 9 }, (_, i) => {
    const chance = (i + 1) * 10;
    return [`${chance}% chance`, { chance }] as const;
  }),
  ...[2, 3, 4].flatMap((of) =>
    Array.from(
      { length: of },
      (_, i) => [`Pass ${i + 1} of ${of}`, { pass: i + 1, of }] as const,
    ),
  ),
] satisfies ReadonlyArray<readonly [string, Condition]>;

function conditionKey(condition: Condition) {
  if (typeof condition === "string") return condition;
  return condition.chance === undefined
    ? `${condition.pass}/${condition.of}`
    : `${condition.chance}%`;
}

// Move identity without merging into an occupied destination. At capacity
// free the source slot first, restoring it if the destination is rejected.
function moveEvent(
  trackSize: number,
  from: number,
  to: number,
  remove: (midi: number) => void,
  write: (midi: number) => void,
) {
  if (trackSize < 128) {
    write(to);
    remove(from);
    return;
  }
  remove(from);
  try {
    write(to);
  } catch (error) {
    write(from);
    throw error;
  }
}

export function StepEditor(props: Props) {
  const instrument = () =>
    props.session
      .score()
      .track(props.selection.track + 1)
      .instrument();
  const kind = () => instrument().kind;
  const choices = () => (kind() === "synth" ? pitches : pads);
  const events = createMemo(() =>
    instrument().step(props.selection.step).read(),
  );
  const event = createMemo(() =>
    events().find((entry) => entry.midi === props.selection.midi),
  );
  const note = () => {
    const current = event();
    return current?.kind === "note" ? current : undefined;
  };
  const occupied = createMemo(
    () => new Set(events().map((entry) => entry.midi)),
  );

  function edit(action: (selection: Selection, slot: LiveTrack) => void) {
    const selection = { ...props.selection };
    const expected = kind();
    void props.session.run((sloop) => {
      const slot = sloop.track(selection.track + 1);
      if (
        slot.instrument().kind !== expected ||
        selection.step >= slot.get("length")
      )
        return;
      action(selection, slot);
    });
  }

  function write(options: HitOptions) {
    edit(({ step, midi }, slot) => {
      const live = slot.instrument();
      if (live.kind === "synth") live.step(step).note(midi, options);
      else live.step(step).hit(midi, options);
    });
  }

  function writeNote(options: NoteOptions) {
    edit(({ step, midi }, slot) => {
      const live = slot.instrument();
      if (live.kind === "synth") live.step(step).note(midi, options);
    });
  }

  function changePitch(to: number, add: boolean) {
    edit((selection, slot) => {
      const live = slot.instrument();
      const { step, midi } = selection;
      const cell = live.step(step);
      const stillSelected =
        props.selection.track === selection.track &&
        props.selection.step === step &&
        props.selection.midi === midi;
      if (cell.read(to) || (!add && !cell.read(midi))) {
        throw new Error(
          "The step changed. Select an unused pitch or pad and try again.",
        );
      }
      if (live.kind === "synth") {
        const cell = live.step(step);
        const source = add ? undefined : cell.read(midi);
        if (source) {
          const { midi: _midi, kind: _kind, ...options } = source;
          moveEvent(slot.events.length, midi, to, cell.remove, (pitch) =>
            cell.note(pitch, options),
          );
        } else cell.note(to);
      } else {
        const cell = live.step(step);
        const source = add ? undefined : cell.read(midi);
        if (source) {
          const { midi: _midi, kind: _kind, ...options } = source;
          moveEvent(slot.events.length, midi, to, cell.remove, (pitch) =>
            cell.hit(pitch, options),
          );
        } else cell.hit(to);
      }
      if (stillSelected) props.select({ ...selection, midi: to });
    });
  }

  function selectPitch(midi: number) {
    props.select({ ...props.selection, midi });
  }

  const eventName = () => (kind() === "synth" ? "note" : "hit");
  const pitchName = () =>
    choices().find(([midi]) => midi === props.selection.midi)?.[1];

  return (
    <>
      <div class={styles.field}>
        {kind() === "synth" ? "Notes" : "Pad"}
        <div class={styles.pitches}>
          <label>
            <select
              aria-label={kind() === "synth" ? "Selected note" : "Selected pad"}
              value={props.selection.midi}
              onChange={(e) => selectPitch(Number(e.currentTarget.value))}
            >
              <For each={choices()}>
                {([midi, name]) => (
                  <Show
                    when={
                      kind() === "drums" ||
                      events().length === 0 ||
                      occupied().has(midi)
                    }
                  >
                    <option
                      value={midi}
                      selected={props.selection.midi === midi}
                    >
                      {name}
                      {kind() === "drums" && occupied().has(midi) ? " •" : ""}
                    </option>
                  </Show>
                )}
              </For>
            </select>
          </label>
          <Show when={kind() === "drums"}>
            <button
              type="button"
              onClick={() =>
                edit(({ midi }, slot) => {
                  const live = slot.instrument();
                  if (live.kind === "drums") live.hit(midi);
                })
              }
            >
              <Icon name="play" size={13} /> {pitchName()}
            </button>
          </Show>
        </div>
      </div>
      <Show when={event()}>
        <label>
          {kind() === "synth" ? "Change pitch" : "Move hit"}
          <select
            value={props.selection.midi}
            onChange={(e) => {
              const to = Number(e.currentTarget.value);
              e.currentTarget.value = String(props.selection.midi);
              changePitch(to, false);
            }}
          >
            <For each={choices()}>
              {([midi, name]) => (
                <option
                  value={midi}
                  disabled={
                    midi !== props.selection.midi && occupied().has(midi)
                  }
                  selected={midi === props.selection.midi}
                >
                  {name}
                </option>
              )}
            </For>
          </select>
        </label>
      </Show>
      <Show
        when={
          kind() === "synth" &&
          events().length > 0 &&
          events().length < pitches.length
        }
      >
        <label>
          Add chord note
          <select
            value=""
            onChange={(e) => {
              const value = e.currentTarget.value;
              e.currentTarget.value = "";
              if (value !== "") changePitch(Number(value), true);
            }}
          >
            <option value="">Choose pitch…</option>
            <For each={pitches}>
              {([midi, name]) => (
                <option value={midi} disabled={occupied().has(midi)}>
                  {name}
                </option>
              )}
            </For>
          </select>
        </label>
      </Show>
      <Slider
        name="Velocity"
        value={event()?.velocity ?? 100}
        min={1}
        max={127}
        change={(velocity) => write({ velocity })}
      />
      <Show when={kind() === "drums"}>
        <div class={styles.field}>
          Velocity shortcuts
          <div class={styles.group}>
            {[42, 72, 100, 127].map((velocity) => (
              <button
                aria-pressed={event()?.velocity === velocity ? "true" : "false"}
                onClick={() => write({ velocity })}
              >
                {velocity}
              </button>
            ))}
          </div>
        </div>
      </Show>
      <Show when={kind() === "synth"}>
        <NumberField
          name="Duration (steps)"
          value={note()?.duration ?? 1}
          min={1 / 96}
          max={128}
          change={(duration) => writeNote({ duration })}
        />
      </Show>
      <NumberField
        name="Nudge (steps)"
        value={event()?.nudge ?? 0}
        min={-47 / 96}
        max={47 / 96}
        change={(nudge) => write({ nudge })}
      />
      <label>
        Condition
        <select
          value={conditionKey(event()?.condition ?? "always")}
          onChange={(e) => {
            const condition = conditions.find(
              ([, condition]) =>
                conditionKey(condition) === e.currentTarget.value,
            )?.[1];
            if (condition !== undefined) write({ condition });
          }}
        >
          {conditions.map(([label, condition]) => (
            <option value={conditionKey(condition)}>{label}</option>
          ))}
        </select>
      </label>
      <Ratchet
        value={event()?.ratchet ?? 1}
        change={(ratchet) => write({ ratchet })}
      />
      <div class={styles.field}>
        Articulation
        <div class={styles.group}>
          <button
            aria-pressed={event()?.accent ? "true" : "false"}
            onClick={() => write({ accent: !event()?.accent })}
          >
            Accent
          </button>
          <Show when={kind() === "synth"}>
            <button
              aria-pressed={note()?.slide ? "true" : "false"}
              onClick={() => writeNote({ slide: !note()?.slide })}
            >
              Slide
            </button>
          </Show>
        </div>
      </div>
      <Show when={!event()}>
        <button class={styles.emphasis} onClick={() => write({})}>
          Add {eventName()}
        </button>
      </Show>
    </>
  );
}
