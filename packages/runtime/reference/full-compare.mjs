// Offline, whole-block endpoint comparison; optionally pass a browser diagnostic wasm.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Renderer } from "../../instrument/assets/worklet.mjs";
import factory from "../../instrument/assets/factory.json" with { type: "json" };
const original = new WebAssembly.Module(
  readFileSync(
    new URL("../../../apps/sound-lab/assets/sloop.wasm", import.meta.url),
  ),
);
const native = new WebAssembly.Module(
  readFileSync(new URL("../assets/runtime.wasm", import.meta.url)),
);
const args = process.argv.slice(2).filter((x) => x !== "--bank");
const bank = process.argv.includes("--bank");
const dryReference =
  bank &&
  new WebAssembly.Module(
    readFileSync(
      new URL("../../../apps/sound-lab/assets/dry-sloop.wasm", import.meta.url),
    ),
  );
const diagnostic = args[0] && new WebAssembly.Module(readFileSync(args[0]));
const diagnosticNative =
  args[1] && new WebAssembly.Module(readFileSync(args[1]));
if (diagnosticNative && !diagnostic)
  throw new Error(
    "A browser diagnostic is required before the runtime diagnostic",
  );
const blocks = 2048,
  off = 512,
  delayCut = 384;
let cases = 0,
  samples = 0,
  failures = 0;
function render(
  id,
  sends,
  {
    hot = false,
    soft = false,
    silent = false,
    mix = false,
    live = false,
    lead = 16,
    sequence = false,
  } = {},
  browser = original,
) {
  const r = new Renderer(browser, 44100, 1),
    n = new WebAssembly.Instance(native).exports;
  n._initialize();
  assert.equal(n.full_init(id), 1);
  const dry =
    dryReference && browser === original
      ? new WebAssembly.Instance(dryReference).exports
      : null;
  let dryTap;
  if (dry) {
    dry._initialize();
    assert.equal(dry.init_bank(id), 1);
    dry.tempo(120);
    dryTap = new Float32Array(n.memory.buffer, n.full_voice_bus(), 128);
  }
  const dn =
    browser === diagnostic && diagnosticNative
      ? new WebAssembly.Instance(diagnosticNative).exports
      : null;
  if (dn) {
    dn._initialize();
    assert.equal(dn.full_init(id), 1);
  }
  r.send(["preset", 0, id]);
  r.send(["tempo", 120]);
  if (sends) {
    r.send(["sends", 0, sends]);
    assert.equal(n.full_sends(...sends), 1);
    if (dn) assert.equal(dn.full_sends(...sends), 1);
  }
  const l = new Float32Array(64),
    rr = new Float32Array(64),
    pcm = new Float32Array(blocks * 128);
  let minA = 1,
    minB = 1,
    firstMismatch = null,
    peak = 0,
    stereo = 0;
  const notes = hot ? [48, 52, 55, 59, 60, 64, 67, 71] : soft ? [60] : [60, 67];
  const note = (pitch, vel) => {
    r.send(["note", 0, pitch, vel]);
    if (vel) {
      n.note_on(0, pitch, vel);
      dry?.note_on(pitch, vel);
    } else {
      n.note_off(0, pitch);
      dry?.note_off(pitch);
    }
    if (dn) {
      if (vel) dn.note_on(0, pitch, vel);
      else dn.note_off(0, pitch);
    }
  };
  for (let b = 0; b < blocks; b++) {
    if (sequence) {
      // Early and late starts, overlapping releases in both orders, and retrigger.
      for (const [at, pitch, velocity] of [
        [0, 60, 110],
        [8, 67, 111],
        [32, 60, 0],
        [48, 67, 0],
        [96, 60, 111],
        [104, 67, 110],
        [128, 67, 0],
        [144, 60, 0],
        [384, 64, 110],
        [400, 64, 111],
        [432, 64, 0],
        [512, 55, 111],
        [1312, 55, 0],
      ])
        if (b === at) note(pitch, velocity);
    }
    if (mix && (b === 8 || b === 128 || b === 256)) {
      const [level, pan] = b === 8 ? [1, -1] : b === 128 ? [0.3, 1] : [0.75, 0];
      r.send(["mixer", 0, { level: level * 100, pan: pan * 100, mute: false }]);
      assert.equal(n.full_mix(level, pan), 1);
      if (dn) assert.equal(dn.full_mix(level, pan), 1);
    }
    if (!sequence && !silent && b === lead)
      for (const pitch of notes) note(pitch, hot ? 127 : soft ? 32 : 96);
    if (!sequence && b === off && !silent)
      for (const pitch of notes) note(pitch, 0);
    if (live && b === delayCut) {
      r.send(["sends", 0, [0, 0, 0]]);
      assert.equal(n.full_sends(0, 0, 0), 1);
      if (dn) assert.equal(dn.full_sends(0, 0, 0), 1);
    }
    r.render(l, rr);
    const ptr = n.full_render(b * 64, 120);
    const out = new Float32Array(n.memory.buffer, ptr, 128);
    if (dry) {
      const expected = new Float32Array(dry.memory.buffer, dry.render(), 128);
      for (let i = 0; i < 128; ++i)
        if (
          (!Number.isFinite(dryTap[i]) || !Object.is(dryTap[i], expected[i])) &&
          !firstMismatch
        )
          firstMismatch = `Dry frame ${b * 64 + (i >> 1)} channel ${i % 2}: reference ${expected[i]}, native ${dryTap[i]}`;
    }
    if (dn) {
      const dout = new Float32Array(
        dn.memory.buffer,
        dn.full_render(b * 64, 120),
        128,
      );
      const expected = new Float32Array(
        r.dsp.memory.buffer,
        r.dsp.diagnostic_taps(),
        256,
      );
      const actual = new Float32Array(
        dn.memory.buffer,
        dn.full_diagnostic_taps(),
        256,
      );
      for (let i = 0; i < 256; i++)
        if (
          (!Number.isFinite(actual[i]) || !Object.is(actual[i], expected[i])) &&
          !firstMismatch
        )
          firstMismatch = `block ${b} stage ${i < 128 ? "dry" : "post-track"} channel ${(i >> 6) % 2} sample ${i % 64}: reference ${expected[i]}, native ${actual[i]}`;
      for (let i = 0; i < 128; i++)
        if (!Object.is(dout[i], out[i]) && !firstMismatch)
          firstMismatch = `block ${b} diagnostic runtime endpoint channel ${i % 2} sample ${i >> 1}: ${dout[i]} vs ${out[i]}`;
    }
    const ga = r.dsp.limiter(),
      gb = n.full_limiter();
    minA = Math.min(minA, ga);
    minB = Math.min(minB, gb);
    if (ga !== gb && !firstMismatch)
      firstMismatch = `limiter block ${b}: reference ${ga}, native ${gb}`;
    for (let i = 0; i < 64; i++)
      for (let ch = 0; ch < 2; ch++) {
        const x = ch ? rr[i] : l[i],
          y = out[2 * i + ch],
          frame = b * 64 + i;
        if (
          (!Number.isFinite(x) ||
            !Number.isFinite(y) ||
            !Number.isInteger(x * 8388608) ||
            !Number.isInteger(y * 8388608) ||
            x !== y) &&
          !firstMismatch
        )
          firstMismatch = `block ${b} frame ${frame} channel ${ch}: reference ${x}, native ${y}`;
        pcm[frame * 2 + ch] = x;
        peak = Math.max(peak, Math.abs(x));
        if (ch === 1 && x !== l[i]) stereo++;
      }
  }
  return { pcm, minA, minB, firstMismatch, peak, stereo };
}
function run(label, id, sends, opts = {}) {
  const a = render(id, sends, opts);
  cases++;
  samples += a.pcm.length;
  if (a.firstMismatch) {
    failures++;
    console.error(`${label}: FIRST MISMATCH ${a.firstMismatch}`);
  }
  if (opts.silent ? a.peak !== 0 : a.peak === 0) {
    failures++;
    console.error(`${label}: unexpected ${opts.silent ? "signal" : "silence"}`);
  }
  if (opts.hot && !(a.minA < 1 && a.minB < 1)) {
    failures++;
    console.error(`${label}: limiter did not act`);
  }
  if (diagnostic) {
    const d = render(id, sends, opts, diagnostic);
    if (d.firstMismatch) {
      failures++;
      console.error(`${label}: diagnostic FIRST MISMATCH ${d.firstMismatch}`);
    }
    let i = 0;
    while (i < a.pcm.length && a.pcm[i] === d.pcm[i]) i++;
    if (i < a.pcm.length) {
      failures++;
      console.error(
        `${label}: diagnostic first mismatch frame ${i >> 1} channel ${i % 2}: ${a.pcm[i]} vs ${d.pcm[i]}`,
      );
    }
  }
  console.log(
    `${label}: ${a.firstMismatch ? "FAIL" : "match"} peak=${a.peak.toFixed(6)} gain=${a.minA.toFixed(6)}/${a.minB.toFixed(6)} stereo=${a.stereo}`,
  );
  return a;
}
if (bank) {
  const presets = factory.engines.find(
    (engine) => engine.name === "ANALOG",
  )?.presets;
  assert.equal(presets?.length, 23);
  assert.equal(presets.filter((preset) => preset.reference).length, 1);
  for (const { id, name } of presets)
    run(`${id} ${name}`, id, null, { sequence: true });
} else {
  run("INIT silence", 194, [0, 0, 0], { silent: true });
  run("INIT mix smoothing", 194, [0, 0, 0], { mix: true });
  run("INIT quiet", 194, [0, 0, 0], { soft: true });
  run("INIT hot chord", 194, [0, 0, 0], { hot: true, mix: true });
  for (const [id, name] of [
    [10, "TRAP PLUCK"],
    [13, "WARM PAD"],
  ]) {
    run(`${name} immediate factory`, id, null, { lead: 0 });
    const dry = run(`${name} dry`, id, [0, 0, 0]);
    let uncutDelay;
    for (const [label, sends, opts] of [
      ["chorus", [127, 0, 0], {}],
      ["delay", [0, 127, 0], {}],
      ["reverb", [0, 0, 127], {}],
      ["factory", null, {}],
      ["delay live zero", [0, 127, 0], { live: true }],
    ]) {
      const wet = run(`${name} ${label}`, id, sends, opts);
      let first = -1,
        tail = 0;
      for (let i = 0; i < wet.pcm.length; i++)
        if (wet.pcm[i] !== dry.pcm[i]) {
          if (first < 0) first = i >> 1;
          if (i >> 1 >= off * 64) tail++;
        }
      console.log(
        `  wet vs zero sends: first=${first} tail-different-samples=${tail}`,
      );
      if (first < 0 || tail === 0) {
        failures++;
        console.error(`${name} ${label}: missing wet/tail evidence`);
      }
      if (label === "delay") uncutDelay = wet.pcm;
      if (opts.live) {
        const cut = delayCut * 64 * 2;
        assert(
          first >= 0 && first < delayCut * 64,
          `${name}: delay must already be audible before the cut`,
        );
        assert.deepEqual(wet.pcm.subarray(0, cut), uncutDelay.subarray(0, cut));
        assert(
          wet.pcm.subarray(cut).some((x, i) => x !== uncutDelay[cut + i]),
          `${name}: the cut must change later repeats`,
        );
      }
    }
  }
}
console.log(
  `Total: ${cases} cases, ${samples} endpoint samples, ${failures} failures${bank ? ", Dry voice buses checked" : ""}${diagnostic ? ", diagnostic checked" : ""}${diagnosticNative ? ", finite stage taps and runtime endpoints matched" : ""}.`,
);
if (failures) process.exitCode = 1;
