import { createMemo, createSignal, For } from "solid-js";
import type { Session } from "./session";
import {
  compilePhrase,
  deletePhrase,
  phrases,
  readPhrases,
  sampleRate,
  savePhrase,
  type Phrase,
} from "./phrase";
import "./PhrasePlayer.css";

function load() {
  try {
    return { ...readPhrases(localStorage), error: "" };
  } catch (reason) {
    return { items: [] as Phrase[], skipped: 0, error: String(reason) };
  }
}

export function PhrasePlayer({ session: s }: { session: Session }) {
  const [library, setLibrary] = createSignal(load());
  const initial = phrases[0]!;
  const [source, setSource] = createSignal(initial);
  const [draft, setDraft] = createSignal(initial);
  const [name, setName] = createSignal("");
  const [editing, setEditing] = createSignal(false);
  const [loop, setLoop] = createSignal(false);
  const custom = () => library().items.includes(source());
  const dirty = () =>
    draft().score !== source().score ||
    draft().bpm !== source().bpm ||
    draft().tail !== source().tail;
  const compiled = createMemo(() => {
    try {
      return { plan: compilePhrase(draft()), error: "" };
    } catch (reason) {
      return {
        plan: null,
        error: reason instanceof Error ? reason.message : String(reason),
      };
    }
  });
  const plan = () => compiled().plan;
  const notes = () => plan()?.notes ?? [];
  const pitches = createMemo(() =>
    [...new Set(notes().map((n) => n.pitch))].sort((a, b) => b - a),
  );
  const now = createMemo(() => {
    const frame = s.position();
    const active = notes().filter((n) => n.start <= frame && frame < n.end);
    if (!active.length)
      return frame >= (plan()?.events.at(-1)?.frame ?? Infinity)
        ? "Tail"
        : "Rest";
    return (
      "MIDI " +
      active.map((n) => n.pitch).join(" ") +
      " · velocity " +
      [...new Set(active.map((n) => n.velocity))].join(", ")
    );
  });
  const frames = () => plan()?.frames ?? 1;
  const percent = (frame: number) => `${(100 * frame) / frames()}%`;
  const list = createMemo(() => [...phrases, ...library().items]);
  function choose(item: Phrase) {
    setSource(item);
    setDraft(item);
    setName("");
  }
  function save() {
    try {
      savePhrase(localStorage, { ...draft(), name: name() });
      const next = load();
      setLibrary(next);
      const saved = next.items.find((item) => item.name === name().trim());
      if (saved) choose(saved);
    } catch (reason) {
      setLibrary({ ...library(), error: String(reason) });
    }
  }
  function remove() {
    if (!window.confirm(`Delete the phrase “${source().name}”?`)) return;
    try {
      deletePhrase(localStorage, source().name);
      setLibrary(load());
      choose(initial);
    } catch (reason) {
      setLibrary({ ...library(), error: String(reason) });
    }
  }
  return (
    <section class="phrase" aria-label="Repeatable audition">
      <div class="transport">
        <h2>Phrase</h2>
        <select
          aria-label="Audition phrase"
          disabled={s.playing()}
          value={String(list().indexOf(source()))}
          onChange={(e) => {
            const item = list()[e.currentTarget.selectedIndex];
            if (
              item &&
              (!dirty() || window.confirm("Discard unsaved phrase changes?"))
            )
              choose(item);
            e.currentTarget.selectedIndex = list().indexOf(source());
            e.currentTarget.blur();
          }}
        >
          <For each={list()}>
            {(item, i) => (
              <option value={String(i())}>
                {phrases.includes(item) ? "" : "Saved · "}
                {item.name}
                {item === source() && dirty() ? " *" : ""}
              </option>
            )}
          </For>
        </select>
        <button
          aria-pressed={loop() ? "true" : "false"}
          onClick={() => setLoop(!loop())}
          disabled={s.playing()}
        >
          Loop
        </button>
        <button
          class="play"
          disabled={!s.live() || !plan()}
          title={
            s.live()
              ? "Start both patches from fresh state"
              : "Start audio to play a phrase"
          }
          onClick={() => {
            const p = plan();
            if (p) s.play(p, loop());
          }}
        >
          {s.playing() ? "Replay" : "Play"}
        </button>
        <button disabled={!s.playing()} onClick={s.panic}>
          Stop
        </button>
      </div>
      <div class="row preview">
        <div class="roll" aria-hidden="true">
          <For each={notes()}>
            {(n) => (
              <span
                style={{
                  left: percent(n.start),
                  width: percent(n.end - n.start),
                  top: `${((pitches().indexOf(n.pitch) + 0.5) * 100) / pitches().length}%`,
                  opacity: 0.3 + (0.7 * n.velocity) / 127,
                }}
              />
            )}
          </For>
          {s.playing() && <i style={{ left: percent(s.position()) }} />}
        </div>
        <small>
          {Number.isFinite(draft().bpm) ? draft().bpm : "–"} BPM ·{" "}
          {plan() ? (frames() / sampleRate).toFixed(1) : "–"} s
        </small>
        <button
          class="plain"
          aria-expanded={editing() ? "true" : "false"}
          onClick={() => setEditing(!editing())}
        >
          {editing() ? "Close" : "Program"}
        </button>
      </div>
      {s.playing() && <small>{now()} · Live input paused · Switch 1 / 2</small>}
      {compiled().error && <p role="alert">{compiled().error}</p>}
      {editing() && (
        <div class="phrase-editor">
          <label>
            Start beat · Length in beats · Velocity · MIDI pitches
            <textarea
              aria-label="Phrase score"
              rows="4"
              maxlength="4096"
              spellcheck={false}
              disabled={s.playing()}
              value={draft().score}
              onInput={(e) =>
                setDraft({ ...draft(), score: e.currentTarget.value })
              }
            />
          </label>
          <div class="timing">
            <label>
              BPM
              <input
                type="number"
                min="30"
                max="300"
                disabled={s.playing()}
                value={Number.isFinite(draft().bpm) ? draft().bpm : ""}
                onInput={(e) =>
                  setDraft({ ...draft(), bpm: e.currentTarget.valueAsNumber })
                }
              />
            </label>
            <label>
              Tail (s)
              <input
                type="number"
                min="0"
                max="30"
                step="0.5"
                disabled={s.playing()}
                value={Number.isFinite(draft().tail) ? draft().tail : ""}
                onInput={(e) =>
                  setDraft({ ...draft(), tail: e.currentTarget.valueAsNumber })
                }
              />
            </label>
            <button
              disabled={!dirty() || s.playing()}
              onClick={() => choose(source())}
            >
              Revert
            </button>
            {custom() && (
              <button class="plain" disabled={s.playing()} onClick={remove}>
                Delete
              </button>
            )}
          </div>
          <p>
            One gesture per line, starting at beat 0.{" "}
            <code>0 4 100 60 64 67</code> holds a C major chord for four beats.
            The tail adds listening time after release.
          </p>
          <form
            class="row"
            onSubmit={(e) => {
              e.preventDefault();
              save();
            }}
          >
            <input
              aria-label="Phrase name"
              placeholder="New phrase name"
              maxlength="64"
              value={name()}
              onInput={(e) => setName(e.currentTarget.value)}
            />
            <button disabled={!plan() || !name().trim()}>Save phrase</button>
          </form>
          {library().error && <p role="alert">{library().error}</p>}
          {library().skipped > 0 && (
            <p role="status">
              {library().skipped} incompatible phrases left in storage.
            </p>
          )}
        </div>
      )}
    </section>
  );
}
