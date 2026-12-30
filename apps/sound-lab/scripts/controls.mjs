// Read initialized factory patches through the same hosts as the audio thread.
// Share repeated layouts and descriptors, rather than shipping all the labels
// and choices again for every patch.
import { writeFileSync } from "node:fs";
import { sounds } from "../src/catalog.ts";
import { offline } from "./offline.mjs";
import { controls as loom } from "./loom-controls.mjs";
import { controls as peak } from "./peak-controls.mjs";
import { controls as sloop } from "./sloop-controls.mjs";

function table() {
  const entries = [];
  const ids = new Map();
  function index(entry) {
    const key = JSON.stringify(entry);
    if (!ids.has(key)) ids.set(key, entries.push(entry) - 1);
    return ids.get(key);
  }
  return { entries, index };
}

const descriptors = table(),
  layouts = table();
const patches = {};
for (const sound of sounds) {
  const { dsp } = offline(sound.source, sound.id);
  const controls = { loom, peak, sloop }[sound.source](dsp, sound, true);
  const values = [];
  const layout = controls.map(({ value, ...descriptor }) => {
    values.push(value);
    return descriptors.index(descriptor);
  });
  patches[sound.key] = [layouts.index(layout), ...values];
}
writeFileSync(
  new URL("../assets/controls.json", import.meta.url),
  JSON.stringify({
    descriptors: descriptors.entries,
    layouts: layouts.entries,
    patches,
  }),
);
