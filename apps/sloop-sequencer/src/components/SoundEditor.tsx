import { createMemo, For, Show } from "solid-js";
import { engines, kits } from "@plaything/sloop";
import { drumIndex, kit } from "../demo";
import { title } from "../notes";
import type { Session } from "../session";
import { Slider } from "./Controls";
import styles from "./Editor.module.css";

export function SoundEditor(props: { session: Session; track: number }) {
  const session = props.session;
  const synth = () =>
    props.track === drumIndex
      ? undefined
      : session.current()?.track(props.track + 1);
  const presets = () =>
    engines.find((engine) => engine.name === synth()?.engineName)?.presets ??
    [];
  const controls = createMemo(() => synth()?.parameters ?? []);
  return (
    <Show
      when={props.track !== drumIndex}
      fallback={
        <div class={styles.fields}>
          <div class={styles.field}>
            Drum kit
            <div class={styles.group}>
              {kits.map((name) => (
                <button
                  aria-pressed={
                    (session.current()?.drums.kit() ?? kit) === name
                      ? "true"
                      : "false"
                  }
                  onClick={() => session.run((s) => s.drums.kit(name))}
                >
                  {name}
                </button>
              ))}
            </div>
          </div>
        </div>
      }
    >
      <div class={styles.fields}>
        <label>
          Engine
          <select
            value={synth()?.engineName}
            onChange={(e) => synth()?.engine(e.currentTarget.value)}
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
            onChange={(e) => synth()?.preset(e.currentTarget.value)}
          >
            <For each={presets()}>
              {(name) => <option value={name}>{name}</option>}
            </For>
          </select>
        </label>
        <button
          onClick={() => {
            const track = synth();
            if (track) track.preset(track.presetName);
          }}
        >
          Reset sound
        </button>
      </div>
      <div class={styles.parameters}>
        <For each={controls().map((c) => c.name)}>
          {(name) => {
            const control = () => controls().find((c) => c.name === name)!;
            const value = () => synth()?.get(name) ?? 0;
            const set = (v: number) => synth()?.set(name, v);
            const bucket = () => {
              const { min, max, options } = control();
              return Math.floor(
                ((value() - min) * (options?.length ?? 0)) / (max - min + 1),
              );
            };
            return (
              <Show
                when={control().options}
                fallback={
                  <Slider
                    name={title(name)}
                    value={value()}
                    min={control().min}
                    max={control().max}
                    change={set}
                  />
                }
              >
                <label>
                  {title(name)}
                  <select
                    value={bucket()}
                    onChange={(e) => {
                      const { min, max, options } = control();
                      if (options)
                        set(
                          min +
                            Math.ceil(
                              (Number(e.currentTarget.value) *
                                (max - min + 1)) /
                                options.length,
                            ),
                        );
                    }}
                  >
                    {control().options?.map((option, i) => (
                      <option value={i}>{option}</option>
                    ))}
                  </select>
                </label>
              </Show>
            );
          }}
        </For>
      </div>
    </Show>
  );
}
