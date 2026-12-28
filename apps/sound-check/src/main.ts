import "./style.css";
import { control } from "./control";
import { drumEditor } from "./drum-editor";
import { voiceEditor } from "./voice-editor";
import {
  Plaything,
  pads,
  engines,
  type Control,
  type LiveSynth,
} from "@plaything/instrument";

const start = document.querySelector<HTMLButtonElement>("#start")!;
const status = document.querySelector("#status")!;
const call = document.querySelector("#call")!;
const panel = document.querySelector<HTMLFieldSetElement>("fieldset")!;
const track = document.querySelector<HTMLSelectElement>("#track")!;
const engine = document.querySelector<HTMLSelectElement>("#engine")!;
const preset = document.querySelector<HTMLSelectElement>("#preset")!;
const controls = document.querySelector<HTMLElement>("#parameters")!;
const reset = document.querySelector<HTMLButtonElement>("#reset")!;
const browse = document.querySelectorAll<HTMLButtonElement>("[data-step]");
const master = document.querySelector<HTMLInputElement>("#master")!;
const masterValue = document.querySelector("#master-value")!;
const left = document.querySelector<HTMLMeterElement>("#left")!;
const right = document.querySelector<HTMLMeterElement>("#right")!;
const stats = document.querySelector("#stats")!;
const drumSlot = 8;
const updateDrums = drumEditor(drumInstrument, (action) =>
  instrumentCall(drumSlot, action),
);
const updateVoice = voiceEditor(
  () => synthAt(Number(track.value))?.voice,
  (action) => instrumentCall(Number(track.value), action),
);
let thing: Plaything | undefined;
let leaving = false;

for (let slot = 1; slot < drumSlot; slot++) {
  track.add(new Option(`Track ${slot}`, String(slot)));
}
for (const { name } of engines) engine.add(new Option(name));

start.addEventListener("click", async () => {
  start.disabled = true;
  status.textContent = "Loading audio…";
  try {
    const player = await Plaything.create({ monitorCpu: true });
    if (leaving) {
      await player.dispose();
      return;
    }
    thing = player;
    player.addEventListener("error", () => {
      if (thing !== player) return;
      teardown();
      status.textContent = "Audio failed. Try starting audio again.";
    });
    // Keep the sound check's three starting sounds; the other slots use INIT.
    player.track(1).instrument("synth").engine("analog", "808 boom");
    player.track(2).instrument("synth").engine("digital", "rhodes");
    player.track(3).instrument("synth").engine("sample", "lofi flute");
    player.addEventListener("change", refreshControls);
    player.addEventListener("meters", refreshMeters);
    Object.assign(window, { thing: player });
    refreshControls();
    start.textContent = "Audio on";
    panel.disabled = false;
    status.textContent =
      "Play with A–K. Browse the selected track with ‹ and ›.";
    call.textContent = "thing ready";
  } catch (error) {
    if (leaving) return;
    teardown();
    status.textContent =
      error instanceof Error ? error.message : "Could not start audio.";
  }
});

function synthAt(slot: number) {
  const instrument = thing?.track(slot).instrument();
  if (instrument?.kind === "synth") return instrument;
}

function drumInstrument() {
  const instrument = thing?.track(drumSlot).instrument();
  if (instrument?.kind === "drums") return instrument;
}

function instrumentCall(slot: number, action: string) {
  call.textContent = `thing.track(${slot}).instrument().${action}`;
}

function selectSound(kind: "engine" | "preset", name: string) {
  const slot = Number(track.value);
  const synth = synthAt(slot);
  if (!synth) return;
  synth[kind](name);
  instrumentCall(slot, `${kind}(${JSON.stringify(name)})`);
}
engine.onchange = () => selectSound("engine", engine.value);
preset.onchange = () => selectSound("preset", preset.value);
reset.onclick = () => selectSound("preset", preset.value);
for (const button of browse) {
  button.onclick = () => {
    const index =
      (preset.selectedIndex + Number(button.dataset.step) + preset.length) %
      preset.length;
    selectSound("preset", preset.options[index].value);
  };
}

function makeControl(parameter: Control) {
  const { key, label: name } = parameter;
  const { field, display } = control(controls, parameter, (raw) => {
    const slot = Number(track.value);
    synthAt(slot)?.set(key, raw);
    instrumentCall(slot, `set('${key}', ${raw})`);
  });
  return (synth: LiveSynth) => {
    const raw = synth.get(key);
    if (typeof raw === "number") {
      display(raw);
      field.title = "";
      field.setAttribute("aria-label", name);
    } else {
      // This is the assigned range, not a measurement of the running signal.
      const type = raw.type === "lfo" ? "LFO" : "ENV";
      display(raw.range[0], type);
      field.title = `${type} ${raw.range.join(" → ")}. Moving this slider replaces modulation.`;
      field.setAttribute("aria-label", `${name} (${field.title})`);
    }
  };
}

let listedEngine: string | undefined;
let layout = "";
let fields: ReturnType<typeof makeControl>[] = [];
function refreshControls() {
  if (!thing) return;
  const synth = synthAt(Number(track.value));
  for (const field of [engine, preset, reset, ...browse])
    field.disabled = !synth;
  const engineName = synth?.engineName ?? "";
  engine.value = engineName;
  if (listedEngine !== engineName) {
    listedEngine = engineName;
    const names =
      engines.find(({ name }) => name === engineName)?.presets ?? [];
    preset.replaceChildren(...names.map((name) => new Option(name)));
  }
  preset.value = synth?.presetName ?? "";
  // SAMPLE's percussion set maps specific GM notes, not a melodic scale.
  const percussion = synth?.engineName === "SAMPLE" && synth.get("set") === 7;
  for (const key of keys) key.update(percussion, !!synth);

  // Don't replace controls mid-drag when only their values change.
  const parameters = synth?.parameters ?? [];
  const signature = JSON.stringify(parameters);
  if (signature !== layout) {
    layout = signature;
    controls.replaceChildren();
    fields = parameters.map(makeControl);
  }
  if (synth) fields.forEach((update) => update(synth));
  updateVoice();
  updateDrums();
  const gain = thing.get("master");
  master.value = String(gain);
  masterValue.textContent = `${gain.toFixed(2)}×`;
}
track.onchange = refreshControls;

const shortcuts = "asdfghjk";
const notes = [60, 62, 63, 65, 67, 68, 70, 72];
const names = ["C4", "D", "E♭", "F", "G", "A♭", "B♭", "C5"];
const keys = notes.map((pitch, i) => {
  const key = document.createElement("button");
  key.innerHTML = `${names[i]}<small>${shortcuts[i].toUpperCase()}</small>`;
  let note = pitch;
  let held:
    | { slot: number; note: number; synth: LiveSynth; source: string }
    | undefined;
  function update(percussion: boolean, enabled: boolean) {
    const [drumNote, name] = pads[i];
    note = percussion ? drumNote : pitch;
    key.firstChild!.textContent = percussion ? name : names[i];
    key.title = `MIDI ${note}`;
    key.disabled = !enabled;
  }
  document.querySelector("#keys")!.append(key);
  function press(source: string) {
    if (held) return;
    const slot = Number(track.value);
    const synth = synthAt(slot);
    if (!synth) return;
    synth.noteOn(note);
    held = { slot, note, synth, source };
    key.classList.add("active");
    instrumentCall(slot, `noteOn(${note})`);
  }
  function release(source?: string) {
    if (!held || (source !== undefined && held.source !== source)) return;
    const { slot, note, synth } = held;
    held = undefined;
    key.classList.remove("active");
    // Reassignment already cut these voices and invalidated the old handle.
    if (synthAt(slot) !== synth) return;
    synth.noteOff(note);
    instrumentCall(slot, `noteOff(${note})`);
  }
  key.onpointerdown = (e) => {
    if (e.button !== 0) return;
    key.setPointerCapture(e.pointerId);
    press(`pointer:${e.pointerId}`);
  };
  key.onlostpointercapture = (e) => release(`pointer:${e.pointerId}`);
  key.onkeydown = (e) => {
    if (e.key !== " " && e.key !== "Enter") return;
    e.preventDefault();
    if (!e.repeat) press("button");
  };
  key.onkeyup = (e) => {
    if (e.key !== " " && e.key !== "Enter") return;
    e.preventDefault();
    release("button");
  };
  key.onblur = () => release("button");
  return { press, release, update };
});

window.addEventListener("keydown", (e) => {
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  const key = keys[shortcuts.indexOf(e.key.toLowerCase())];
  if (key) {
    e.preventDefault();
    key.press(`shortcut:${e.code}`);
  }
});
window.addEventListener("keyup", (e) => {
  for (const key of keys) key.release(`shortcut:${e.code}`);
});

function refreshMeters() {
  const meters = thing?.meters;
  left.value = Math.max(left.min, meters?.left.peak ?? left.min);
  right.value = Math.max(right.min, meters?.right.peak ?? right.min);
  const cpu = thing?.cpu;
  const loudness =
    meters && Number.isFinite(meters.integrated)
      ? meters.integrated.toFixed(1)
      : "—";
  stats.textContent = meters
    ? `${meters.voices}/32 voices · ${loudness} LUFS${cpu ? ` · ${cpu.coarse ? "~" : ""}${cpu.average.toFixed(1)}% render` : ""}`
    : "—";
}
master.oninput = () => thing?.set("master", master.valueAsNumber);
document.querySelector("#reset-loudness")!.addEventListener("click", () => {
  thing?.resetLoudness();
  call.textContent = "thing.resetLoudness()";
});

function panic() {
  if (!thing) return;
  for (const key of keys) key.release();
  thing.panic();
  call.textContent = "thing.panic()";
}

function teardown() {
  const player = thing;
  thing = undefined;
  for (const key of keys) key.release();
  if (player) {
    player.removeEventListener("change", refreshControls);
    player.removeEventListener("meters", refreshMeters);
    Object.assign(window, { thing: undefined });
    void player.dispose().catch(console.error);
  }
  panel.disabled = true;
  start.disabled = false;
  start.textContent = "Start audio";
  call.textContent = "await Plaything.create({ monitorCpu: true })";
  updateVoice();
  refreshMeters();
}

document.querySelector("#panic")!.addEventListener("click", panic);
window.addEventListener("blur", panic);
window.addEventListener("pagehide", (e) => {
  if (e.persisted) panic();
  else {
    leaving = true;
    teardown();
  }
});
