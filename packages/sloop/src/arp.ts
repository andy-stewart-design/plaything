import { check } from "./check.ts";

// Native enum order (AM_*, N_DIV and N_ORDER). Pattern ties take the place of HOLD.
export const arpModes = Object.freeze([
  "off",
  "up",
  "down",
  "upDown",
  "random",
  "ordered",
  "repeat",
  "downUp",
  "upOctave",
  "converge",
  "diverge",
  "pinky",
  "thumb",
  "walk",
  "chord",
] as const);
export const arpRates = Object.freeze([
  "1/4",
  "1/8",
  "1/16",
  "1/32",
  "8T",
  "16T",
] as const);
export const arpOrders = Object.freeze(["note", "play"] as const);

export type ArpSettings = {
  mode: (typeof arpModes)[number];
  rate: (typeof arpRates)[number];
  octaves: number;
  gate: number;
  swing: number;
  probability: number;
  order: (typeof arpOrders)[number];
};

export function arpeggiator(changed: () => void) {
  let settings: ArpSettings = {
    mode: "off",
    rate: "1/16",
    octaves: 1,
    gate: 64,
    swing: 0,
    probability: 127,
    order: "note",
  };

  function arp(patch?: Partial<ArpSettings>) {
    if (patch !== undefined) {
      for (const key of Object.keys(patch)) {
        if (!Object.hasOwn(settings, key))
          throw new RangeError(`Unknown arp setting: ${key}`);
      }
      const next = { ...settings, ...patch };
      if (!arpModes.includes(next.mode))
        throw new RangeError(`Unknown arp mode: ${next.mode}`);
      if (!arpRates.includes(next.rate))
        throw new RangeError(`Unknown arp rate: ${next.rate}`);
      if (!arpOrders.includes(next.order))
        throw new RangeError(`Unknown arp order: ${next.order}`);
      check(next.octaves, "Arp octaves", 1, 4);
      check(next.gate, "Arp gate", 1, 127);
      check(next.swing, "Arp swing", 0, 100);
      check(next.probability, "Arp probability", 0, 127);
      settings = next;
      changed();
    }
    return { ...settings };
  }

  return {
    arp,
    replace(source: ArpSettings) {
      settings = { ...source };
    },
  };
}
