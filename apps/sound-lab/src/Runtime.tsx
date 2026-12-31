import { recipes, type Recipe } from "./audio";
import type { Session } from "./session";

const names = Object.keys(recipes) as Recipe[];

export function RuntimeParts({ session: s }: { session: Session }) {
  return (
    <section class="runtime-parts" aria-label="Runtime parts">
      <div class="row">
        <h2>
          Parts <span>· linked A/B</span>
        </h2>
        <button
          aria-pressed={s.solo() === null ? "true" : "false"}
          onClick={() => s.setSolo(null)}
        >
          Hear mix
        </button>
      </div>
      {[0, 1, 2].map((i) => {
        const part = () => s.parts()[i]!;
        const control = () =>
          part().preset === "dusty pad"
            ? "Width"
            : part().preset === "rayon"
              ? "Brightness"
              : "Cutoff";
        return (
          <div class="runtime-part">
            <div class="row">
              <button
                aria-pressed={s.solo() === i ? "true" : "false"}
                onClick={() => s.setSolo(i)}
              >
                Solo {i + 1}
              </button>
              <select
                aria-label={`Part ${i + 1} preset`}
                disabled={s.starting()}
                value={part().preset}
                onChange={(e) => {
                  s.loadPart(i, e.currentTarget.value as Recipe);
                  e.currentTarget.blur();
                }}
              >
                {names.map((name) => (
                  <option value={name}>
                    {name === "rayon" || name === "dusty pad"
                      ? `LOOM · ${name}`
                      : `SLOOP · ${name}`}
                  </option>
                ))}
              </select>
              <button
                class="plain"
                aria-label={`Reload part ${i + 1}`}
                disabled={s.starting()}
                onClick={() => s.loadPart(i, part().preset)}
              >
                Reload
              </button>
            </div>
            <label>
              {control()} <output>{part().value}</output>
              <input
                type="range"
                min="0"
                max="127"
                aria-label={`Part ${i + 1} ${control()}`}
                disabled={s.starting()}
                value={part().value}
                onInput={(e) => s.editPart(i, e.currentTarget.valueAsNumber)}
              />
            </label>
          </div>
        );
      })}
      <p>
        All parts play every note. Solo changes only what you hear. Reload
        restores that part’s preset and retriggers held notes.
      </p>
    </section>
  );
}

export function RuntimeMonitor({ session: s }: { session: Session }) {
  const heard = () => {
    const solo = s.solo();
    return solo === null
      ? "Mix · all three parts"
      : `Solo ${solo + 1} · ${s.parts()[solo]!.preset}`;
  };
  return (
    <section aria-label="Runtime comparison">
      <div class="row">
        <h2>Dry comparison</h2>
        <small>{heard()}</small>
      </div>
      <div class="slots">
        {([0, 1] as const).map((i) => (
          <button
            class="card"
            aria-pressed={s.slot() === i ? "true" : "false"}
            onClick={() => s.setSlot(i)}
          >
            <b>{i ? "B" : "A"}</b>
            <strong>{i ? "Plaything runtime" : "Original engines"}</strong>
            <small>
              {i ? "One shared WASM instance" : "One reference per part"}
            </small>
          </button>
        ))}
      </div>
      <p>
        Hold a chord and switch with 1 / 2. Edits affect both sides. Same gain,
        no track effects, returns, limiter or loudness matching.
      </p>
    </section>
  );
}
