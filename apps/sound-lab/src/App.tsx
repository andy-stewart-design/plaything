import { onSettled } from "solid-js";
import { sounds, sources } from "./sounds";
import { createSession } from "./session";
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

export default function App() {
  const {
    source,
    index,
    live,
    starting,
    error,
    volume,
    velocity,
    setVelocity,
    octave,
    setOctave,
    active,
    base,
    press,
    release,
    releaseAll,
    select,
    stop,
    start,
    changeSource,
    adjustVolume,
  } = createSession();

  onSettled(() => {
    function down(event: KeyboardEvent) {
      if (event.repeat || event.altKey || event.ctrlKey || event.metaKey)
        return;
      if (event.code === "Escape") select(index());
      if (!event.code.startsWith("Key")) return;
      const key = letters.indexOf(event.code.slice(3));
      if (key >= 0) press(event.code, [key]);
    }
    const up = (event: KeyboardEvent) => release(event.code);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", releaseAll);
    window.addEventListener("pagehide", releaseAll);
    document.addEventListener("visibilitychange", releaseAll);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", releaseAll);
      window.removeEventListener("pagehide", releaseAll);
      document.removeEventListener("visibilitychange", releaseAll);
    };
  });

  function playable(offsets: number[]) {
    const end = (event: PointerEvent) => release(`pointer${event.pointerId}`);
    return {
      onPointerDown(
        event: PointerEvent & { currentTarget: HTMLButtonElement },
      ) {
        if (event.button !== 0) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        press(`pointer${event.pointerId}`, offsets);
      },
      onPointerUp: end,
      onPointerCancel: end,
      onLostPointerCapture: end,
      onKeyDown(event: KeyboardEvent) {
        if (!event.repeat && (event.code === "Space" || event.code === "Enter"))
          press(event.code, offsets);
      },
    };
  }

  return (
    <main>
      <header>
        <div>
          <span class="eyebrow">Plaything / 01</span>
          <h1>Sound Lab</h1>
        </div>
        <button
          class="power"
          onClick={() =>
            live() || starting() ? stop() : void start(source(), index())
          }
        >
          {starting() ? "Cancel" : live() ? "Stop audio" : "Start audio"}
        </button>
      </header>
      <section aria-label="Sound source">
        <div class="row">
          <h2>Instrument</h2>
          <span class="status" data-live={live()} role="status">
            {live()
              ? "Live · 44.1 kHz · Stereo"
              : starting()
                ? "Loading audio"
                : "Audio off"}
          </span>
        </div>
        <div class="sources">
          {(["sloop", "loom", "peak"] as const).map((id) => (
            <button
              disabled={starting()}
              aria-pressed={source() === id ? "true" : "false"}
              onClick={() => changeSource(id)}
            >
              {sources[id]}
            </button>
          ))}
        </div>
        <div class="sounds">
          {sounds[source()].map((sound, i) => (
            <button
              disabled={starting()}
              aria-pressed={index() === i ? "true" : "false"}
              onClick={() => select(i)}
            >
              <span>{"engine" in sound ? sound.engine : "Hybrid"}</span>
              {sound.name}
            </button>
          ))}
        </div>
        {error() && <p role="alert">{error()}. Try starting audio again.</p>}
      </section>
      <section aria-label="Live audition">
        <div class="controls">
          <div class="octave">
            <button
              aria-label="Lower octave"
              disabled={octave() <= 1}
              onClick={() => setOctave(octave() - 1)}
            >
              −
            </button>
            <span>Octave {octave()}</span>
            <button
              aria-label="Raise octave"
              disabled={octave() >= 6}
              onClick={() => setOctave(octave() + 1)}
            >
              +
            </button>
          </div>
          <label>
            Velocity <output>{velocity()}</output>
            <input
              type="range"
              min="1"
              max="127"
              value={velocity()}
              onInput={(e) => setVelocity(e.currentTarget.valueAsNumber)}
            />
          </label>
          <label>
            Level <output>{volume()}%</output>
            <input
              type="range"
              min="0"
              max="100"
              disabled={starting()}
              value={volume()}
              onInput={(e) => {
                adjustVolume(e.currentTarget.valueAsNumber);
              }}
            />
          </label>
        </div>
        <div class="keys">
          {pitches.map((name, i) => (
            <button
              {...playable([i])}
              class={name.includes("♯") ? "black" : "white"}
              style={{ left: `${positions[i]! * 12.5}%` }}
              aria-label={`${name}${octave() + (i === 12 ? 1 : 0)}`}
              aria-pressed={active().includes(base() + i) ? "true" : "false"}
              disabled={!live()}
            >
              {letters[i]}
            </button>
          ))}
        </div>
        <div class="row footer">
          <button {...playable([0, 4, 7])} disabled={!live()}>
            Hold C major
          </button>
          <span>Play with A–K or hold the keys above.</span>
          <button disabled={!live()} onClick={() => select(index())}>
            Panic <kbd>Esc</kbd>
          </button>
        </div>
      </section>
      <a class="credits" href="./NOTICES.txt" target="_blank" rel="noreferrer">
        Firmware credits
      </a>
    </main>
  );
}
