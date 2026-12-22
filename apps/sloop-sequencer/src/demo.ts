import { Score } from "@plaything/sloop";

export const drumIndex = 3;
export const defaultPitches = [36, 60, 72];
export const storageKey = "plaything.scratchpad";

export const demoCode = `sloop.bpm(116)

const bass = sloop.track(1)
bass.engine("analog")
bass.preset("Acid 303")
bass.configure({ level: 86 })
bass.step(0).note(36)
bass.step(2).note(36)
bass.step(3).note(43)
bass.step(6).note(46)
bass.step(8).note(41)
bass.step(9).tie()
bass.step(11).note(39)
bass.step(14).note(43)

const keys = sloop.track(2)
keys.engine("digital")
keys.preset("Rhodes")
keys.configure({ level: 72 })
keys.step(1).note([55, 58, 63])
keys.step(2).tie()
keys.step(5).note([55, 58, 63])
keys.step(9).note([56, 60, 63])
keys.step(10).tie()
keys.step(13).note([56, 60, 63])

const lead = sloop.track(3)
lead.engine("phase")
lead.preset("Reso Pluck")
lead.configure({ level: 61 })
lead.step(0).note(72)
lead.step(4).note(79)
lead.step(7).note(75)
lead.step(10).note(77)
lead.step(12).note(72)
lead.step(15).note(70)

const drums = sloop.drums
drums.kit("909")
drums.configure({ level: 82 })

function lane(note, steps, velocity = 100) {
  for (const i of steps) drums.step(i).hit(note, { velocity })
}

lane(36, [0, 4, 8, 12])
lane(38, [4, 12], 72)
lane(39, [4, 12])
lane(42, [0, 2, 3, 6, 8, 10, 11, 14], 72)
lane(46, [2, 10], 42)
lane(37, [7, 15], 72)`;

// Only the built-in demo is evaluated on page load. Saved text needs Run.
export function evaluate(
  source: string,
  log: (...args: unknown[]) => void = console.log,
) {
  const score = new Score();
  new Function("sloop", "console", '"use strict";\n' + source)(score, {
    ...console,
    log,
  });
  return score;
}

export const demoScore = evaluate(demoCode);
