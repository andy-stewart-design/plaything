// Beats are zero-based. Each line is: start, gate length, velocity, MIDI pitches.
export const phrases = [
  { name: "Held note", score: "0  4  100  60" },
  { name: "C major", score: "0  4  100  60 64 67" },
  {
    name: "Staggered chord",
    score: "0    4    100  60\n0.5  3.5  100  64\n1    3    100  67",
  },
  {
    name: "Velocity steps",
    score: "0  1  40   60\n2  1  80   60\n4  1  120  60",
  },
  {
    name: "Bass · short, held, legato",
    score: "0  0.5  100  36\n1  3.5  100  36\n4  1    100  43\n5  2    100  36",
  },
].map((p) => ({ ...p, bpm: 120, tail: 4 }));

export type Phrase = (typeof phrases)[number];
export const sampleRate = 44100;
// LOOM delivers two 128-frame browser quanta per native block. Round absolute
// boundaries, not successive durations, onto the coarsest engine's grid.
export const grid = 256;
const frames = (seconds: number) =>
  Math.round((seconds * sampleRate) / grid) * grid;

export function compilePhrase({ score, bpm, tail }: Phrase) {
  if (!Number.isInteger(bpm) || bpm < 30 || bpm > 300)
    throw new Error("Use a tempo of 30–300 BPM.");
  if (!Number.isFinite(tail) || tail < 0 || tail > 30)
    throw new Error("Allow 0–30 seconds after release.");
  if (typeof score !== "string" || !score.trim() || score.length > 4096)
    throw new Error("Enter a phrase of up to 4,096 characters.");
  const notes: {
    start: number;
    end: number;
    pitch: number;
    velocity: number;
  }[] = [];
  for (const [i, line] of score.split("\n").entries()) {
    if (!line.trim()) continue;
    const fields = line.trim().split(/\s+/);
    const [beat = 0, length = 0, velocity = 0, ...pitches] = fields.map(Number);
    if (fields.some((x) => !/^\d*\.?\d+$/.test(x)) || !pitches.length)
      throw new Error(
        `Line ${i + 1}: enter start, length, velocity and one or more MIDI pitches.`,
      );
    if (length < 1 / 16 || beat + length > 256)
      throw new Error(
        `Line ${i + 1}: gates must last at least 1/16 beat and finish by beat 256.`,
      );
    if (!Number.isInteger(velocity) || velocity < 1 || velocity > 127)
      throw new Error(`Line ${i + 1}: velocity must be 1–127.`);
    const start = frames((beat * 60) / bpm),
      end = frames(((beat + length) * 60) / bpm);
    for (const pitch of pitches) {
      if (!Number.isInteger(pitch) || pitch < 0 || pitch > 127)
        throw new Error(`Line ${i + 1}: use MIDI pitches 0–127.`);
      if (notes.length >= 128) throw new Error("Use at most 128 notes.");
      if (
        notes.some((n) => n.pitch === pitch && start < n.end && n.start < end)
      )
        throw new Error(`Line ${i + 1}: overlapping notes on MIDI ${pitch}.`);
      notes.push({ start, end, pitch, velocity });
    }
  }
  const events = notes
    .flatMap(({ start, end, pitch, velocity }) => [
      { frame: start, pitch, velocity },
      { frame: end, pitch, velocity: 0 },
    ])
    .sort(
      (a, b) =>
        a.frame - b.frame || Number(!!a.velocity) - Number(!!b.velocity),
    );
  let held = 0;
  for (const event of events) {
    held += event.velocity ? 1 : -1;
    if (held > 8) throw new Error("Use at most eight simultaneous notes.");
  }
  // Round the listening window up so even the last release gets its full tail.
  const tailFrames = Math.ceil((tail * sampleRate) / grid) * grid;
  return { notes, events, frames: events.at(-1)!.frame + tailFrames };
}
export type Plan = ReturnType<typeof compilePhrase>;

// One record per name. Don't rewrite a malformed or newer record on save.
const prefix = "sound-lab:phrase:v1:";
export function readPhrases(storage: Storage) {
  const items: Phrase[] = [];
  let skipped = 0;
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key?.startsWith(prefix)) continue;
    const raw = storage.getItem(key);
    try {
      const { score, bpm, tail } = JSON.parse(raw ?? "null");
      const item = { name: key.slice(prefix.length), score, bpm, tail };
      compilePhrase(item);
      if (!item.name.trim()) throw new Error("Missing name");
      items.push(item);
    } catch {
      skipped++;
    }
  }
  return { items: items.sort((a, b) => a.name.localeCompare(b.name)), skipped };
}
export function savePhrase(storage: Storage, phrase: Phrase) {
  const { score, bpm, tail } = phrase;
  compilePhrase(phrase);
  const name = phrase.name.trim();
  if (!name || storage.getItem(prefix + name) !== null)
    throw new Error("Choose a new phrase name.");
  storage.setItem(prefix + name, JSON.stringify({ score, bpm, tail }));
}
export function deletePhrase(storage: Storage, name: string) {
  storage.removeItem(prefix + name);
}
