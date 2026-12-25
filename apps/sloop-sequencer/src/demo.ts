import { Score } from "@plaything/sloop/sloop3";

export const storageKey = "plaything.scratchpad";

export const demoCode = `sloop.set("bpm", 116)

const bassTrack = sloop.track(1)
const bass = bassTrack.instrument("synth")
bass.engine("analog", "Acid 303")
bassTrack.set({ level: 86 })
bass.step(0).note(36)
bass.step(2).note(36)
bass.step(3).note(43)
bass.step(6).note(46)
bass.step(8).note(41, { duration: 2 })
bass.step(11).note(39)
bass.step(14).note(43)

const keysTrack = sloop.track(2)
const keys = keysTrack.instrument("synth")
keys.engine("digital", "Rhodes")
keysTrack.set({ level: 72 })
keys.step(1).note([55, 58, 63], { duration: 2 })
keys.step(5).note([55, 58, 63])
keys.step(9).note([56, 60, 63], { duration: 2 })
keys.step(13).note([56, 60, 63])

const leadTrack = sloop.track(3)
const lead = leadTrack.instrument("synth")
lead.engine("phase", "Reso Pluck")
leadTrack.set({ level: 61 })
lead.step(0).note(72)
lead.step(4).note(79)
lead.step(7).note(75)
lead.step(10).note(77)
lead.step(12).note(72)
lead.step(15).note(70)

const drumTrack = sloop.track(4)
const drums = drumTrack.instrument("drums")
drums.kit("909")
drumTrack.set({ level: 82 })

function lane(note, steps, velocity = 100) {
  for (const i of steps) drums.step(i).hit(note, { velocity })
}

lane(36, [0, 4, 8, 12])
lane(38, [4, 12], 72)
lane(39, [4, 12])
lane(42, [0, 2, 3, 6, 8, 10, 11, 14], 72)
lane(46, [2, 10], 42)
lane(37, [7, 15], 72)`;

export function evaluate(
  source: string,
  log: (...args: unknown[]) => void = console.log,
) {
  const score = new Score();
  try {
    new Function("sloop", "console", '"use strict";\n' + source)(score, {
      ...console,
      log,
    });
  } catch (error) {
    if (error instanceof TypeError) {
      throw new Error(
        `${error.message}. Scratchpad uses the SLOOP 3 Score API: use sloop.set("bpm", value), track.set(...) instead of configure(), and track.instrument() for synth or drum operations. Assign drums with track.instrument("drums"). Replace tie() with note duration; transport, sequenced arp and strum are not available here.`,
        { cause: error },
      );
    }
    throw error;
  }
  return score;
}
