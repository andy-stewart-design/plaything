import { createMemo, createSignal, Show } from "solid-js";
import { pads, type TrackEvent } from "@plaything/sloop/sloop3";
import { noteName, numberLabel, title } from "../notes";
import type { Session } from "../session";
import { defaultPitch, trackIndices, type Selection } from "../selection";
import { Icon, trackIcons } from "./Icon";
import styles from "./Sequence.module.css";

const columns = Array.from({ length: 16 }, (_, i) => i);
const lanes = [36, 38, 39, 42, 46, 37];
const orderedPads = [...pads].sort(
  ([a], [b]) =>
    (lanes.includes(a) ? lanes.indexOf(a) : pads.length) -
    (lanes.includes(b) ? lanes.indexOf(b) : pads.length),
);

function eventDetails(event: Omit<TrackEvent, "step">) {
  return `${event.velocity} velocity${event.ratchet > 1 ? `, ${event.ratchet} triggers` : ""}${event.accent ? ", accent" : ""}`;
}

function selectWithKeyboard(event: KeyboardEvent, select: () => void) {
  if (!event.shiftKey || (event.key !== "Enter" && event.key !== " ")) return;
  event.preventDefault();
  if (!event.repeat) select();
}

function lockDetails(count: number) {
  return count ? `, ${count} ${count === 1 ? "lock" : "locks"}` : "";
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
          void session.run((s) => s.track(index + 1).set("level", level));
        }}
      />
      <button
        aria-label={`Mute track ${index + 1}`}
        aria-pressed={settings().mute ? "true" : "false"}
        onClick={() =>
          session.run((s) => {
            const track = s.track(index + 1);
            track.set("mute", !track.get("mute"));
          })
        }
      >
        M
      </button>
    </div>
  );
}

function readPage(session: Session, track: number, offset: number) {
  const instrument = session
    .score()
    .track(track + 1)
    .instrument();
  return columns.map((i) => {
    const cell = instrument.step(offset + i);
    return { events: cell.read(), lockCount: Object.keys(cell.locks).length };
  });
}

function TrackRow(props: Props & { track: number; laneTrack?: number }) {
  const { session, track } = props;
  const settings = createMemo(() => session.settings(track));
  const sound = createMemo(() => {
    const instrument = session
      .score()
      .track(track + 1)
      .instrument();
    return instrument.kind === "drums"
      ? { drums: true, name: `${instrument.kitName} Kit`, engine: "DRUMS" }
      : {
          drums: false,
          name: title(instrument.presetName),
          engine: instrument.engineName,
        };
  });
  const page = createMemo(() => readPage(session, track, props.offset));

  return (
    <div
      data-track={track}
      data-muted={settings().mute ? "" : undefined}
      class={styles.row}
    >
      <button
        class={styles.channel}
        aria-pressed={props.selection.track === track ? "true" : "false"}
        title={`Edit sound for track ${track + 1}`}
        onClick={() => props.openSound(track)}
      >
        <span class={styles.icon}>
          <Icon name={sound().drums ? "drum" : trackIcons[track]} size={21} />
        </span>
        <span>
          <strong>{sound().name}</strong>
          <small>
            {numberLabel(track + 1)} / {sound().engine}
            {sound().drums && props.laneTrack === track && " · PADS"}
          </small>
        </span>
      </button>
      <div class={styles.cells}>
        {columns.map((i) => {
          const step = () => props.offset + i;
          const data = () => page()[i];
          const selected = () =>
            props.selection.track === track && props.selection.step === step();
          const playing = () => session.positions()[track] === step();
          const event = () =>
            (selected() &&
              data().events.find(
                ({ midi }) => midi === props.selection.midi,
              )) ||
            data().events[0];
          const noteLabel = () => {
            const current = event();
            return current
              ? noteName(current.midi) + (data().events.length > 1 ? "+" : "")
              : "";
          };
          const editSynth = (clear: boolean, selectOnly: boolean) => {
            const position = step();
            const current = event();
            const midi = current?.midi ?? defaultPitch(track);
            if (!clear) props.select({ track, step: position, midi });
            if (selectOnly) return;
            if (clear ? !current : !!current) return;
            void session.run((s) => {
              const slot = s.track(track + 1);
              const instrument = slot.instrument();
              if (instrument.kind !== "synth" || position >= slot.get("length"))
                return;
              const cell = instrument.step(position);
              if (clear) cell.remove(midi);
              else if (!cell.read().length) cell.note(midi);
            });
          };

          return (
            <Show
              when={sound().drums}
              fallback={
                <button
                  class={styles.cell}
                  data-on={event() ? "" : undefined}
                  data-selected={selected() ? "" : undefined}
                  aria-current={selected() ? "true" : undefined}
                  data-playing={playing() ? "" : undefined}
                  data-locked={data().lockCount ? "" : undefined}
                  aria-label={`Synth ${track + 1} step ${step() + 1}: ${
                    data()
                      .events.map(({ midi }) => noteName(midi))
                      .join(", ") || "rest"
                  }${event() ? `; ${noteLabel()} ${eventDetails(event())}` : ""}${lockDetails(data().lockCount)}`}
                  title={`${event() ? `${noteLabel()}, ${eventDetails(event())}` : "Rest"}${lockDetails(data().lockCount)}`}
                  disabled={step() >= settings().length}
                  onClick={(e) => editSynth(false, e.shiftKey)}
                  onKeyDown={(e) =>
                    selectWithKeyboard(e, () => editSynth(false, true))
                  }
                  onContextMenu={(e) => {
                    e.preventDefault();
                    editSynth(true, false);
                  }}
                >
                  {noteLabel()}
                  {event() && (
                    <span
                      class={styles.velocity}
                      style={{ width: `${event().velocity / 1.6}%` }}
                    />
                  )}
                  {(event()?.ratchet ?? 1) > 1 && (
                    <small>×{event().ratchet}</small>
                  )}
                </button>
              }
            >
              <button
                class={styles.summary}
                data-selected={selected() ? "" : undefined}
                aria-current={selected() ? "true" : undefined}
                data-playing={playing() ? "" : undefined}
                data-locked={data().lockCount ? "" : undefined}
                aria-label={`Drum track ${track + 1} step ${step() + 1}: ${data().events.length ? `${data().events.length} hits` : "rest"}${lockDetails(data().lockCount)}`}
                title={`${data().events.length ? `${data().events.length} hits` : "Rest"}${lockDetails(data().lockCount)}`}
                disabled={step() >= settings().length}
                onClick={() =>
                  props.select({
                    track,
                    step: step(),
                    midi: selected()
                      ? props.selection.midi
                      : (event()?.midi ??
                        (props.selection.track === track
                          ? props.selection.midi
                          : 36)),
                  })
                }
              >
                {data().events.map((hit) => (
                  <span style={{ height: `${hit.velocity / 5}px` }} />
                ))}
              </button>
            </Show>
          );
        })}
      </div>
      <Mix index={track} session={session} />
    </div>
  );
}

function DrumLanes(props: Props & { track: number; expanded: boolean }) {
  const { session } = props;
  const settings = createMemo(() => session.settings(props.track));
  const page = createMemo(() => readPage(session, props.track, props.offset));
  const name = createMemo(() => {
    const instrument = session
      .score()
      .track(props.track + 1)
      .instrument();
    return instrument.kind === "drums" ? instrument.kitName : "";
  });

  function select(pad: number, step: number, editOnly: boolean) {
    const track = props.track;
    props.select({ track, step, midi: pad });
    if (editOnly) return;
    void session.run((s) => {
      const slot = s.track(track + 1);
      const instrument = slot.instrument();
      if (instrument.kind !== "drums" || step >= slot.get("length")) return;
      const cell = instrument.step(step);
      if (cell.read(pad)) cell.remove(pad);
      else {
        cell.hit(pad);
        if (!s.playing) instrument.hit(pad);
      }
    });
  }

  return (
    <div data-track={props.track} data-muted={settings().mute ? "" : undefined}>
      <div class={styles.kitLabel}>
        {numberLabel(props.track + 1)} / {name()} Kit pads
      </div>
      {orderedPads.map(([pad, label], row) => (
        <div
          class={styles.lane}
          hidden={
            !props.expanded &&
            row >= lanes.length &&
            !(
              props.selection.track === props.track &&
              props.selection.midi === pad
            )
          }
        >
          <button
            class={styles.pad}
            aria-label={`Audition ${label} on track ${props.track + 1}`}
            title={`Audition ${label} · MIDI ${pad}`}
            onClick={() => {
              const track = props.track;
              void session.run((s) => {
                const instrument = s.track(track + 1).instrument();
                if (instrument.kind === "drums") instrument.hit(pad);
              });
            }}
          >
            <Icon name="play" size={11} />
            {label}
          </button>
          <div class={styles.cells}>
            {columns.map((i) => {
              const step = () => props.offset + i;
              const hit = createMemo(() =>
                page()[i].events.find(({ midi }) => midi === pad),
              );
              const description = () => {
                const event = hit();
                return event ? eventDetails(event) : "rest";
              };
              const selected = () =>
                props.selection.track === props.track &&
                props.selection.step === step() &&
                props.selection.midi === pad;
              return (
                <button
                  class={styles.cell}
                  aria-label={`${label}, track ${props.track + 1} step ${step() + 1}: ${description()}`}
                  title={description()}
                  aria-pressed={hit() ? "true" : "false"}
                  disabled={step() >= settings().length}
                  data-selected={selected() ? "" : undefined}
                  aria-current={selected() ? "true" : undefined}
                  data-playing={
                    session.positions()[props.track] === step() ? "" : undefined
                  }
                  data-on={hit() ? "" : undefined}
                  style={{
                    "--strength": `${50 + (hit()?.velocity ?? 100) * 0.39}%`,
                  }}
                  onClick={(e) => select(pad, step(), e.shiftKey)}
                  onKeyDown={(e) =>
                    selectWithKeyboard(e, () => select(pad, step(), true))
                  }
                  onContextMenu={(e) => {
                    e.preventDefault();
                    select(pad, step(), true);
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
  const [expanded, setExpanded] = createSignal(false);
  const kitTracks = createMemo(() =>
    trackIndices.filter(
      (track) =>
        props.session
          .score()
          .track(track + 1)
          .instrument().kind === "drums",
    ),
  );
  const laneTrack = createMemo((previous: number | undefined) => {
    const tracks = kitTracks();
    if (tracks.includes(props.selection.track)) return props.selection.track;
    return previous !== undefined && tracks.includes(previous)
      ? previous
      : tracks[0];
  });

  return (
    <section
      class={styles.rack}
      aria-label="Sequencer"
      aria-describedby="sequence-hint"
    >
      <div class={styles.scroll}>
        <div class={styles.grid}>
          <div class={styles.ruler}>
            <span>Tracks</span>
            <div class={styles.cells}>
              {columns.map((i) => (
                <span>{numberLabel(props.offset + i + 1)}</span>
              ))}
            </div>
            <span>Level / Mute</span>
          </div>
          {trackIndices.map((track) => (
            <TrackRow {...props} track={track} laneTrack={laneTrack()} />
          ))}
          <Show when={laneTrack() !== undefined}>
            <DrumLanes
              {...props}
              track={laneTrack() ?? 0}
              expanded={expanded()}
            />
          </Show>
        </div>
      </div>
      <footer>
        <Show when={laneTrack() !== undefined}>
          <button
            onClick={() => setExpanded((v) => !v)}
            aria-expanded={expanded() ? "true" : "false"}
          >
            <Icon name={expanded() ? "minus" : "plus"} size={14} />
            {expanded() ? "Fewer pads" : "All pads"}
          </button>
        </Show>
        <span id="sequence-hint" class={styles.hint}>
          Shift-click or Shift+Enter to select only · Right-click a note to
          remove it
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
