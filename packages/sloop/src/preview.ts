// Translate musical data to the state protocol in assets/preview-worklet.js.
// All parameter offsets below are firmware enum values (firmware/src/core.h).
import { arpModes, arpOrders, arpRates, type ArpSettings } from "./arp.ts";
import { drumVelocities, kitIds, laneFor, type Kit } from "./drums.ts";
import {
  divisions,
  type drumPattern,
  type synthPattern,
  type TrackSettings,
} from "./pattern.ts";
import type { sound } from "./sounds.ts";

type SynthPattern = ReturnType<typeof synthPattern>;
type DrumPattern = ReturnType<typeof drumPattern>;

function synthStep(step: SynthPattern["steps"][number]) {
  // The worklet writes the count immediately after the four note bytes.
  const notes = [0, 0, 0, 0];
  if (step.type !== "note") {
    return {
      notes,
      n: 0,
      time: step.type === "tie" ? 1 : 2,
      flags: 0,
      vel: 0,
      rat: 0,
    };
  }
  let rat = 0;
  step.notes.forEach((note, i) => {
    notes[i] = note;
    rat |= (step.ratchet - 1) << (2 * i);
  });
  return {
    notes,
    n: step.notes.length,
    time: 0,
    flags: (step.accent ? 1 : 0) | (step.slide ? 2 : 0),
    vel: step.velocity,
    rat,
  };
}

function drumStep(hits: DrumPattern["steps"][number]) {
  let on = 0;
  const lvl = Array<number>(16).fill(0);
  const rat = Array<number>(16).fill(0);
  for (const hit of hits) {
    const lane = laneFor(hit.note);
    on |= 1 << lane;
    lvl[lane] = drumVelocities.indexOf(hit.velocity);
    rat[lane] = hit.ratchet - 1;
  }
  return { on, lvl, rat };
}

function trackParams(settings: TrackSettings, p: number[]) {
  p[29] = settings.length;
  p[30] = divisions.indexOf(settings.division);
  p[31] = settings.swing;
  p[39] = settings.pan;
  p[40] = Number(settings.mute);
  return p;
}

export function previewSynth(
  patch: ReturnType<typeof sound>,
  pattern: SynthPattern,
  arp?: ArpSettings,
) {
  const settings = pattern.controls.settings();
  const p = trackParams(settings, patch.p.slice());
  p[0] = settings.level;
  p[51] = settings.strum;
  return {
    ...patch,
    p,
    // preview_arp arguments are separate from the preset's live keyboard arp.
    arp: arp && [
      arpModes.indexOf(arp.mode),
      arpRates.indexOf(arp.rate),
      arp.octaves,
      arp.gate,
      arp.swing,
      arp.probability,
      arpOrders.indexOf(arp.order),
    ],
    step: pattern.steps.map(synthStep),
    locks: pattern.locks,
    micro: [],
    fill: [],
  };
}

export function previewState(
  bpm: number,
  synths: ReturnType<typeof previewSynth>[],
  drums: DrumPattern,
  kit: Kit,
) {
  // Sparse arrays leave unrelated firmware defaults alone.
  const settings = drums.controls.settings();
  const g: number[] = [];
  g[0] = bpm;
  g[25] = settings.level;
  const p = trackParams(settings, []);
  p[63] = kitIds[kit];
  const dstep = drums.steps.map(drumStep);
  const drumTrack = {
    engine: 0,
    preset: 0,
    p,
    // The worklet uses step.length as its loop bound even on the drum track.
    step: dstep,
    dstep,
    locks: drums.locks,
    micro: [],
    fill: [],
  };
  return { g, sel: 0, solo: 0, tracks: [...synths, drumTrack] };
}
