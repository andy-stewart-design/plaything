import { For, Show } from "solid-js";
import { engines, kits, type LiveSynth } from "@plaything/sloop/sloop3";
import type { Session } from "../session";
import { Slider } from "./Controls";
import { VoiceEditor } from "./VoiceEditor";
import styles from "./Editor.module.css";

export function SoundEditor(props: { session: Session; track: number }) {
  const instrument = () =>
    props.session
      .score()
      .track(props.track + 1)
      .instrument();
  const synth = () => {
    const current = instrument();
    return current.kind === "synth" ? current : undefined;
  };
  const kit = () => {
    const current = instrument();
    return current.kind === "drums" ? current.kitName : undefined;
  };
  const presets = () =>
    engines.find(({ name }) => name === synth()?.engineName)?.presets ?? [];

  function assign(kind: "synth" | "drums") {
    const track = props.track;
    const previous = instrument().kind;
    if (
      kind === previous ||
      !window.confirm(
        `Change track ${track + 1} to ${kind === "synth" ? "a synth" : "drums"}? This clears all events and locks on that track, including hidden steps.`,
      )
    )
      return;
    void props.session.run((s) => {
      const slot = s.track(track + 1);
      if (slot.instrument().kind === previous) slot.instrument(kind);
    });
  }

  function editSynth(action: (live: LiveSynth) => void) {
    const track = props.track;
    const engine = synth()?.engineName;
    void props.session.run((s) => {
      const live = s.track(track + 1).instrument();
      if (live.kind === "synth" && live.engineName === engine) action(live);
    });
  }

  return (
    <>
      <div class={styles.fields}>
        <label>
          Instrument
          <select
            value={instrument().kind}
            onChange={(e) => {
              const next = e.currentTarget.value;
              // Keep the current assignment visible on cancel or failure.
              e.currentTarget.value = instrument().kind;
              if (next === "synth" || next === "drums") assign(next);
            }}
          >
            <option value="synth">Synth</option>
            <option value="drums">Drum kit</option>
          </select>
        </label>
        <Show
          when={synth()}
          fallback={
            <label>
              Drum kit
              <select
                value={kit()}
                onChange={(e) => {
                  const track = props.track;
                  const name = e.currentTarget.value;
                  void props.session.run((s) => {
                    const live = s.track(track + 1).instrument();
                    if (live.kind === "drums") live.kit(name);
                  });
                }}
              >
                {kits.map((name) => (
                  <option value={name}>{name}</option>
                ))}
              </select>
            </label>
          }
        >
          <label>
            Engine
            <select
              value={synth()?.engineName}
              onChange={(e) => {
                const name = e.currentTarget.value;
                editSynth((live) => live.engine(name));
              }}
            >
              {engines.map(({ name }) => (
                <option value={name}>{name}</option>
              ))}
            </select>
          </label>
          <label>
            Factory preset
            <select
              value={synth()?.presetName}
              onChange={(e) => {
                const name = e.currentTarget.value;
                editSynth((live) => live.preset(name));
              }}
            >
              <For each={presets()}>
                {(name) => (
                  <option value={name} selected={synth()?.presetName === name}>
                    {name}
                  </option>
                )}
              </For>
            </select>
          </label>
          <button
            onClick={() => editSynth((live) => live.preset(live.presetName))}
          >
            Reset sound
          </button>
        </Show>
      </div>
      <Show when={synth()}>
        <VoiceEditor voice={() => synth()?.voice} edit={editSynth} />
        <div class={styles.parameters}>
          <For each={synth()?.parameters}>
            {(control) => {
              const value = () => {
                const current = synth();
                return current?.parameters.includes(control)
                  ? current.get(control.key)
                  : undefined;
              };
              const numeric = () => {
                const assigned = value();
                return typeof assigned === "number" ? assigned : undefined;
              };
              const motion = () => {
                const assigned = value();
                return typeof assigned === "object" ? assigned : undefined;
              };
              function set(value: number) {
                editSynth((live) => {
                  if (
                    live.parameters.includes(control) &&
                    typeof live.get(control.key) === "number"
                  )
                    live.set(control.key, value);
                });
              }
              return (
                <Show
                  when={motion()}
                  fallback={
                    <Show
                      when={control.options}
                      fallback={
                        <Slider
                          name={control.label}
                          min={control.min}
                          max={control.max}
                          value={numeric() ?? control.min}
                          change={set}
                        />
                      }
                    >
                      <label>
                        {control.label}
                        <select
                          value={numeric()}
                          onChange={(e) => set(Number(e.currentTarget.value))}
                        >
                          <For each={control.options}>
                            {({ value, label }) => (
                              <option value={value}>{label}</option>
                            )}
                          </For>
                        </select>
                      </label>
                    </Show>
                  }
                >
                  {(signal) => (
                    <div class={styles.field}>
                      <span>
                        {control.label} ·{" "}
                        {signal().type === "lfo" ? "LFO" : "Envelope"}
                      </span>
                      <span>{signal().range.join(" → ")}</span>
                      <button
                        aria-label={`Make ${control.label} static`}
                        onClick={() =>
                          editSynth((live) => {
                            if (!live.parameters.includes(control)) return;
                            const current = live.get(control.key);
                            if (typeof current !== "number")
                              live.set(control.key, current.range[0]);
                          })
                        }
                      >
                        Make static
                      </button>
                    </div>
                  )}
                </Show>
              );
            }}
          </For>
        </div>
      </Show>
    </>
  );
}
