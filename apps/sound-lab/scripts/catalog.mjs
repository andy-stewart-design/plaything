// Regenerate with LOOM_PROBE and PEAK_PROBE pointing to the native research
// loaders. Their output is metadata only; normal builds need neither loader.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const app = new URL("../", import.meta.url);
const factory = JSON.parse(
  readFileSync(new URL("../../packages/instrument/assets/factory.json", app)),
);
const probe = (variable) => {
  if (!process.env[variable])
    throw new Error(`Set ${variable} to the native probe executable`);
  return execFileSync(process.env[variable], {
    encoding: "utf8",
    maxBuffer: 4 * 1024 * 1024,
  })
    .trimEnd()
    .split("\n")
    .map((line) => line.split("\t"));
};

// SLOOP has no category field. Curated by individual patch ID, not engine:
// these are browsing roles, not claims of equivalence between patches.
const groups = {
  Bass: "0 1 2 3 4 5 6 7 8 18 20 34 40 44 53 55 61 70 74 78 110 128",
  Lead: "9 12 17 19 49 51 52 58 84 85 89",
  Pluck: "10 39 42 47 115 118 123 124 125 126 127 129 130 132",
  Brass: "11 48 111",
  Pad: "13 15 21 33 50 77 83 91 100 101 103 104 106 107 112",
  Strings: "14 46 87 119 131",
  Wind: "16 65 75 102",
  Keys: "22 23 24 25 26 27 37 43 45 60 68 69 108 120",
  Bell: "28 29 30 31 32 35 36 38 41 62 109 113 116 117 133 134 135 136 137",
  Arp: "54",
  Chord: "56 82 88",
  Effect:
    "57 59 66 76 105 142 143 144 145 146 147 148 149 151 152 190 191 192 193",
  Percussion: "67 121 122 138 139 140 141 150",
  Voice: "71 72 73",
  Stab: "63 64 79 80 81 90",
  Organ: "86 92 93 94 95 96 97 98 99 114",
  Synth: "194",
};
const sloopRoles = new Map(
  Object.entries(groups).flatMap(([role, ids]) =>
    ids.split(" ").map((id) => [Number(id), role]),
  ),
);
const sound = (source, id, name, engine, role) => ({
  key: `${source}:${id}`,
  source,
  id,
  name,
  engine,
  role,
});
// Audition Jacquard only in its original LOOM host, not the SLOOP port.
const sloop = factory.engines
  .filter((engine) => engine.name !== "JACQUARD")
  .flatMap((engine) =>
    engine.presets.map((p) => {
      const role = sloopRoles.get(p.id);
      if (!role) throw new Error(`Missing SLOOP role for ${p.id} ${p.name}`);
      return sound("sloop", p.id, p.name, engine.name.toLowerCase(), role);
    }),
  );
// Use loader categories for references, collapsing synonyms and plurals.
const categories = {
  bass: "Bass",
  keys: "Keys",
  pad: "Pad",
  lead: "Lead",
  drum: "Percussion",
  perc: "Percussion",
  bell: "Bell",
  pluck: "Pluck",
  brass: "Brass",
  strings: "Strings",
  string: "Strings",
  stab: "Stab",
  chord: "Chord",
  chords: "Chord",
  voice: "Voice",
  fx: "Effect",
  arp: "Arp",
  drone: "Drone",
  synth: "Synth",
  poly: "Synth",
  motion: "Effect",
  texture: "Effect",
  ambient: "Pad",
  "amb tech": "Effect",
  detroit: "Synth",
  techno: "Synth",
};
const category = (value) => {
  const role = categories[value.toLowerCase()];
  if (!role) throw new Error(`Unknown loader category ${value}`);
  return role;
};
const loom = probe("LOOM_PROBE")
  .filter((row) => row[4] === "1")
  .map(([id, engine, name, role]) =>
    sound("loom", Number(id), name, engine, category(role)),
  );
const peakRows = probe("PEAK_PROBE");
if (peakRows.shift().slice(0, 3).join("\t") !== "id\tname\tcategory")
  throw new Error("Unexpected PEAK probe header");
const peak = peakRows.map(([id, name, role]) =>
  sound("peak", Number(id), name, "hybrid", category(role)),
);
for (const [bank, count] of [
  [sloop, 158],
  [loom, 138],
  [peak, 255],
]) {
  if (bank.length !== count || new Set(bank.map((s) => s.key)).size !== count)
    throw new Error("Unexpected bank size or duplicate ID");
}
writeFileSync(
  new URL("assets/catalog.json", app),
  JSON.stringify([...sloop, ...loom, ...peak]) + "\n",
);
