import { createMemo, createSignal } from "solid-js";
import { pads, type DrumHit, type SynthStep } from "@plaything/sloop";
import { drumIndex, synths, kit } from "../demo";
import { noteName, numberLabel, title } from "../notes";
import { part, type Session } from "../session";
import type { Selection } from "../selection";
import { Icon, trackIcons } from "./Icon";
import styles from "./Sequence.module.css";

const columns = Array.from({ length: 16 }, (_, i) => i);
const lanes = [36, 38, 39, 42, 46, 37];
const orderedPads = [...pads].sort(
  ([a], [b]) =>
    (lanes.includes(a) ? lanes.indexOf(a) : 16) -
    (lanes.includes(b) ? lanes.indexOf(b) : 16),
);

function label(value: SynthStep) {
  if (value.type === "tie") return "—";
  if (value.type === "rest") return "";
  return noteName(value.notes[0]) + (value.notes.length > 1 ? "+" : "");
}

type Props = {
  session: Session;
  selection: Selection;
  offset: number;
  select: (selection: Selection) => void;
  openSound: (track: number) => void;
  page: (delta: number) => void;
  maxLength: number;
};

function Channel(props: {
  session: Session;
  index: number;
  selected: boolean;
  open: () => void;
}) {
  const { session, index } = props;
  const drums = index === drumIndex;
  const track = () => session.current()?.track(index + 1);
  const name = () =>
    drums
      ? (session.current()?.drums.kit() ?? kit) + " Kit"
      : title(track()?.presetName ?? synths[index].preset);
  return (
    <button
      class={styles.channel}
      aria-pressed={props.selected ? "true" : "false"}
      title="Edit sound"
      onClick={props.open}
    >
      <span class={styles.icon}>
        <Icon name={trackIcons[index]} size={21} />
      </span>
      <span>
        <strong>{name()}</strong>
        <small>
          {numberLabel(index + 1)} /{" "}
          {drums ? "DRUMS" : (track()?.engineName ?? synths[index].engine)}
        </small>
      </span>
    </button>
  );
}

function Mix(props: { session: Session; index: number }) {
  const { session, index } = props;
  const settings = createMemo(() => session.settings(index));
  return (
    <div class={styles.mix}>
      <input
        type="range"
        aria-label={`Track ${index + 1} level`}
        min={0}
        max={127}
        value={settings().level}
        title={`Level: ${settings().level}`}
        onInput={(e) => {
          const level = e.currentTarget.valueAsNumber;
          void session.run((s) => part(s, index).configure({ level }));
        }}
      />
      <button
        aria-label={`Mute track ${index + 1}`}
        aria-pressed={settings().mute ? "true" : "false"}
        onClick={() =>
          session.run((s) => {
            const track = part(s, index);
            track.configure({ mute: !track.settings().mute });
          })
        }
      >
        M
      </button>
    </div>
  );
}

function SynthCell(props: {
  value: SynthStep;
  name: string;
  selected: boolean;
  playing: boolean;
  disabled: boolean;
  select: () => void;
  clear: () => void;
}) {
  const value = createMemo(() => props.value);
  const note = () => {
    const v = value();
    return v.type === "note" ? v : undefined;
  };
  return (
    <button
      class={styles.cell}
      data-on={value().type !== "rest"}
      data-selected={props.selected}
      data-playing={props.playing}
      aria-label={`${props.name}: ${value().type === "tie" ? "tie" : label(value()) || "rest"}`}
      disabled={props.disabled}
      onClick={props.select}
      onContextMenu={(e) => {
        e.preventDefault();
        props.clear();
      }}
    >
      {label(value())}
      {note() && (
        <span
          class={styles.velocity}
          style={{ width: `${(note()?.velocity ?? 0) / 1.6}%` }}
        />
      )}
      {(note()?.ratchet ?? 1) > 1 && <small>×{note()?.ratchet}</small>}
    </button>
  );
}

function DrumLanes(props: {
  session: Session;
  expanded: boolean;
  offset: number;
  selection: Selection;
  steps: DrumHit[][];
  select: (pad: number, i: number, editOnly: boolean) => void;
}) {
  const settings = createMemo(() => props.session.settings(drumIndex));
  const index = (i: number) => props.offset + i;
  return (
    <div data-track={drumIndex} data-muted={settings().mute}>
      {orderedPads.map(([pad, name], row) => (
        <div
          class={styles.lane}
          hidden={!props.expanded && row >= lanes.length}
        >
          <button
            class={styles.pad}
            title={`Audition ${name} · MIDI ${pad}`}
            onClick={() => props.session.run((s) => s.drums.hit(pad))}
          >
            <Icon name="play" size={11} />
            {name}
          </button>
          <div class={styles.cells}>
            {columns.map((i) => {
              const hit = createMemo(() =>
                props.steps[i].find((h) => h.note === pad),
              );
              return (
                <button
                  class={styles.cell}
                  aria-label={`${name} step ${index(i) + 1}`}
                  aria-pressed={hit() ? "true" : "false"}
                  disabled={index(i) >= settings().length}
                  data-selected={
                    props.selection.track === drumIndex &&
                    props.selection.step === index(i) &&
                    props.selection.pad === pad
                  }
                  data-playing={
                    props.session.positions()[drumIndex] === index(i)
                  }
                  data-on={!!hit()}
                  style={{
                    "--strength": `${50 + (hit()?.velocity ?? 100) * 0.39}%`,
                  }}
                  onClick={(e) => props.select(pad, i, e.shiftKey)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    props.select(pad, i, true);
                  }}
                >
                  {(hit()?.ratchet ?? 1) > 1 ? "×" + hit()?.ratchet : ""}
                </button>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

export function Sequence(props: Props) {
  const session = props.session;
  const [expanded, setExpanded] = createSignal(false);
  const drums = createMemo(() =>
    columns.map((i) => session.drumStep(i + props.offset)),
  );
  const index = (i: number) => i + props.offset;
  const active = (track: number, i: number) =>
    session.positions()[track] === index(i);
  const selected = (track: number, i: number) =>
    props.selection.track === track && props.selection.step === index(i);

  function selectSynth(track: number, i: number) {
    const step = index(i);
    props.select({ ...props.selection, track, step });
    void session.run((s) => {
      const row = s.track(track + 1);
      const cell = row.step(step);
      if (cell.read().type === "rest") cell.note(synths[track].pitch);
    });
  }

  function selectDrum(pad: number, i: number, editOnly: boolean) {
    const step = index(i);
    props.select({ track: drumIndex, step, pad });
    if (editOnly) return;
    void session.run((s) => {
      const cell = s.drums.step(step);
      if (cell.read().some((h) => h.note === pad)) cell.remove(pad);
      else {
        cell.hit(pad);
        if (!s.playing) s.drums.hit(pad);
      }
    });
  }

  return (
    <section class={styles.rack} aria-label="Sequencer">
      <div class={styles.scroll}>
        <div class={styles.grid}>
          <div class={styles.ruler}>
            <span>Tracks</span>
            <div class={styles.cells}>
              {columns.map((i) => (
                <span>{numberLabel(index(i) + 1)}</span>
              ))}
            </div>
            <span>Level / Mute</span>
          </div>
          {trackIcons.map((_, track) => {
            const isDrums = track === drumIndex;
            const settings = createMemo(() => session.settings(track));
            return (
              <div
                data-track={track}
                data-muted={settings().mute}
                class={styles.row}
              >
                <Channel
                  index={track}
                  session={session}
                  selected={props.selection.track === track}
                  open={() => props.openSound(track)}
                />
                <div class={styles.cells}>
                  {columns.map((i) =>
                    isDrums ? (
                      <button
                        class={styles.summary}
                        data-playing={active(track, i)}
                        aria-label={`Drums step ${index(i) + 1}, ${drums()[i].length} hits`}
                        disabled={index(i) >= settings().length}
                        onClick={() =>
                          selectDrum(
                            drums()[i][0]?.note ?? props.selection.pad,
                            i,
                            true,
                          )
                        }
                      >
                        {drums()[i].map((hit) => (
                          <span style={{ height: `${hit.velocity / 5}px` }} />
                        ))}
                      </button>
                    ) : (
                      <SynthCell
                        name={`Synth ${track + 1} step ${index(i) + 1}`}
                        value={session.synthStep(track, index(i))}
                        selected={selected(track, i)}
                        playing={active(track, i)}
                        disabled={index(i) >= settings().length}
                        select={() => selectSynth(track, i)}
                        clear={() => {
                          const step = index(i);
                          void session.run((s) =>
                            s
                              .track(track + 1)
                              .step(step)
                              .clear(),
                          );
                        }}
                      />
                    ),
                  )}
                </div>
                <Mix index={track} session={session} />
              </div>
            );
          })}
          <DrumLanes
            session={session}
            expanded={expanded()}
            offset={props.offset}
            selection={props.selection}
            steps={drums()}
            select={selectDrum}
          />
        </div>
      </div>
      <footer>
        <button
          onClick={() => setExpanded((v) => !v)}
          aria-expanded={expanded() ? "true" : "false"}
        >
          <Icon name={expanded() ? "minus" : "plus"} size={14} />
          {expanded() ? "Fewer pads" : "10 more pads"}
        </button>
        <span class={styles.hint}>
          Click to add or edit · Right-click a note to clear, a drum hit to edit
        </span>
        <div class={styles.pages}>
          <button
            aria-label="Previous steps"
            disabled={props.offset === 0}
            onClick={() => props.page(-1)}
          >
            <Icon name="left" />
          </button>
          {numberLabel(props.offset + 1)} – {numberLabel(props.offset + 16)}
          <button
            aria-label="Next steps"
            disabled={props.offset + 16 >= props.maxLength}
            onClick={() => props.page(1)}
          >
            <Icon name="right" />
          </button>
        </div>
      </footer>
    </section>
  );
}
