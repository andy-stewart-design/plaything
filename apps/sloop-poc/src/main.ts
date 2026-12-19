import "./style.css";
import { Sloop, kits, pads, engines, type Control } from "@plaything/sloop";

const start = document.querySelector<HTMLButtonElement>("#start")!;
const status = document.querySelector("#status")!;
const call = document.querySelector("#call")!;
const track = document.querySelector<HTMLSelectElement>("#track")!;
const kit = document.querySelector<HTMLSelectElement>("#kit")!;
const velocity = document.querySelector<HTMLInputElement>("#velocity")!;
let sloop: Sloop;

start.addEventListener("click", async () => {
  start.disabled = true;
  status.textContent = "Loading SLOOP…";
  try {
    sloop = await Sloop.create();
    // Expose the same instance for quick experiments in the browser console.
    Object.assign(window, { sloop });
    sloop.addEventListener("change", refreshControls);
    refreshControls();
    start.textContent = "Audio on";
    document.querySelector("fieldset")!.disabled = false;
    status.textContent =
      "Play with A–K. Choose a track, then browse its sounds with ‹ and ›.";
    call.textContent = "sloop ready";
  } catch (error) {
    start.disabled = false;
    status.textContent =
      error instanceof Error ? error.message : "Could not start audio.";
  }
});

const engine = document.querySelector<HTMLSelectElement>("#engine")!;
const preset = document.querySelector<HTMLSelectElement>("#preset")!;
const controls = document.querySelector<HTMLElement>("#parameters")!;
for (const { name } of engines) engine.add(new Option(name));
function listPresets() {
  const names = engines[engine.selectedIndex].presets;
  preset.replaceChildren(...names.map((name) => new Option(name)));
}
listPresets();

function selected() {
  return sloop.track(Number(track.value));
}

function selectSound(kind: "engine" | "preset", name: string) {
  selected()[kind](name);
  call.textContent = `sloop.track(${track.value}).${kind}('${name}')`;
}
engine.onchange = () => {
  listPresets();
  selectSound("engine", engine.value);
};
preset.onchange = () => selectSound("preset", preset.value);
document
  .querySelector("#reset")!
  .addEventListener("click", () => selectSound("preset", preset.value));
for (const button of document.querySelectorAll<HTMLButtonElement>(
  "[data-step]",
)) {
  button.onclick = () => {
    const index =
      (preset.selectedIndex + Number(button.dataset.step) + preset.length) %
      preset.length;
    selectSound("preset", preset.options[index].value);
  };
}

function makeControl({ name, min, max, options }: Control) {
  const label = document.createElement("label");
  const value = document.createElement("span");
  label.append(name, value);
  const field = options
    ? document.createElement("select")
    : document.createElement("input");
  field.setAttribute("aria-label", name);
  if (options && field instanceof HTMLSelectElement) {
    // Some named controls (e.g. PHYS chords) divide a raw range into buckets.
    options.forEach((option, i) => {
      const raw = min + Math.ceil((i * (max - min + 1)) / options.length);
      field.add(new Option(option, String(raw)));
    });
  } else if (field instanceof HTMLInputElement) {
    field.type = "range";
    field.min = String(min);
    field.max = String(max);
  }
  field.oninput = () => {
    const raw = Number(field.value);
    selected().set(name, raw);
    call.textContent = `sloop.track(${track.value}).set('${name}', ${raw})`;
  };
  label.append(field);
  controls.append(label);
  return (synth: ReturnType<typeof selected>) => {
    const raw = synth.get(name);
    if (field instanceof HTMLSelectElement) {
      field.selectedIndex = Math.floor(
        ((raw - min) * field.length) / (max - min + 1),
      );
    } else {
      field.value = value.textContent = String(raw);
    }
  };
}

let layout = "";
let fields: ReturnType<typeof makeControl>[] = [];
function refreshControls() {
  const synth = selected();
  if (engine.value !== synth.engineName) {
    engine.value = synth.engineName;
    listPresets();
  }
  preset.value = synth.presetName;
  // The sampled percussion set maps specific MIDI notes, not a melodic scale.
  const kit = synth.engineName === "SAMPLE" && synth.get("set") === 7;
  keys.forEach((key) => key.useDrums(kit));

  // Preserve pointer capture during slider drags. Some modes change labels/options.
  const parameters = synth.parameters;
  const signature = JSON.stringify(parameters);
  if (signature !== layout) {
    layout = signature;
    controls.replaceChildren();
    fields = parameters.map(makeControl);
  }
  fields.forEach((update) => update(synth));
}
track.addEventListener("change", refreshControls);

const shortcuts = "asdfghjk";
const notes = [60, 62, 63, 65, 67, 68, 70, 72];
const names = ["C4", "D", "E♭", "F", "G", "A♭", "B♭", "C5"];
const keys = notes.map((pitch, i) => {
  const key = document.createElement("button");
  key.innerHTML = `${names[i]}<small>${shortcuts[i].toUpperCase()}</small>`;
  let note = pitch;
  let held: { number: number; note: number } | undefined;
  function useDrums(on: boolean) {
    const [drumNote, name] = pads[i];
    note = on ? drumNote : pitch;
    key.firstChild!.textContent = on ? name : names[i];
    key.title = `MIDI ${note}`;
  }
  document.querySelector("#keys")!.append(key);
  function press() {
    if (!sloop || held) return;
    const number = Number(track.value);
    held = { number, note };
    key.classList.add("active");
    sloop.track(number).noteOn(note);
    call.textContent = `sloop.track(${number}).noteOn(${note})`;
  }
  function release() {
    if (!held) return;
    const { number, note } = held;
    held = undefined;
    key.classList.remove("active");
    sloop.track(number).noteOff(note);
    call.textContent = `sloop.track(${number}).noteOff(${note})`;
  }
  key.onpointerdown = (e) => {
    if (e.button !== 0) return;
    key.setPointerCapture(e.pointerId);
    press();
  };
  key.onlostpointercapture = release;
  key.onkeydown = (e) => {
    if (e.key === " " || e.key === "Enter") press();
  };
  key.onkeyup = (e) => {
    if (e.key === " " || e.key === "Enter") release();
  };
  return { press, release, useDrums };
});

window.addEventListener("keydown", (e) => {
  if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
  const key = keys[shortcuts.indexOf(e.key.toLowerCase())];
  if (key) {
    e.preventDefault();
    key.press();
  }
});
window.addEventListener("keyup", (e) =>
  keys[shortcuts.indexOf(e.key.toLowerCase())]?.release(),
);

kits.forEach((name) => kit.add(new Option(name)));
for (const [note, name] of pads) {
  const pad = document.createElement("button");
  pad.innerHTML = `${name}<small>${note}</small>`;
  function hit() {
    const selected = kits[kit.selectedIndex];
    sloop.drums.hit(note, velocity.valueAsNumber, selected);
    call.textContent = `sloop.drums.hit(${note}, ${velocity.value}, '${selected}')`;
  }
  pad.onpointerdown = (event) => {
    if (event.button === 0 && sloop) hit();
  };
  pad.onclick = (event) => {
    if (event.detail === 0) hit(); // keyboard and assistive activation
  };
  document.querySelector("#pads")!.append(pad);
}

function panic() {
  if (!sloop) return;
  for (const key of keys) key.release();
  sloop.panic();
  call.textContent = "sloop.panic()";
}
document.querySelector("#panic")!.addEventListener("click", panic);
window.addEventListener("blur", panic);
window.addEventListener("pagehide", (e) => {
  if (!e.persisted) void sloop?.dispose();
});
