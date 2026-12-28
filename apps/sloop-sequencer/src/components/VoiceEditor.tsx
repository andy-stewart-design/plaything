import { For } from "solid-js";
import type { LiveSynth, Synth } from "@plaything/sloop/sloop3";
import { Slider } from "./Controls";
import styles from "./Editor.module.css";

export function VoiceEditor(props: {
  voice: () => Synth["voice"] | undefined;
  edit: (action: (synth: LiveSynth) => void) => void;
}) {
  function summary() {
    const voice = props.voice();
    if (!voice) return;
    const { mode, voices } = voice.get();
    const modes = voice.parameters.find(
      (parameter) => parameter.key === "mode",
    );
    const label =
      (modes && "options" in modes
        ? modes.options.find(({ value }) => value === mode)?.label
        : undefined) ?? mode;
    const effective =
      mode === "poly"
        ? voices
        : mode === "unison"
          ? Math.min(8, Math.max(2, voices))
          : 1;
    const configured = effective === voices ? "" : ` (${voices} configured)`;
    return `${label} · ${mode === "poly" ? "up to " : ""}${effective} ${effective === 1 ? "voice" : "voices"}${configured}`;
  }

  return (
    <details class={styles.voice}>
      <summary>
        Voice <span>{summary()}</span>
      </summary>
      <div class={styles.voiceControls}>
        <For each={props.voice()?.parameters}>
          {(parameter) => {
            if ("options" in parameter) {
              const { key } = parameter;
              return (
                <label>
                  {parameter.label}
                  <select
                    value={props.voice()?.get(key)}
                    onChange={(e) => {
                      const option = parameter.options.find(
                        ({ value }) => value === e.currentTarget.value,
                      );
                      if (option)
                        props.edit((live) =>
                          live.voice.set({ [key]: option.value }),
                        );
                    }}
                  >
                    {parameter.options.map(({ value, label }) => (
                      <option
                        value={value}
                        selected={props.voice()?.get(key) === value}
                      >
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
              );
            }
            const { key } = parameter;
            return (
              <Slider
                name={parameter.label}
                min={parameter.min}
                max={parameter.max}
                value={props.voice()?.get(key) ?? parameter.min}
                change={(value) =>
                  props.edit((live) => live.voice.set({ [key]: value }))
                }
              />
            );
          }}
        </For>
      </div>
      <div class={styles.voiceFooter}>
        <p class={styles.hint}>
          Settings unused by the current mode are kept for later.
        </p>
        <button
          type="button"
          onClick={() => props.edit((live) => live.voice.reset())}
        >
          Reset voice
        </button>
      </div>
    </details>
  );
}
