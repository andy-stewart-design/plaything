import { createMemo, createSignal, For, onSettled } from "solid-js";
import { Browser } from "./Browser";
import { RuntimeMonitor, RuntimeParts } from "./Runtime";
import { sources } from "./catalog";
import { controls } from "./patch";
import { createSession, type Session } from "./session";
import "./App.css";

const letters = "AWSEDFTGYHUJK";
const pitches = [
  "C",
  "C♯",
  "D",
  "D♯",
  "E",
  "F",
  "F♯",
  "G",
  "G♯",
  "A",
  "A♯",
  "B",
  "C",
];
const positions = [0, 1, 1, 2, 2, 3, 4, 4, 5, 5, 6, 6, 7];
const db = (n: number) => `${n > 0 ? "+" : ""}${n.toFixed(1)} dB`;

function Keyboard({ session: s }: { session: Session }) {
  onSettled(() => {
    function down(event: KeyboardEvent) {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey)
        return;
      if (event.code === "Escape") s.panic();
      if (
        (event.target instanceof HTMLInputElement &&
          event.target.type !== "range") ||
        event.target instanceof HTMLTextAreaElement ||
        event.target instanceof HTMLSelectElement
      )
        return;
      if (event.code === "Digit1" || event.code === "Digit2")
        s.setSlot(event.code === "Digit1" ? 0 : 1);
      if (!event.code.startsWith("Key")) return;
      const key = letters.indexOf(event.code.slice(3));
      if (key >= 0) s.press(event.code, [key]);
    }
    const up = (event: KeyboardEvent) => s.release(event.code);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", s.releaseAll);
    window.addEventListener("pagehide", s.releaseAll);
    document.addEventListener("visibilitychange", s.releaseAll);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", s.releaseAll);
      window.removeEventListener("pagehide", s.releaseAll);
      document.removeEventListener("visibilitychange", s.releaseAll);
    };
  });
  function playable(offsets: number[]) {
    const end = (event: PointerEvent) => s.release(`pointer${event.pointerId}`);
    return {
      onPointerDown(
        event: PointerEvent & { currentTarget: HTMLButtonElement },
      ) {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        s.press(`pointer${event.pointerId}`, offsets);
      },
      onPointerUp: end,
      onPointerCancel: end,
      onLostPointerCapture: end,
      onKeyDown(event: KeyboardEvent) {
        if (!event.repeat && (event.code === "Space" || event.code === "Enter"))
          s.press(event.code, offsets);
      },
    };
  }
  return (
    <section aria-label="Live audition">
      <div class="controls">
        <div class="row octave">
          <button
            aria-label="Lower octave"
            disabled={s.octave() <= 1}
            onClick={() => s.setOctave(s.octave() - 1)}
          >
            −
          </button>
          <span>Octave {s.octave()}</span>
          <button
            aria-label="Raise octave"
            disabled={s.octave() >= 6}
            onClick={() => s.setOctave(s.octave() + 1)}
          >
            +
          </button>
        </div>
        <label>
          Tempo <output>{s.bpm()} BPM</output>
          <input
            type="range"
            min="40"
            max="240"
            step="1"
            value={s.bpm()}
            onInput={(e) => s.setBpm(e.currentTarget.valueAsNumber)}
          />
        </label>
        <label>
          Velocity <output>{s.velocity()}</output>
          <input
            type="range"
            min="1"
            max="127"
            value={s.velocity()}
            onInput={(e) => s.setVelocity(e.currentTarget.valueAsNumber)}
          />
        </label>
        <button
          class="midi"
          aria-pressed={s.midiState() === "on" ? "true" : "false"}
          disabled={!s.live() || s.midiState() === "waiting"}
          title={
            s.live()
              ? "Receive notes from connected MIDI inputs"
              : "Start audio to enable MIDI"
          }
          onClick={() => void s.toggleMidi()}
        >
          {s.midiState() === "on"
            ? "Disconnect MIDI"
            : s.midiState() === "waiting"
              ? "Connecting…"
              : "Connect MIDI"}
        </button>
      </div>
      {s.midiState() === "on" && (
        <p role="status">
          MIDI · {s.midiNames().join(", ") || "Waiting for a device"}
        </p>
      )}
      {s.midiError() && <p role="alert">{s.midiError()}</p>}
      <div class="keys">
        {pitches.map((name, i) => (
          <button
            {...playable([i])}
            class={name.includes("♯") ? "black" : "white"}
            style={{ left: `${positions[i]! * 12.5}%` }}
            aria-label={`${name}${s.octave() + (i === 12 ? 1 : 0)}`}
            aria-pressed={s.active().includes(s.base() + i) ? "true" : "false"}
            disabled={!s.live()}
          >
            {letters[i]}
          </button>
        ))}
      </div>
      <div class="row footer">
        <button {...playable([0, 4, 7])} disabled={!s.live()}>
          Hold C major
        </button>
        <span>Play A–K · Switch 1 / 2</span>
        <button disabled={!s.live()} onClick={s.panic}>
          Panic <kbd>Esc</kbd>
        </button>
      </div>
    </section>
  );
}

function Notebook({ session: s }: { session: Session }) {
  const [tag, setTag] = createSignal("");
  const key = () => s.current().key;
  return (
    <section
      class="notebook"
      aria-label="Preset notes"
      hidden={s.runtimeMode()}
    >
      <div class="row">
        <h2>
          {s.current().name} <span>· {sources[s.current().source]}</span>
        </h2>
        <button
          class="plain"
          aria-pressed={s.details().favorite ? "true" : "false"}
          onClick={() => s.favorite(key())}
        >
          {s.details().favorite ? "★ Favourite" : "☆ Favourite"}
        </button>
      </div>
      <textarea
        aria-label="Notes"
        rows="2"
        placeholder="What do you hear?"
        value={s.details().notes}
        onInput={(e) => s.update(key(), { notes: e.currentTarget.value })}
      />
      <form
        class="row"
        onSubmit={(e) => {
          e.preventDefault();
          if (tag().trim())
            s.update(key(), {
              collections: [...s.details().collections, tag().trim()],
            });
          setTag("");
        }}
      >
        <input
          aria-label="Collection name"
          placeholder="New or existing collection"
          list="collections"
          value={tag()}
          onInput={(e) => setTag(e.currentTarget.value)}
        />
        <datalist id="collections">
          <For each={s.collections()}>{(name) => <option value={name} />}</For>
        </datalist>
        <button disabled={!tag().trim()}>+ Add</button>
      </form>
      <div class="tags">
        <For each={s.details().collections}>
          {(name) => (
            <button
              aria-label={`Remove from ${name}`}
              onClick={() =>
                s.update(key(), {
                  collections: s
                    .details()
                    .collections.filter((c) => c !== name),
                })
              }
            >
              {name} ×
            </button>
          )}
        </For>
      </div>
      {s.saveError() && (
        <p role="alert">Changes are only in memory. {s.saveError()}</p>
      )}
    </section>
  );
}

export default function App() {
  const s = createSession();
  return (
    <main data-slot={s.slot()}>
      <header>
        <div class="brand">
          <span>Plaything</span>
          <h1>Sound Lab</h1>
        </div>
        <div class="mode lab-mode" role="group" aria-label="Listening mode">
          <button
            aria-pressed={s.runtimeMode() ? "false" : "true"}
            disabled={s.starting()}
            onClick={() => void s.switchMode(false)}
          >
            Presets
          </button>
          <button
            aria-pressed={s.runtimeMode() ? "true" : "false"}
            disabled={s.starting()}
            onClick={() => void s.switchMode(true)}
          >
            Runtime A/B
          </button>
        </div>
        <div class="row power-controls">
          <label>
            Monitor Level <output>{s.volume()}%</output>
            <input
              type="range"
              min="0"
              max="100"
              value={s.volume()}
              onInput={(e) => s.setVolume(e.currentTarget.valueAsNumber)}
            />
          </label>
          <button class="power" onClick={() => void s.toggle()}>
            {s.starting() ? "Cancel" : s.live() ? "Stop audio" : "Start audio"}
          </button>
        </div>
      </header>
      {s.error() && <p role="alert">{s.error()}. Try starting audio again.</p>}
      <div class="workspace">
        <Browser session={s} />
        {s.runtimeMode() && <RuntimeParts session={s} />}
        <div class="workbench">
          {s.runtimeMode() && <RuntimeMonitor session={s} />}
          <section aria-label="Comparison" hidden={s.runtimeMode()}>
            <div class="row">
              <h2>Compare</h2>
              <div class="mode">
                <button
                  aria-pressed={!s.matching() ? "true" : "false"}
                  onClick={() => s.setMatching(false)}
                >
                  Raw
                </button>
                <button
                  aria-pressed={s.matching() ? "true" : "false"}
                  onClick={() => s.setMatching(true)}
                >
                  Matched
                </button>
              </div>
            </div>
            <div class="slots">
              {([0, 1] as const).map((i) => {
                const patch = () => s.pair()[i];
                const sound = createMemo(() => patch().sound);
                const octave = createMemo(() =>
                  controls(sound()).find(
                    (c) => c.group === "Pitch" && c.label === "Octave",
                  ),
                );
                const transpose = () => {
                  const c = octave();
                  if (!c) return "";
                  const offset =
                    c.choices?.[(patch().edits[c.id] ?? c.value) - c.min];
                  return offset && offset !== "0" ? ` · ${offset} oct` : "";
                };
                const saved = createMemo(() => s.variation(patch()));
                return (
                  <button
                    class="card"
                    aria-pressed={s.slot() === i ? "true" : "false"}
                    onClick={() => s.setSlot(i)}
                  >
                    <span class="row">
                      <b>{i === 0 ? "A" : "B"}</b>
                      <small>
                        {s.matching() ? db(s.trim(sound())) : "Raw"}
                      </small>
                    </span>
                    <strong>{saved()?.name ?? sound().name}</strong>
                    {Object.keys(patch().edits).length > 0 && (
                      <small>
                        {saved() ? "From " + sound().name : "Edited · unsaved"}
                      </small>
                    )}
                    <small>
                      {sources[sound().source]} · {sound().engine.toUpperCase()}
                      {transpose()}
                    </small>
                  </button>
                );
              })}
            </div>
            <div class="row correction">
              <label>
                Fine trim <output>{db(s.details().trim)}</output>
                <input
                  type="range"
                  min="-12"
                  max="12"
                  step="0.5"
                  disabled={!s.matching()}
                  value={s.details().trim}
                  onInput={(e) =>
                    s.update(s.current().key, {
                      trim: e.currentTarget.valueAsNumber,
                    })
                  }
                />
              </label>
              <button
                class="plain"
                disabled={!s.matching() || !s.details().trim}
                onClick={() => s.update(s.current().key, { trim: 0 })}
              >
                Reset
              </button>
            </div>
          </section>
          <Keyboard session={s} />
          <Notebook session={s} />
        </div>
      </div>
      <footer class="row">
        <span>
          {s.runtimeMode()
            ? "Experimental · Part settings last until you reload the page."
            : "Notes, favourites and variations stay in this browser."}
        </span>
        <a href="./NOTICES.txt" target="_blank" rel="noreferrer">
          Firmware credits
        </a>
      </footer>
    </main>
  );
}
