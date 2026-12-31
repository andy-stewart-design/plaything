import { fullPresets, recipes, type Recipe } from "./audio";
import { Parameter } from "./Editor";
import { createMemo, For } from "solid-js";
import type { Control } from "./patch";
import type { Session } from "./session";

const names = Object.keys(recipes) as Recipe[];

export function RuntimeParts({ session: s }: { session: Session }) {
  return (
    <section class="runtime-parts" aria-label="Runtime parts">
      <div class="row">
        <button
          disabled={s.starting() || s.changingComparison()}
          aria-pressed={s.comparisonMode() === "parts" ? "true" : "false"}
          onClick={() => s.setComparisonMode("parts")}
        >
          Dry · three parts
        </button>
        <button
          disabled={s.starting() || s.changingComparison()}
          aria-pressed={s.comparisonMode() === "analog-dry" ? "true" : "false"}
          onClick={() => s.setComparisonMode("analog-dry")}
        >
          Dry · one part
        </button>
        <button
          disabled={s.starting() || s.changingComparison()}
          aria-pressed={s.comparisonMode() === "full" ? "true" : "false"}
          onClick={() => s.setComparisonMode("full")}
        >
          Full · one part
        </button>
      </div>
      {s.comparisonMode() !== "parts" ? (
        <div class="runtime-part">
          <label>
            Preset{" "}
            <select
              aria-label="One-part preset"
              disabled={s.starting() || s.changingComparison()}
              value={s.fullPreset().id}
              onChange={(e) => {
                s.setFullPreset(Number(e.currentTarget.value));
                e.currentTarget.blur();
              }}
            >
              {fullPresets.map((preset) => (
                <option value={preset.id}>{preset.name}</option>
              ))}
            </select>
          </label>
          {s.comparisonMode() === "full" && <FullEditor session={s} />}
          <p>
            Selecting a preset resets A and B, replays held notes, and cuts old
            tails. Comparison graphs can be switched live; old tails are cut.
            Escape stops audio.
          </p>
        </div>
      ) : (
        <>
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
                    disabled={s.starting() || s.changingComparison()}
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
                    disabled={s.starting() || s.changingComparison()}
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
                    disabled={s.starting() || s.changingComparison()}
                    value={part().value}
                    onInput={(e) =>
                      s.editPart(i, e.currentTarget.valueAsNumber)
                    }
                  />
                </label>
              </div>
            );
          })}
          <p>
            All parts play every note. Solo changes only what you hear. Reload
            restores that part’s preset and retriggers held notes.
          </p>
        </>
      )}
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
        <h2>
          {s.comparisonMode() === "full" ? "Full comparison" : "Dry comparison"}
        </h2>
        <small>
          {s.comparisonMode() === "full"
            ? `One part · ${s.fullMatching() ? "matched" : "raw"}`
            : s.comparisonMode() === "analog-dry"
              ? "One part · raw tap · 0.25 headroom"
              : heard()}
        </small>
      </div>
      {s.comparisonMode() === "full" && (
        <div class="row">
          <button
            aria-pressed={s.fullMatching() ? "false" : "true"}
            onClick={() => s.setFullMatching(false)}
          >
            Raw
          </button>
          <button
            aria-pressed={s.fullMatching() ? "true" : "false"}
            onClick={() => s.setFullMatching(true)}
          >
            Matched
          </button>
          {s.fullMatching() && <small>Trim {s.fullTrim().toFixed(1)} dB</small>}
        </div>
      )}
      <div class="slots">
        {([0, 1] as const).map((i) => (
          <button
            class="card"
            aria-pressed={s.slot() === i ? "true" : "false"}
            onClick={() => s.setSlot(i)}
          >
            <b>{i ? "B" : "A"}</b>
            <strong>
              {i
                ? "Plaything runtime"
                : s.comparisonMode() !== "parts"
                  ? "Original SLOOP"
                  : "Original engines"}
            </strong>
            <small>
              {s.comparisonMode() !== "parts"
                ? i
                  ? "One-part runtime"
                  : "One-part reference"
                : i
                  ? "One shared WASM instance"
                  : "One reference per part"}
            </small>
          </button>
        ))}
      </div>
      <p>
        {s.comparisonMode() === "full"
          ? "Hold a chord and switch with 1 / 2. Linked controls affect both sides. Matching applies the same preset trim to both sides."
          : s.comparisonMode() === "analog-dry"
            ? "Hold a chord and switch with 1 / 2. Dry raw taps use 0.25 headroom, no loudness matching."
            : "Hold a chord and switch with 1 / 2. Edits affect both sides. Same gain, no track effects, returns, limiter or loudness matching."}
      </p>
    </section>
  );
}

function FullEditor({ session: s }: { session: Session }) {
  const groups = createMemo(() => {
    const result = new Map<string, Control[]>();
    for (const c of s.fullParameters()) {
      if (!result.has(c.group)) result.set(c.group, []);
      result.get(c.group)!.push(c);
    }
    return [...result];
  });
  return (
    <div class="editor" style={{ "max-height": "22rem", overflow: "auto" }}>
      <div class="row">
        <h2>Linked Full editor</h2>
        <button
          disabled={
            s.starting() ||
            s.changingComparison() ||
            !Object.keys(s.fullEdits()).length
          }
          onClick={s.resetFull}
        >
          Factory reset
        </button>
      </div>
      <p class="advice">
        Edits affect both sides without resetting notes or tails. Changing voice
        mode or effective unison count cuts sounding notes; play a new key.
        Muted sends let tails ring.
      </p>
      <fieldset
        disabled={s.changingComparison()}
        style={{ border: "0", padding: "0", margin: "0" }}
      >
        <For each={groups()}>
          {([group, params]) => (
            <div class="control-group">
              <h3>{group}</h3>
              <div class="knobs">
                <For each={params}>
                  {(c) =>
                    c.bypass ? (
                      <button
                        aria-pressed={
                          s.fullEdits()[c.id] === 1 ? "true" : "false"
                        }
                        disabled={s.starting() || s.changingComparison()}
                        onClick={() =>
                          s.editFull(c, s.fullEdits()[c.id] === 1 ? 0 : 1)
                        }
                      >
                        Bypass {c.label}
                      </button>
                    ) : (
                      <Parameter
                        session={s}
                        control={c}
                        edits={s.fullEdits}
                        onEdit={s.editFull}
                      />
                    )
                  }
                </For>
              </div>
            </div>
          )}
        </For>
      </fieldset>
    </div>
  );
}
