import factory from "../../../packages/instrument/assets/factory.json" with { type: "json" };
import { stripFilter } from "./full-control-ids.ts";

const presets = new Map(
  factory.engines.flatMap((engine) =>
    engine.presets.map((preset) => [preset.id, preset]),
  ),
);

// IDs 0–21 already belong to saved engine parameters, sends and bypasses.
// The extra native controls have their own range, not the sequencer's param IDs.
export const voiceBase = 22;
export const effectBypass = 28;
export const mixBase = 30;
export const patchBase = 32;
export const effects = [35, 40]; // SP_DIST and SP_IMIX

export function sloopEditor(renderer, dispatch = {}) {
  const preset = presets.get(renderer.state.tracks[0].preset);
  const dsp = renderer.dsp;
  const levels = [...preset.sends];
  const muted = [false, false, false];
  let voice = preset.voice;
  const mixer = { level: 70, pan: 0, mute: false };
  const wet = effects.map((p) => dsp.control_value(0, p));
  const bypassed = [false, false];

  const send = dispatch.send ?? ((command) => renderer.send(command));
  const write =
    dispatch.patch ?? ((id, value) => dsp.control_edit(0, id, value));
  function apply(param, value) {
    if (!write(param, value)) throw new RangeError("Invalid SLOOP patch edit");
  }

  return (id, value) => {
    if (id < 16) return send(["param", 0, id, value]);
    if (id < voiceBase) {
      // Zero input lets shared return tails ring out.
      if (id < 19) levels[id - 16] = value;
      else muted[id - 19] = Boolean(value);
      return send([
        "sends",
        0,
        levels.map((level, i) => (muted[i] ? 0 : level)),
      ]);
    }
    if (id < effectBypass) {
      voice = voice.with(id - voiceBase, value);
      return send(["voice", 0, voice]);
    }
    if (id >= mixBase && id < patchBase) {
      mixer[id === mixBase ? "level" : "pan"] = value;
      return send(["mixer", 0, { ...mixer }]);
    }
    if (id < patchBase) {
      const i = id - effectBypass;
      bypassed[i] = Boolean(value);
      return apply(effects[i], value ? 0 : wet[i]);
    }
    if (id === stripFilter && dispatch.filter) return dispatch.filter(value);
    const param = id - patchBase;
    const i = effects.indexOf(param);
    if (i >= 0) {
      wet[i] = value;
      if (bypassed[i]) return;
    }
    apply(param, value);
  };
}
