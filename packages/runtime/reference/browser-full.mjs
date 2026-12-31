// Offline, cold browser reference and diagnostic comparison. Build with build-full.py.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { Renderer } from '../../instrument/assets/worklet.mjs';
const original = new WebAssembly.Module(readFileSync(new URL('../../instrument/assets/sloop3.wasm', import.meta.url)));
const diagnostic = new WebAssembly.Module(readFileSync(process.argv[2] || '/tmp/sloop-full-diagnostic.wasm'));
const frames = 1536 * 128;
const entries = [[194,'INIT'],[2,'SUB BASS'],[10,'TRAP PLUCK'],[13,'WARM PAD']];
function measure(values) {
  let peak = 0, sum = 0;
  for (const x of values) { assert(Number.isFinite(x)); peak = Math.max(peak, Math.abs(x)); sum += x*x; }
  return {peak, rms: Math.sqrt(sum / values.length)};
}
function render(module, id, taps = false) {
  const r = new Renderer(module, 44100, 1);
  const state = () => Object.fromEntries(['masterCur','masterTarget','mixGain','levelCur','levelTarget','panCur','panTarget','delayCur','delayTarget','reverbCur','reverbTarget','chorusCur','chorusTarget','delayFramesCur','delayFramesTarget','delayFeedback','delayDamping','reverbFeedback','reverbDamping','chorusDepth','chorusRate','chorusPhase'].map((k,i)=>[k,new Float32Array(r.dsp.memory.buffer,r.dsp.diagnostic_state(),22)[i]]));
  const initialized = taps ? state() : null;
  r.send(['preset', 0, id]); r.send(['tempo', 120]);
  const prepared = taps ? state() : null;
  const output = new Float32Array(frames * 2);
  const voice = new Float32Array(frames * 2), track = new Float32Array(frames * 2), pre = new Float32Array(frames * 2);
  const l = new Float32Array(64), rr = new Float32Array(64);
  const tap = taps ? new Float32Array(r.dsp.memory.buffer, r.dsp.diagnostic_taps(), 384) : null;
  let limiter = 1;
  for (let block = 0; block < frames / 64; block++) {
    if (block === 16) r.send(['note', 0, 60, 96]);
    if (block === 704) r.send(['note', 0, 60, 0]);
    r.render(l, rr); limiter = Math.min(limiter, r.dsp.limiter());
    for (let i=0; i<64; i++) {
      const j = (block*64+i)*2; output[j]=l[i]; output[j+1]=rr[i];
      if (tap) for (const [a,off] of [[voice,0],[track,128],[pre,256]]) { a[j]=tap[off+i]; a[j+1]=tap[off+64+i]; }
    }
  }
  return {output, voice, track, pre, limiter, initialized, prepared, final: taps ? state() : null};
}
for (const [id,name] of entries) {
  const a=render(original,id), again=render(original,id), d=render(diagnostic,id,true);
  assert.deepEqual(a.output,again.output,`${name}: original nondeterministic`);
  assert.deepEqual(a.output,d.output,`${name}: diagnostic PCM differs`);
  console.log(JSON.stringify({id,name,frames,window:'entire render incl. 1024-frame lead and release/tail', note:'60 velocity 96; on frame 1024, off frame 45056', voice:measure(d.voice), dryQuarter:measure(d.voice.map(x=>x*0.25)), postTrack:measure(d.track), preLimiter:measure(d.pre), full:measure(d.output), minLimiter:d.limiter, initialized:d.initialized, prepared:d.prepared, final:d.final, originalRepeatExact:true, diagnosticPCMExact:true}));
}
