// BS.1770 K-weighting coefficients for 44.1 kHz. Filter state is per channel.
const sections = [
  [
    1.53084123005035, -2.65097999515473, 1.16907907992159, -1.66365511325602,
    0.712595428073225,
  ],
  [1, -2, 1, -1.9891696736298, 0.989199035787039],
];

export function kWeightedWindows(left, right, windowFrames = 4410) {
  if (
    left.length !== right.length ||
    !Number.isInteger(windowFrames) ||
    windowFrames < 1
  )
    throw new Error("Invalid stereo input or window size");
  const states = Array.from({ length: 2 }, () =>
    sections.map(() => [0, 0, 0, 0]),
  );
  const windows = [];
  let sum = 0,
    count = 0,
    peak = 0;
  for (let i = 0; i < left.length; i++) {
    for (let channel = 0; channel < 2; ++channel) {
      const sample = channel ? right[i] : left[i];
      if (!Number.isFinite(sample)) throw new Error("Non-finite audio sample");
      peak = Math.max(peak, Math.abs(sample));
      let value = sample;
      for (let s = 0; s < sections.length; s++) {
        const [b0, b1, b2, a1, a2] = sections[s];
        const state = states[channel][s];
        const output =
          b0 * value +
          b1 * state[0] +
          b2 * state[1] -
          a1 * state[2] -
          a2 * state[3];
        state[1] = state[0];
        state[0] = value;
        state[3] = state[2];
        state[2] = output;
        value = output;
      }
      sum += value * value;
    }
    // A short final fragment still contributes to peak, not a whole window.
    if (++count === windowFrames) {
      // Mean stereo energy: identical dual-mono has the same value as mono.
      windows.push(sum / (2 * count));
      sum = 0;
      count = 0;
    }
  }
  return { windows, peak };
}

// Average only meaningfully active windows, retaining quiet-but-audible tails.
export function activeLevel(windows, floorDb = -60, relativeDb = -20) {
  if (!windows.length) return null;
  if (windows.some((x) => !Number.isFinite(x) || x < 0))
    throw new Error("Invalid energy");
  const max = Math.max(...windows);
  const threshold = Math.max(
    10 ** (floorDb / 10),
    max * 10 ** (relativeDb / 10),
  );
  const active = windows.filter((x) => x >= threshold);
  if (!active.length) return null;
  return 10 * Math.log10(active.reduce((a, b) => a + b, 0) / active.length);
}

// Fixed gain preserves each patch's velocity response. Sample peak safety is
// referenced to full monitor gain; it is not a true-peak guarantee.
export const target = -24;
export function chooseTrim(
  levelDb,
  peak,
  {
    targetDb = target,
    maxBoostDb = 12,
    maxCutDb = -18,
    monitorGain = 1,
    ceiling = 0.891,
  } = {},
) {
  if (levelDb === null) return 0;
  if (
    !Number.isFinite(levelDb) ||
    !Number.isFinite(peak) ||
    peak < 0 ||
    !(monitorGain > 0) ||
    !(ceiling > 0)
  )
    throw new Error("Invalid measurement");
  const peakLimit = peak
    ? 20 * Math.log10(ceiling / (peak * monitorGain))
    : maxBoostDb;
  return (
    Math.round(
      Math.min(maxBoostDb, peakLimit, Math.max(maxCutDb, targetDb - levelDb)) *
        100,
    ) / 100
  );
}
