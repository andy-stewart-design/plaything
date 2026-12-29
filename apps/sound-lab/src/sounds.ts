// A small set of live tests, not a second factory catalog. Reference IDs are
// zero-based loader indices at the revisions in native/, not display numbers.
export const sources = { sloop: "SLOOP 3", loom: "LOOM-8", peak: "PEAK" };
export type Source = keyof typeof sources;
export const sounds = {
  sloop: [
    { name: "Supersaw", engine: "analog" },
    { name: "Reese", engine: "analog" },
    { name: "Morph Pad", engine: "jacquard" },
    { name: "Rhodes", engine: "digital" },
    { name: "Tine EP", engine: "fm6" },
    { name: "Koto", engine: "phys" },
  ],
  loom: [
    { name: "Dusty Pad", engine: "Knit", id: 10 },
    { name: "Dirty Reese", engine: "Knit", id: 35 },
    { name: "Morph Pad", engine: "Jacquard", id: 74 },
    { name: "Mellow EP", engine: "Rayon", id: 43 },
    { name: "Juno Pad", engine: "Knit", id: 23 },
    { name: "Kalimba", engine: "Lace", id: 148 },
  ],
  peak: [
    { name: "Super Saw", id: 70 },
    { name: "Reese", id: 118 },
    { name: "High Choir", id: 2 },
    { name: "Tine Piano", id: 78 },
    { name: "Super Wide", id: 106 },
    { name: "Koto", id: 102 },
  ],
};
