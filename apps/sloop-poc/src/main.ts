import "./style.css";
import { Sloop, kits, pads, parameters } from "@plaything/sloop";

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
      "Hold A–K and move the sliders. Each track keeps its own settings.";
    call.textContent = "sloop ready";
  } catch (error) {
    start.disabled = false;
    status.textContent =
      error instanceof Error ? error.message : "Could not start audio.";
  }
});

const controls = parameters.map(({ name, initial }) => {
  const label = document.createElement("label");
  const input = document.createElement("input");
  const value = document.createElement("span");
  input.type = "range";
  input.min = "0";
  input.max = "127";
  input.value = value.textContent = String(initial);
  input.setAttribute("aria-label", name);
  input.oninput = () => {
    sloop.track(Number(track.value)).set(name, input.valueAsNumber);
    call.textContent = `sloop.track(${track.value}).set('${name}', ${input.value})`;
  };
  label.append(name, value, input);
  document.querySelector("#parameters")!.append(label);
  return { name, value, input };
});

function refreshControls() {
  const synth = sloop.track(Number(track.value));
  for (const { name, input, value } of controls) {
    input.value = value.textContent = String(synth.get(name));
  }
}
track.addEventListener("change", refreshControls);

const shortcuts = "asdfghjk";
const notes = [60, 62, 63, 65, 67, 68, 70, 72];
const names = ["C4", "D", "E♭", "F", "G", "A♭", "B♭", "C5"];
const held = new Map<HTMLButtonElement, number>();
const keys = notes.map((note, i) => {
  const key = document.createElement("button");
  key.innerHTML = `${names[i]}<small>${shortcuts[i].toUpperCase()}</small>`;
  document.querySelector("#keys")!.append(key);
  function press() {
    if (!sloop || held.has(key)) return;
    const number = Number(track.value);
    held.set(key, number);
    key.classList.add("active");
    sloop.track(number).noteOn(note);
    call.textContent = `sloop.track(${number}).noteOn(${note})`;
  }
  function release() {
    // A track change while held must not send note-off to another part.
    const number = held.get(key);
    if (!number) return;
    held.delete(key);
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
  return { press, release };
});

window.addEventListener("keydown", (e) => {
  if (
    e.repeat ||
    e.metaKey ||
    e.ctrlKey ||
    e.altKey ||
    e.target instanceof HTMLSelectElement
  )
    return;
  keys[shortcuts.indexOf(e.key.toLowerCase())]?.press();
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
