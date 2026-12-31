// Offline, whole-block endpoint comparison; optionally pass a browser diagnostic wasm.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { Renderer } from "../../instrument/assets/worklet.mjs";
const original = new WebAssembly.Module(
  readFileSync(
    new URL("../../../apps/sound-lab/assets/sloop.wasm", import.meta.url),
  ),
);
const native = new WebAssembly.Module(
  readFileSync(new URL("../assets/runtime.wasm", import.meta.url)),
);
const diagnostic =
  process.argv[2] && new WebAssembly.Module(readFileSync(process.argv[2]));
const diagnosticNative =
  process.argv[3] && new WebAssembly.Module(readFileSync(process.argv[3]));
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
  } = {},
  browser = original,
) {
  const r = new Renderer(browser, 44100, 1),
    n = new WebAssembly.Instance(native).exports;
  n._initialize();
  assert.equal(n.full_init(id), 1);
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
    if (vel) n.note_on(0, pitch, vel);
    else n.note_off(0, pitch);
    if (dn) {
      if (vel) dn.note_on(0, pitch, vel);
      else dn.note_off(0, pitch);
    }
  };
  for (let b = 0; b < blocks; b++) {
    if (mix && (b === 8 || b === 128 || b === 256)) {
      const [level, pan] = b === 8 ? [1, -1] : b === 128 ? [0.3, 1] : [0.75, 0];
      r.send(["mixer", 0, { level: level * 100, pan: pan * 100, mute: false }]);
      assert.equal(n.full_mix(level, pan), 1);
      if (dn) assert.equal(dn.full_mix(level, pan), 1);
    }
    if (!silent && b === lead)
      for (const pitch of notes) note(pitch, hot ? 127 : soft ? 32 : 96);
    if (b === off && !silent) for (const pitch of notes) note(pitch, 0);
    if (live && b === delayCut) {
      r.send(["sends", 0, [0, 0, 0]]);
      assert.equal(n.full_sends(0, 0, 0), 1);
      if (dn) assert.equal(dn.full_sends(0, 0, 0), 1);
    }
    r.render(l, rr);
    const ptr = n.full_render(b * 64, 120);
    const out = new Float32Array(n.memory.buffer, ptr, 128);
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
        assert.ok(
          Number.isFinite(actual[i]) && Object.is(actual[i], expected[i]),
          `preset ${id} block ${b} stage ${i >> 6} sample ${i % 64}: ${actual[i]} vs ${expected[i]}`,
        );
      for (let i = 0; i < 128; i++)
        assert.equal(dout[i], out[i], `preset ${id} block ${b} endpoint ${i}`);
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
          firstMismatch = `frame ${frame} channel ${ch}: reference ${x}, native ${y}`;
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
console.log(
  `Total: ${cases} cases, ${samples} endpoint samples, ${failures} failures${diagnostic ? ", diagnostic checked" : ""}${diagnosticNative ? ", finite stage taps and runtime endpoints matched" : ""}.`,
);
if (failures) process.exitCode = 1;
