// Temporary migration entry point: the main package still runs SLOOP 2.
export { Score, type ScoreSettings } from "./score.ts";
export {
  Sloop,
  type LiveSettings,
  type LiveTrack,
  type LiveInstrument,
  type LiveSynth,
  type LiveDrums,
} from "./live.ts";
export type { CpuLoad, Meters } from "./audio.ts";
export type { StepLocks } from "./locks.ts";
export type { Track, TrackSettings } from "./track.ts";
export type { Instrument, Synth, Drums } from "./instrument.ts";
export type { ParameterValue, Lfo, Envelope } from "./parameter.ts";
export { engines, kits, type Control, type Sends } from "./catalog.ts";
export type { VoiceSettings } from "./voice.ts";
export type { DrumPadValues, DrumKitValues } from "./drum-patch.ts";
export { pads } from "../drums.ts";
export {
  divisions,
  type Condition,
  type TrackEvent,
  type SynthStep,
  type DrumStep,
  type NoteOptions,
  type HitOptions,
} from "./pattern.ts";
