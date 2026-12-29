import { writeFileSync } from "node:fs";
import { offline } from "./offline.mjs";
import { sounds } from "../src/catalog.ts";
import {
  target,
  activeLevel,
  chooseTrim,
  kWeightedWindows,
} from "./calibration-metrics.mjs";

const trims = {},
  results = [];
for (const sound of sounds) {
  const { source, id, key } = sound;
  const windows = [];
  let peak = 0;
  // Independent notes spanning register and dynamics, plus a simultaneous chord.
  for (const [notes, velocity] of [
    [[36], 100],
    [[48], 80],
    [[60], 100],
    [[72], 120],
    [[60, 64, 67], 100],
  ]) {
    const node = offline(source, id);
    const play = (v) => {
      for (const pitch of notes)
        node.port.onmessage({ data: { type: "note", pitch, velocity: v } });
    };
    const blocks = 862,
      gate = 690;
    const left = new Float32Array(blocks * 128),
      right = new Float32Array(blocks * 128);
    play(velocity);
    for (let b = 0; b < blocks; b++) {
      if (b === gate) play(0);
      if (
        !node.process(
          [],
          [
            [
              left.subarray(b * 128, (b + 1) * 128),
              right.subarray(b * 128, (b + 1) * 128),
            ],
          ],
        )
      )
        throw new Error(`Render failed: ${key}`);
    }
    const measured = kWeightedWindows(left, right);
    windows.push(...measured.windows);
    peak = Math.max(peak, measured.peak);
  }
  const level = activeLevel(windows);
  const trim = chooseTrim(level, peak);
  trims[key] = trim;
  results.push({ key, name: sound.name, level, peak, trim });
}
writeFileSync(
  new URL("../assets/trims.json", import.meta.url),
  `${JSON.stringify(trims, null, 2)}\n`,
);
const levels = results.filter((x) => x.level !== null);
const within = (delta) =>
  levels.filter((x) => Math.abs(x.level + x.trim - target) <= delta).length;
console.log(
  "Within 0.01 / 1 / 3 dB of target:",
  within(0.01),
  within(1),
  within(3),
);
console.log(
  "Quietest after trim",
  levels.toSorted((a, b) => a.level + a.trim - (b.level + b.trim)).slice(0, 4),
);
const range = (values) =>
  [Math.min(...values), Math.max(...values)].map((x) => x.toFixed(2));
console.log(
  "count",
  results.length,
  "silent",
  results.filter((x) => x.level === null).map((x) => x.key),
);
console.log(
  "level range",
  range(levels.map((x) => x.level)),
  "after",
  range(levels.map((x) => x.level + x.trim)),
  "trim range",
  range(levels.map((x) => x.trim)),
);
console.log(
  "Reese and LOOM peers",
  results.filter(
    (x) =>
      /reese/i.test(x.name) ||
      ["loom:10", "loom:23", "loom:74", "loom:43"].includes(x.key),
  ),
);
