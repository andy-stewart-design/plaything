// SPDX-License-Identifier: GPL-3.0-only
// The audio thread owns the firmware instance. No MIDI or hardware access.
export class FirmwareAudio {
  constructor(module) {
    const imports = WebAssembly.Module.imports(module);
    if (imports.length) throw new Error(`Unexpected DSP imports: ${imports.map((x) => x.name).join(', ')}`);
    this.w = new WebAssembly.Instance(module, {}).exports;
    this.w._initialize?.();
    this.w.preview_init();
    this.bytes = new Uint8Array(this.w.memory.buffer);
    this.transfer = this.w.preview_buffer();
    this.frames = this.w.preview_frames();
    this.audio = new Float32Array(this.w.memory.buffer, this.w.preview_render(), this.frames * 2);
    this.previous = null;
    this.queued = null;
    this.version = 0;
    this.position = this.frames;
  }
  write(data) { this.bytes.set(data, this.transfer); }
  transport() {
    return { positions: [0, 1, 2, 3].map((k) => this.w.preview_position(k)) };
  }
  queue(state, version) {
    const replaced = this.queued?.version;
    this.queued = { state, version };
    return replaced;
  }
  replace(state, version) {
    this.queued = null;
    this.version = version;
    this.sync(state);
  }
  sync(state, version = this.version) {
    // A live edit based on the previous score can arrive before the UI
    // receives the downbeat acknowledgement. Never restore that old score.
    if (version !== this.version) return;
    const old = this.previous;
    state.g.forEach((v, i) => { if (!old || v !== old.g[i]) this.w.preview_global(i, v); });
    this.w.preview_select(state.sel, state.solo);
    state.tracks.forEach((t, k) => {
      const before = old?.tracks[k];
      const changedSound = !before || t.engine !== before.engine || t.preset !== before.preset;
      if (changedSound) this.w.preview_track(k, t.engine, t.preset);
      t.p.forEach((v, i) => { if (changedSound || v !== before.p[i]) this.w.preview_param(k, i, v); });
      // Sequenced arps are independent of the patch's live keyboard arp.
      const arp = t.arp?.[0] ? t.arp : null;
      const priorArp = before?.arp?.[0] ? before.arp : null;
      if (k < 3 && (arp || priorArp) && (!arp || !priorArp || arp.some((v, i) => v !== priorArp[i]))) {
        this.w.preview_arp?.(k, ...(arp ?? [0, 0, 1, 64, 0, 127, 0]));
      }
      for (let i = 0; i < t.step.length; i++) {
        const source = [k === 3 ? t.dstep[i] : t.step[i], t.micro[i], (t.fill[i >> 2] >> ((i & 3) * 2)) & 3];
        const prior = before && [k === 3 ? before.dstep[i] : before.step[i], before.micro[i], (before.fill[i >> 2] >> ((i & 3) * 2)) & 3];
        if (prior && JSON.stringify(source) === JSON.stringify(prior)) continue;
        const data = new Uint8Array(12), [s, micro, fill] = source;
        if (k === 3) {
          data[0] = s.on & 255; data[1] = s.on >> 8;
          for (let l = 0; l < 16; l++) {
            data[2 + (l >> 2)] |= (s.lvl[l] & 3) << ((l & 3) * 2);
            data[6 + (l >> 2)] |= (s.rat[l] & 3) << ((l & 3) * 2);
          }
        } else data.set([...s.notes.slice(0, 4), s.n, s.time, s.flags, s.vel, s.lvl || 0, s.rat || 0]);
        data[10] = micro; data[11] = fill;
        this.write(data); this.w.preview_step(k, i);
      }
      // A replacement score may omit the tail of the previous pattern.
      for (let i = t.step.length; i < (before?.step.length ?? 0); i++) {
        const rest = new Uint8Array(12);
        if (k !== 3) rest[5] = 2;
        this.write(rest); this.w.preview_step(k, i);
      }
      if (!before || JSON.stringify(t.locks) !== JSON.stringify(before.locks)) {
        const data = new Uint8Array(24 * 4);
        t.locks.slice(0, 24).forEach((l, i) => data.set([l.step, l.param, l.value & 255, (l.value >> 8) & 255], i * 4));
        this.write(data); this.w.preview_locks(k, t.locks.length);
      }
      if (k < 3 && (changedSound || t.p[70] !== before.p[70] || JSON.stringify(t.fm6) !== JSON.stringify(before.fm6))) {
        this.write(t.fm6); this.w.preview_fm6(k);
      }
    });
    state.samples?.forEach((s, k) => { this.write(s); this.w.preview_sample(k); });
    state.kits?.forEach((kit, k) => { this.write(kit); this.w.preview_kit(k); });
    this.previous = state;
  }
  render(left, right) {
    for (let i = 0; i < left.length; i++) {
      if (this.position >= this.frames) {
        if (this.queued && this.w.preview_bar_edge())
          this.replace(this.queued.state, this.queued.version);
        this.w.preview_render(); this.position = 0;
      }
      left[i] = this.audio[this.position * 2]; right[i] = this.audio[this.position * 2 + 1];
      this.position++;
    }
  }
}

// Time the stereo render, not the audio clock (constant within a quantum).
// Report percentages of available audio time, not system-wide CPU usage.
export class RenderLoad {
  constructor(rate, coarse) {
    this.rate = rate;
    this.coarse = coarse;
    this.bucketFrames = 0;
    this.bucketElapsed = 0;
    this.frames = 0;
    this.elapsed = 0;
    this.peak = 0;
    this.overruns = 0;
  }
  record(frames, elapsed) {
    // Date.now can jump on wall-clock adjustments.
    if (frames === 0 || !Number.isFinite(elapsed) || elapsed < 0 || elapsed > 1000) return;
    const budget = frames * 1000 / this.rate;
    // With millisecond timestamps, 3 ms may still fit a 2.90 ms quantum.
    if (elapsed - (this.coarse ? 1 : 0) > budget) this.overruns++;

    // One clock tick would otherwise read as a 34% peak at 128 frames.
    // Group ~50 ms of audio for coarse clocks; use one quantum otherwise.
    this.bucketFrames += frames;
    this.bucketElapsed += elapsed;
    if (this.coarse && this.bucketFrames < this.rate / 20) return;
    const bucketBudget = this.bucketFrames * 1000 / this.rate;
    this.peak = Math.max(this.peak, 100 * this.bucketElapsed / bucketBudget);
    this.frames += this.bucketFrames;
    this.elapsed += this.bucketElapsed;
    this.bucketFrames = 0;
    this.bucketElapsed = 0;
    if (this.frames < this.rate / 4) return;

    const report = {
      average: 100 * this.elapsed / (this.frames * 1000 / this.rate),
      peak: this.peak,
      overruns: this.overruns,
      coarse: this.coarse,
    };
    this.frames = 0;
    this.elapsed = 0;
    this.peak = 0;
    return report;
  }
}

// Guard permits the exact same adapter to be tested with Node, without Web Audio.
if (typeof registerProcessor === 'function') {
  const highRes = globalThis.performance?.now?.bind(globalThis.performance);
  const now = highRes ?? globalThis.Date?.now;
  class SloopProcessor extends AudioWorkletProcessor {
    constructor(options) {
      super();
      this.dsp = new FirmwareAudio(options.processorOptions.module);
      this.load = options.processorOptions.monitorCpu && now ? new RenderLoad(sampleRate, !highRes) : null;
      this.meterFrames = 0;
      this.peak = 0;
      this.lastTransport = '';
      this.port.onmessage = ({ data }) => {
        try {
          if (data.type === 'state') this.dsp.sync(data.state, data.version);
          else if (data.type === 'replace') this.dsp.replace(data.state, data.version);
          else if (data.type === 'queue') {
            const discarded = this.dsp.queue(data.state, data.version);
            if (discarded != null) this.port.postMessage({ discarded });
          }
          else if (data.type === 'note') this.dsp.w.preview_note(data.track, data.note, data.on ? 1 : 0);
          else if (data.type === 'play') this.dsp.w.preview_play(data.on ? 1 : 0);
          else if (data.type === 'panic') this.dsp.w.preview_panic();
          else if (data.type === 'hit') this.dsp.w.preview_hit(data.kit, data.lane, data.velocity);
        } catch (error) { this.port.postMessage({ error: error.message }); }
      };
    }
    process(_inputs, outputs) {
      const version = this.dsp.version;
      const start = this.load ? now() : 0;
      this.dsp.render(outputs[0][0], outputs[0][1]);
      const cpu = this.load?.record(outputs[0][0].length, now() - start);
      for (const channel of outputs[0])
        for (let i = 0; i < channel.length; i++) this.peak = Math.max(this.peak, Math.abs(channel[i]));
      this.meterFrames += outputs[0][0].length;
      const message = {}, transport = this.dsp.transport(), signature = transport.positions.join(',');
      if (signature !== this.lastTransport) {
        this.lastTransport = signature;
        message.transport = transport;
      }
      if (this.meterFrames >= 4096) {
        message.peak = this.peak;
        this.meterFrames = 0; this.peak = 0;
      }
      if (cpu) message.cpu = cpu;
      if (version !== this.dsp.version) message.applied = this.dsp.version;
      if (message.applied || message.transport || message.peak != null || cpu) this.port.postMessage(message);
      return true;
    }
  }
  registerProcessor('sloop-preview', SloopProcessor);
}
