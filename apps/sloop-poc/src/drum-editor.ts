import {
  kits,
  pads,
  type DrumKitValues,
  type DrumPadValues,
  type LiveDrums,
} from "@plaything/sloop/sloop3";
import { control } from "./control";

type PadKey = keyof DrumPadValues;
const groups = {
  tone: [
    "wave",
    "pitch",
    "fine",
    "bend",
    "bendTime",
    "hold",
    "decay",
    "toneLevel",
    "secondRatio",
    "secondLevel",
    "click",
  ],
  noise: [
    "noise",
    "clap",
    "noiseLevel",
    "noiseHold",
    "noiseDecay",
    "highPass",
    "chipPitch",
  ],
  filter: ["filter", "filterTarget", "cutoff", "resonance", "filterEnvelope"],
  output: ["drive", "level"],
} satisfies Record<string, PadKey[]>;

const notes = ["C", "C♯", "D", "D♯", "E", "F", "F♯", "G", "G♯", "A", "A♯", "B"];
function note(midi: number) {
  return `${notes[midi % 12]}${Math.floor(midi / 12) - 1}`;
}

// Nominal values from the drum engine, before velocity and envelope modulation.
function formatted(key: PadKey, values: DrumPadValues) {
  const v = values[key];
  switch (key) {
    case "pitch": {
      const hz = 440 * 2 ** ((v + values.fine / 16 - 69) / 12);
      return `${note(v)} · ${Math.round(hz)} Hz`;
    }
    case "fine":
      return `+${v}/16`;
    case "bend":
      return `${v} st`;
    case "bendTime":
    case "decay":
    case "noiseDecay":
      return `${Math.round(5 * 800 ** (v / 127))} ms`;
    case "hold":
    case "noiseHold":
      return `${v * 2} ms`;
    case "secondRatio":
      return v ? `${Number((v / 32).toFixed(3))}×` : "Off";
    case "chipPitch":
      return v ? note(v) : "Off";
    case "highPass":
    case "cutoff":
      if (key === "highPass" && !v) return "Off";
      return `${Math.round(30 * (16000 / 30) ** (v / 127))} Hz`;
    case "resonance":
      return `${Math.round((v * 100) / 31)}%`;
    case "filterEnvelope":
      return `${((v * Math.log2(16000 / 30)) / 127).toFixed(2)} oct`;
    case "level":
      return `${v > 0 ? "+" : ""}${v / 4} dB`;
    default:
      return String(v);
  }
}

export function drumEditor(
  instrument: () => LiveDrums | undefined,
  report: (action: string) => void,
) {
  const kit = document.querySelector<HTMLSelectElement>("#kit")!;
  const velocity = document.querySelector<HTMLInputElement>("#velocity")!;
  const auto = document.querySelector<HTMLInputElement>("#auto-play")!;
  const play = document.querySelector<HTMLButtonElement>("#play-pad")!;
  const reset = document.querySelector<HTMLButtonElement>("#reset-pad")!;
  const resetKit = document.querySelector<HTMLButtonElement>("#reset-kit")!;
  const editor = document.querySelector<HTMLElement>("#drum-editor")!;
  const sampled = document.querySelector<HTMLElement>("#sample-kit")!;
  let selected = 0;
  const midi = () => pads[selected][0];

  function loadKit() {
    instrument()?.kit(kit.value);
    report(`kit(${JSON.stringify(kit.value)})`);
  }
  for (const name of kits) kit.add(new Option(name));
  kit.onchange = resetKit.onclick = loadKit;

  function audition() {
    const amount = velocity.valueAsNumber;
    instrument()?.hit(midi(), amount);
    report(`hit(${midi()}, ${amount})`);
  }
  play.onclick = audition;
  const buttons = pads.map(([number, name], index) => {
    const pad = document.createElement("button");
    pad.innerHTML = `${name}<small>${number}</small>`;
    function hit() {
      selected = index;
      refresh();
      audition();
    }
    pad.onpointerdown = (event) => {
      if (event.button === 0) hit();
    };
    pad.onclick = (event) => {
      if (event.detail === 0) hit(); // Keyboard and assistive activation.
    };
    document.querySelector("#pads")!.append(pad);
    return pad;
  });

  // Apply edits during a drag, but audition only once, on release.
  function preview() {
    if (auto.checked) instrument()?.hit(midi(), velocity.valueAsNumber);
  }
  editor.onchange = preview;
  reset.onclick = () => {
    instrument()?.pad(midi()).reset();
    report(`pad(${midi()}).reset()`);
    preview();
  };
  // All synthesized kits share a layout. Build it on first use, not mid-drag.
  let controls: ReturnType<typeof buildControls> | undefined;
  function buildControls(drums: LiveDrums) {
    const parameters = drums.pad(midi()).parameters;
    const fields = Object.entries(groups).flatMap(([group, keys]) => {
      const container = editor.querySelector(`#${group}`)!;
      return keys.map((key) => {
        const parameter = parameters.find((p) => p.key === key)!;
        const { display } = control(container, parameter, (value) => {
          instrument()?.pad(midi()).set(key, value);
          report(`pad(${midi()}).set('${key}', ${value})`);
        });
        return (values: DrumPadValues) =>
          display(values[key], formatted(key, values));
      });
    });
    const kitControls = editor.querySelector("#kit-controls")!;
    const shared = drums.parameters.map((parameter) => {
      const { key } = parameter;
      const { display } = control(kitControls, parameter, (value) => {
        instrument()?.set(key, value);
        report(`set('${key}', ${value})`);
      });
      return ({ crush, sampleHold }: DrumKitValues) => {
        if (key === "crush") {
          // Sample Hold uses the quantizer even when no bits are dropped.
          display(crush, crush || sampleHold ? `${16 - crush} bit` : "Off");
        } else {
          display(sampleHold, sampleHold ? `${sampleHold + 1} samples` : "Off");
        }
      };
    });

    return { fields, shared };
  }

  function refresh() {
    const drums = instrument();
    kit.disabled = velocity.disabled = play.disabled = !drums;
    kit.value = drums?.kitName ?? "";
    play.textContent = `Play ${pads[selected][1]}`;
    buttons.forEach((button, i) => {
      button.disabled = !drums;
      button.setAttribute("aria-pressed", String(i === selected));
    });
    sampled.hidden = !drums || drums.editable;
    editor.hidden =
      reset.disabled =
      auto.disabled =
      resetKit.disabled =
        !drums?.editable;
    if (!drums?.editable) return;
    const { fields, shared } = (controls ??= buildControls(drums));
    const values = drums.pad(midi()).get();
    for (const update of fields) update(values);
    const kitValues = drums.get();
    for (const update of shared) update(kitValues);
  }
  return refresh;
}
