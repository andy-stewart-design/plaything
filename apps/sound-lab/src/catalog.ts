import catalog from "../assets/catalog.json" with { type: "json" };

export const sources = {
  sloop: "SLOOP 3",
  loom: "LOOM-8",
  peak: "PEAK",
} as const;
export type Source = keyof typeof sources;
export type Sound = {
  key: string;
  source: Source;
  id: number;
  name: string;
  engine: string;
  role: string;
};

// JSON imports infer source as string; verify it at the boundary rather than
// asserting that generated data has the expected shape.
export const sounds: Sound[] = catalog.map((sound) => {
  if (
    sound.source !== "sloop" &&
    sound.source !== "loom" &&
    sound.source !== "peak"
  ) {
    throw new Error(`Unknown sound source: ${sound.source}`);
  }
  return { ...sound, source: sound.source };
});
