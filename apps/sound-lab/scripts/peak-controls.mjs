// The native host supplies the parameter keys, stable lab IDs, kinds, ranges
// and option order. Read values from the expanded patch, not the sparse recipe.
const textDecoder = new TextDecoder();
const signed = (x) => (x > 0 ? `+${x}` : String(x));
const hz = (x) => `${Number(x.toFixed(x < 1 ? 3 : 2))} Hz`;
const time = (x) =>
  x < 1 ? `${Number((x * 1000).toFixed(1))} ms` : `${x.toFixed(2)} s`;
// Nominal panel values from PEAK app.c, before macros and modulation.
const display = {
  K_SEMI: (v) => `${signed(v - 64)} st`,
  K_CENT: (v) => `${signed(v - 128)} c`,
  K_FREQ: (v) => hz(16 * 2 ** ((v * 10.25) / 255)),
  K_ATT: (v) => time(0.0008 * 2 ** ((v * 14.46) / 127)),
  K_HOLD: (v) => time((v * 0.5) / 127),
  K_DEC: (v) => time(0.004 * 2 ** ((v * 12.43) / 127)),
  K_REL: (v) => time(0.004 * 2 ** ((v * 12.55) / 127)),
  K_FADE: (v) => (v ? time(0.02 * 2 ** ((v * 9.6) / 127)) : "Off"),
  K_LFOG: (v) => hz(0.01 * 2 ** ((v * 13) / 255)),
  K_DTIME: (v) => time(0.005 * 2 ** ((v * 8.12) / 127)),
  K_RTIME: (v) => (v === 127 ? "Freeze" : time(0.15 * 2 ** ((v * 8.6) / 127))),
  K_ONE: (v) => String(v + 1),
};

function layout(dsp) {
  const memory = new Uint8Array(dsp.memory.buffer);
  const text = (ptr) =>
    textDecoder.decode(memory.subarray(ptr, memory.indexOf(0, ptr)));
  const fields = new Map();
  function range(id) {
    return { id, min: dsp.control_min(id), max: dsp.control_max(id) };
  }
  for (let p = 0; dsp.control_key(p); p++) {
    const id = dsp.control_id(p);
    if (id < 0) continue; // arp latch stays off
    const key = text(dsp.control_key(p));
    const kind = text(dsp.control_kind(p));
    const field = range(id);
    const values = (format) =>
      Array.from({ length: field.max - field.min + 1 }, (_, i) =>
        format(field.min + i),
      );
    if (kind === "K_ENUM")
      field.choices = values((v) => text(dsp.control_choice(p, v)));
    else if (kind === "K_BI") field.center = 64;
    else if (display[kind]) field.display = values(display[kind]);
    fields.set(key, field);
  }

  const result = [];
  function add(group, key, label, extra = {}) {
    const field = fields.get(key);
    if (!field) throw new Error(`Unknown PEAK parameter ${key}`);
    const control = { ...field, group, label, ...extra };
    result.push(control);
    return control;
  }
  function page(group, labels, prefix = "") {
    for (const [key, label] of Object.entries(labels))
      add(group, prefix + key, label);
  }

  for (const [i, label] of [
    "Voice drive",
    "Bus distortion",
    "Chorus",
    "Delay",
    "Reverb",
  ].entries())
    result.push({ ...range(57 + i), group: "Bypass", label, bypass: true });
  page("Macros", { MTB: "Timbre", MMO: "Motion", MSP: "Space", MSO: "Soft" });
  for (const [i, label] of [
    "Animate 1",
    "Animate 2",
    "Wheel",
    "Aftertouch",
    "Expression",
    "Breath",
    "Bend",
    "Master tune",
  ].entries()) {
    const field = range(320 + i);
    if (i < 2) field.choices = ["Off", "On"];
    if (label === "Bend") field.center = 64;
    if (label === "Master tune")
      field.display = Array.from(
        { length: 101 },
        (_, v) => `${signed(v - 50)} c`,
      );
    result.push({
      ...field,
      group: label === "Master tune" ? "Voice" : "Performance",
      label,
    });
  }
  page("Voice", {
    VMD: "Mode",
    UNI: "Unison",
    UDT: "Unison detune",
    USP: "Spread",
    GLO: "Glide on",
    GLT: "Glide",
    PRE: "Pre-glide",
    LVL: "Patch level",
  });
  for (const n of [1, 2, 3]) {
    const group = `Oscillator ${n}`;
    const osc = `O${n}`;
    add(group, osc + "WAV", "Wave", {
      choices: ["Sine", "Triangle", "Saw", "Pulse", "Wavetable"],
    });
    add(group, osc + "MOR", "Table", {
      hint: "Select Wavetable under Wave. Shape scans the selected table.",
    });
    page(
      group,
      {
        RNG: "Range",
        CRS: "Coarse",
        FIN: "Fine",
        SHP: "Shape",
        DEN: "Density",
        DET: "Density detune",
        VSY: "Vsync",
        E2P: "Env 2 → pitch",
        L2P: "LFO 2 → pitch",
        SHE: "Env 1 → shape",
        SHL: "LFO 1 → shape",
      },
      osc,
    );
  }
  page("Oscillators", { DIV: "Diverge", DRF: "Drift", KSY: "Key sync" });
  page("Mixer", {
    LV1: "Oscillator 1",
    LV2: "Oscillator 2",
    LV3: "Oscillator 3",
    LVR: "Ring",
    LVN: "Noise",
    NLP: "Noise low pass",
    VCA: "VCA gain",
  });
  add("Filter", "FSH", "Shape", {
    choices: ["Low pass", "Band pass", "High pass"],
  });
  page("Filter", {
    FSL: "Slope",
    FRQ: "Frequency",
    RES: "Resonance",
    OVD: "Overdrive",
    FPD: "Post drive",
    FEA: "Amp envelope amount",
    FE1: "Envelope 1 amount",
    FL1: "LFO 1 amount",
    FO3: "Oscillator 3 amount",
    KEY: "Key tracking",
    FDV: "Diverge",
  });
  for (const n of ["A", 1, 2]) {
    page(
      n === "A" ? "Amp envelope" : `Envelope ${n}`,
      {
        A: "Attack",
        H: "Hold",
        D: "Decay",
        S: "Sustain",
        R: "Release",
        V: "Velocity",
        L: "Repeat",
      },
      `E${n}`,
    );
  }
  for (const n of [1, 2]) {
    const group = `LFO ${n}`;
    const lfo = `L${n}`;
    add(group, lfo + "TYP", "Wave");
    const selector = add(group, lfo + "RNG", "Range", { selector: true });
    // Same 0..255 byte in every range. Only the readout changes. Native
    // sync uses the global LFO division list, skipping its OFF entry.
    const divisions = fields.get("L3SYN").choices;
    for (const mode of [0, 1, 2]) {
      add(group, lfo + "RAT", "Rate", {
        mode,
        selectorId: selector.id,
        display: Array.from({ length: 256 }, (_, v) =>
          mode === 2
            ? divisions[1 + Math.floor((v * 34) / 255)]
            : hz(
                Math.min(
                  900,
                  0.02 * 2 ** ((v * 13.2877) / 255) * (mode ? 8 : 1),
                ),
              ),
        ),
      });
    }
    page(
      group,
      {
        FAD: "Fade",
        FMD: "Fade mode",
        SLW: "Slew",
        PHS: "Phase",
        COM: "Common",
      },
      lfo,
    );
  }
  for (const n of [3, 4])
    page(`LFO ${n}`, { TYP: "Wave", RAT: "Free rate", SYN: "Sync" }, `L${n}`);

  page("Effects", {
    FXR: "Routing",
    DIS: "Distortion",
    CHL: "Chorus level",
    CHR: "Chorus rate",
    CHD: "Chorus depth",
    CHT: "Chorus type",
    CHF: "Chorus feedback",
    DLL: "Delay level",
    DLT: "Delay time",
    DLF: "Delay feedback",
    DLS: "Delay sync",
    DLY: "Delay division",
    DLP: "Delay LP damp",
    DLH: "Delay HP damp",
    DLQ: "Delay L/R",
    DLW: "Delay slew",
    DWD: "Delay width",
    RVL: "Reverb level",
    RVT: "Reverb time",
    RVS: "Reverb size",
    RPD: "Pre-delay",
    RLP: "Reverb LP damp",
    RHP: "Reverb HP damp",
    RMD: "Reverb mod depth",
    RMR: "Reverb mod rate",
    SHM: "Shimmer",
  });
  page("Arpeggiator", {
    ARO: "On",
    ART: "Type",
    ARH: "Rhythm",
    ARC: "Octaves",
    ARG: "Gate",
    ARW: "Swing",
    ARR: "Rate",
    ARK: "Key sync",
  });
  for (const [prefix, group, count] of [
    ["M", "Voice matrix", 16],
    ["X", "FX matrix", 4],
  ]) {
    for (let slot = 1; slot <= count; slot++) {
      for (const [key, label] of [
        ["A", "Source A"],
        ["B", "Source B"],
        ["D", "Destination"],
        ["Z", "Depth"],
      ])
        add(group, prefix + slot + key, label, { slot });
    }
  }
  const ids = new Set(result.map((c) => c.id));
  for (const [key, { id }] of fields)
    if (!ids.has(id)) throw new Error(`Missing PEAK control ${key}`);
  return result;
}

// One firmware layout across the bank. Only values vary by expanded preset.
let descriptors;
export function controls(dsp, _sound, allModes = false) {
  descriptors ??= layout(dsp);
  return descriptors
    .filter(
      (c) =>
        allModes ||
        c.mode === undefined ||
        dsp.control_value(c.selectorId) === c.mode,
    )
    .map((c) => ({ ...c, value: dsp.control_value(c.id) }));
}
