// Ask the initialized track for its native pages, effect slots and ranges.
// Only the metadata build visits other LFO modes, on a disposable instance.
export function controls(dsp, _sound, allModes = false) {
  const bytes = new Uint8Array(dsp.memory.buffer);
  const decoder = new TextDecoder();
  function text(ptr) {
    if (!ptr) return "";
    return decoder.decode(bytes.subarray(ptr, bytes.indexOf(0, ptr)));
  }
  const result = [];
  function add(
    id,
    group,
    label = text(dsp.control_name(id)),
    nativeDisplay = false,
  ) {
    if (!label || label === "-") return;
    const min = dsp.control_min(id),
      max = dsp.control_max(id);
    const value = dsp.control_value(id);
    if (min >= max || value < min || value > max) return;
    const control = { id, group, label, min, max, value };
    const modulation =
      group === "Track LFO" || group.startsWith("Mod envelope");
    if (dsp.control_choice(id, min)) {
      control.choices = Array.from({ length: max - min + 1 }, (_, i) =>
        text(dsp.control_choice(id, min + i)),
      );
      if (modulation && !control.choices[value - min])
        throw new Error(`Missing ${group} ${label} choice ${value}`);
    } else if (
      modulation ||
      nativeDisplay ||
      (group.startsWith("Insert ") && label === "rate")
    ) {
      control.display = Array.from({ length: max - min + 1 }, (_, i) =>
        text(dsp.control_text(id, min + i)),
      );
    }
    if (label === "voices")
      control.hint = "Copies per note, not keyboard polyphony.";
    if (group === "Mix") {
      control.label =
        { volume: "Volume", level: "Track Level", pan: "Pan" }[label] ?? label;
    }
    if (group === "Pitch") {
      control.label = "Octave";
      control.hint = "Transposes incoming notes.";
    }
    result.push(control);
    return control;
  }
  for (let page = 0; dsp.control_group(page); page++) {
    const group = text(dsp.control_group(page));
    if (group === "Track LFO") {
      const type = add(dsp.control_id(page, 0), group);
      type.selector = true;
      // Read the actual recipe first. Other modes start at native defaults.
      const modes = [type.value];
      if (allModes)
        for (let i = type.min; i <= type.max; i++)
          if (i !== type.value) modes.push(i);
      for (const mode of modes) {
        if (mode !== type.value) dsp.edit(type.id, mode);
        if (!mode) continue;
        for (let i = 1; dsp.control_id(page, i) >= 0; i++) {
          const field = add(dsp.control_id(page, i), group);
          field.mode = mode;
          field.selectorId = type.id;
        }
      }
      continue;
    }
    for (let i = 0; ; i++) {
      const id = dsp.control_id(page, i);
      if (id < 0) break;
      add(id, group);
    }
  }
  for (let b = 0; b < 4; b++) {
    const effect = text(dsp.control_fx_label(b));
    if (b >= 2 && !effect) continue;
    const group =
      b < 2 ? `Insert ${b + 1} · Effect` : `Return ${b - 1} · ${effect}`;
    if (b < 2) {
      const id = dsp.control_slot_type(b);
      const value = dsp.control_value(id);
      const min = dsp.control_min(id),
        max = dsp.control_max(id);
      const choices = Array(max - min + 1).fill("");
      for (let i = 0; ; i++) {
        const choice = dsp.control_insert_choice(i);
        if (choice < 0) break;
        choices[choice - min] = text(dsp.control_insert_name(choice));
      }
      choices[value - min] = text(dsp.control_insert_name(value));
      const type = {
        id,
        group,
        label: "Type",
        min,
        max,
        value,
        choices,
        selector: true,
        resetOnSwitch: true,
      };
      result.push(type);
      add(dsp.control_slot_param(b, 0), group, "Mix");
      const modes = [value];
      if (allModes)
        for (let mode = min; mode <= max; mode++)
          if (choices[mode - min] && mode !== value) modes.push(mode);
      for (const mode of modes) {
        if (mode !== value) dsp.edit(id, mode);
        for (let knob = 1; knob <= 7; knob++) {
          const param = dsp.control_slot_param(b, knob);
          if (param < 0) continue;
          const name = text(dsp.control_name(param));
          const currentEffect = text(dsp.control_fx_label(b));
          const field = add(
            param,
            group,
            name,
            (currentEffect === "ring" && name === "ratio") ||
              (currentEffect === "delay" && name === "time"),
          );
          if (field) {
            field.mode = mode;
            field.selectorId = id;
          }
        }
      }
    } else {
      add(dsp.control_slot_param(b, 0), group, "Mix");
      for (let knob = 1; knob <= 7; knob++) {
        const id = dsp.control_slot_param(b, knob);
        if (id >= 0) {
          const name = text(dsp.control_name(id));
          add(
            id,
            group,
            name,
            (effect === "gate" && name === "rate") ||
              (effect === "ring" && name === "ratio") ||
              (effect === "delay" && name === "time"),
          );
        }
      }
    }
    if (b >= 2) {
      for (let i = 0; i < 3; i++) {
        const id = dsp.control_return_param(b, i);
        if (id >= 0) add(id, group, ["Low Cut", "High Cut", "Send to FX2"][i]);
      }
    }
    result.push({
      id: dsp.control_bypass(b),
      group,
      label: "Bypass",
      min: 0,
      max: 1,
      value: 0,
      bypass: true,
      ...(effect === "tape" && b >= 2
        ? { hint: "Tape bypass also removes its pitch wow." }
        : {}),
    });
  }
  return result;
}
