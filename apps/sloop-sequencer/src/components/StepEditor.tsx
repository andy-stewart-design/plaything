import { For, createMemo, Show } from "solid-js";
import {
  pads,
  drumVelocities,
  type NoteOptions,
  type DrumOptions,
} from "@plaything/sloop";
import { defaultPitches } from "../demo";
import { noteName } from "../notes";
import type { Session } from "../session";
import type { Selection } from "../selection";
import { Ratchet, Slider } from "./Controls";
import { Icon } from "./Icon";
import styles from "./Editor.module.css";

type Props = { session: Session; selection: Selection };

export function SynthEditor(props: Props) {
  const session = props.session;
  const cell = createMemo(() =>
    session.synthStep(props.selection.track, props.selection.step),
  );
  const note = createMemo(() => {
    const value = cell();
    return value.type === "note" ? value : undefined;
  });
  const pitches = () =>
    note()?.notes ?? [defaultPitches[props.selection.track]];
  function write(options: NoteOptions, notes = pitches()) {
    const { track, step } = props.selection;
    const value = { ...note(), ...options };
    void session.run((s) =>
      s
        .track(track + 1)
        .step(step)
        .note(notes, value),
    );
  }

  return (
    <>
      <div class={styles.field}>
        Notes
        <div class={styles.pitches}>
          <For each={pitches().map((_, i) => i)}>
            {(i) => (
              <select
                aria-label={`Note ${i + 1}`}
                value={pitches()[i]}
                onChange={(e) => {
                  const next = pitches().slice();
                  if (e.currentTarget.value === "remove") next.splice(i, 1);
                  else next[i] = Number(e.currentTarget.value);
                  write({}, next);
                }}
              >
                {Array.from({ length: 128 }, (_, n) => (
                  <option value={n}>{noteName(n)}</option>
                ))}
                {pitches().length > 1 && <option value="remove">Remove</option>}
              </select>
            )}
          </For>
          <Show when={pitches().length < 4}>
            <button
              title="Add chord note"
              aria-label="Add chord note"
              onClick={() => {
                const notes = pitches();
                const next = notes[0] + [0, 3, 7, 10][notes.length];
                write({}, [...notes, next > 127 ? next - 12 : next]);
              }}
            >
              <Icon name="plus" />
            </button>
          </Show>
        </div>
      </div>
      <Slider
        name="Velocity"
        value={note()?.velocity ?? 100}
        min={1}
        max={127}
        change={(velocity) => write({ velocity })}
      />
      <Ratchet
        value={note()?.ratchet ?? 1}
        change={(ratchet) => write({ ratchet })}
      />
      <div class={styles.field}>
        Articulation
        <div class={styles.group}>
          <button
            aria-pressed={note()?.accent ? "true" : "false"}
            onClick={() => write({ accent: !note()?.accent })}
          >
            Accent
          </button>
          <button
            aria-pressed={note()?.slide ? "true" : "false"}
            onClick={() => write({ slide: !note()?.slide })}
          >
            Slide
          </button>
          <button
            aria-pressed={cell().type === "tie" ? "true" : "false"}
            onClick={() => {
              if (cell().type === "tie") write({});
              else {
                const { track, step } = props.selection;
                void session.run((s) =>
                  s
                    .track(track + 1)
                    .step(step)
                    .tie(),
                );
              }
            }}
          >
            Tie
          </button>
        </div>
      </div>
      <Show when={!note()}>
        <button class={styles.emphasis} onClick={() => write({})}>
          Add note
        </button>
      </Show>
    </>
  );
}

export function DrumEditor(props: Props) {
  const hit = createMemo(() =>
    props.session
      .drumStep(props.selection.step)
      .find((h) => h.note === props.selection.pad),
  );
  function write(update: DrumOptions) {
    const { pad, step } = props.selection;
    const data = { ...hit(), ...update };
    void props.session.run((s) => s.drums.step(step).hit(pad, data));
  }
  return (
    <>
      <div class={styles.field}>
        Pad
        <button
          onClick={() =>
            props.session.run((s) => s.drums.hit(props.selection.pad))
          }
        >
          <Icon name="play" size={13} />
          {pads.find(([note]) => note === props.selection.pad)?.[1]}
        </button>
      </div>
      <div class={styles.field}>
        Velocity
        <div class={styles.group}>
          {drumVelocities
            .toSorted((a, b) => a - b)
            .map((velocity) => (
              <button
                aria-pressed={hit()?.velocity === velocity ? "true" : "false"}
                onClick={() => write({ velocity })}
              >
                {velocity}
              </button>
            ))}
        </div>
      </div>
      <Ratchet
        value={hit()?.ratchet ?? 1}
        change={(ratchet) => write({ ratchet })}
      />
      <Show when={!hit()}>
        <button class={styles.emphasis} onClick={() => write({})}>
          Add hit
        </button>
      </Show>
    </>
  );
}
