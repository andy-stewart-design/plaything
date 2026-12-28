import type { LiveSynth } from "@plaything/sloop/sloop3";
import { control } from "./control";

type Voice = LiveSynth["voice"];

export function voiceEditor(
  current: () => Voice | undefined,
  report: (action: string) => void,
) {
  const section = document.querySelector<HTMLDetailsElement>("#voice")!;
  const summary = document.querySelector("#voice-summary")!;
  const controls = document.querySelector("#voice-parameters")!;
  const reset = document.querySelector<HTMLButtonElement>("#reset-voice")!;
  let fields: ((voice: Voice) => void)[] | undefined;

  function makeField(parameter: Voice["parameters"][number]) {
    if ("options" in parameter) {
      const { key } = parameter;
      const label = document.createElement("label");
      const select = document.createElement("select");
      for (const { label, value } of parameter.options) {
        select.add(new Option(label, value));
      }
      select.onchange = () => {
        const voice = current();
        const option = parameter.options.find(
          ({ value }) => value === select.value,
        );
        if (!voice || !option) return;
        voice.set({ [key]: option.value });
        report(`voice.set('${key}', '${option.value}')`);
      };
      label.append(parameter.label, select);
      controls.append(label);
      return (voice: Voice) => {
        select.value = voice.get(key);
      };
    }
    const { key } = parameter;
    const { display } = control(controls, parameter, (value) => {
      const voice = current();
      if (!voice) return;
      voice.set({ [key]: value });
      report(`voice.set('${key}', ${value})`);
    });
    return (voice: Voice) => display(voice.get(key));
  }

  reset.onclick = () => {
    const voice = current();
    if (!voice) return;
    voice.reset();
    report("voice.reset()");
  };

  return () => {
    const voice = current();
    section.hidden = !voice;
    if (!voice) return;
    fields ??= voice.parameters.map(makeField);
    fields.forEach((update) => update(voice));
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
    summary.textContent = `${label} · ${mode === "poly" ? "up to " : ""}${effective} ${effective === 1 ? "voice" : "voices"}${configured}`;
  };
}
