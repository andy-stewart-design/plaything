// Lab only. Each slot has its own instance, but both share the browser clock.
// Use the packaged SLOOP renderer so the lab can switch *after* its limiter.
import { Renderer } from "../../../packages/instrument/assets/worklet.mjs";

import { sloopEditor } from "./sloop-edit.mjs";

class Audition extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    this.started = false;
    this.stopped = false;
    // Supply compiled modules at construction. MessagePort cloning of a WASM
    // module can fail in AudioWorkletGlobalScope; live commands carry IDs only.
    this.modules = processorOptions.modules;
    this.load(processorOptions);
    this.port.onmessageerror = () => {
      this.stopped = true;
      this.port.postMessage({ error: "Could not receive audio command" });
    };
    this.port.onmessage = ({ data }) => {
      if (this.stopped) return;
      try {
        if (data.type === "stop") this.stopped = true;
        else if (data.type === "phrase") {
          // Initialize now, but don't advance either fresh DSP until the
          // shared audio-clock boundary (even if this message arrived first).
          this.load(data);
          this.run = data;
          this.cursor = 0;
          this.resume = false;
          this.nextFrame = data.start;
        } else if (data.type === "reset") {
          if (!data.keepPhrase) this.run = null;
          this.load(data);
          this.resume = Boolean(this.run);
        } else if (data.type === "edit") this.edit(data.changes);
        else if (data.type === "note") this.note(data.pitch, data.velocity);
      } catch (error) {
        this.stopped = true;
        this.port.postMessage({ error: error.message });
      }
    };
  }

  load({ source = this.source, preset, changes = [] }) {
    this.source = source;
    const module = this.modules[source];
    this.events = 0;
    if (source === "sloop") {
      this.memory = null;
      this.dsp = new Renderer(module, sampleRate, 1);
      this.dsp.send(["preset", 0, preset]);
      this.setControl = sloopEditor(this.dsp);
    } else {
      const { exports } = new WebAssembly.Instance(module);
      if (!exports.init(preset))
        throw new Error("Unsupported reference preset");
      this.dsp = exports;
      this.memory = new Float32Array(exports.memory.buffer);
      this.setControl = exports.edit;
    }
    this.edit(changes);
  }

  edit(changes) {
    for (const [id, value] of changes) this.setControl(id, value);
  }

  note(pitch, velocity) {
    if (this.source === "sloop") {
      this.dsp.send(["note", 0, pitch, velocity]);
      return;
    }
    // Fail closed rather than silently losing a key-up to PEAK's finite ring.
    if (this.source === "peak" && ++this.events > 64)
      throw new Error("Too many note events in one audio block");
    if (velocity) this.dsp.note_on(pitch, velocity);
    else this.dsp.note_off(pitch);
  }

  // Runs before rendering. Progress messages are observations, never clocks.
  advance(frame) {
    const run = this.run;
    const { plan, id, report } = run;
    let position = frame - run.start;
    if (position < 0) return false;
    // Never leave a gate hanging (or silently shift one slot) if a message
    // arrived late or a quantum was skipped.
    if (frame !== this.nextFrame) {
      this.stopped = true;
      this.port.postMessage({ error: "Missed a shared phrase boundary" });
      return false;
    }
    this.nextFrame += 128;
    // A replacement can land halfway through LOOM's block. Wait one quantum
    // on that slot only, then join the current gates at their original levels.
    if (this.resume && position % 256 !== 0) return false;
    if (this.resume) {
      for (const n of plan.notes)
        if (n.start < position && n.end > position)
          this.note(n.pitch, n.velocity);
    }
    const event = plan.events[this.cursor]?.frame === position;
    this.dispatch(position);
    this.resume = false;
    if (position === plan.frames) {
      if (!run.loop) {
        this.run = null;
        if (report) this.port.postMessage({ id, done: true });
        return true;
      }
      // A zero-tail loop releases the old gates before the next attacks.
      run.start = frame;
      this.cursor = 0;
      position = 0;
      this.dispatch(0);
    }
    if (report && (event || position % 2048 === 0))
      this.port.postMessage({ id, position });
    return true;
  }

  dispatch(position) {
    const events = this.run.plan.events;
    while (
      this.cursor < events.length &&
      events[this.cursor].frame === position
    ) {
      const { pitch, velocity } = events[this.cursor++];
      if (!this.resume || velocity) this.note(pitch, velocity);
    }
  }

  process(_inputs, [[left, right]]) {
    if (this.stopped) return false;
    if (left.length !== 128 || sampleRate !== 44100)
      throw new Error("Unexpected audio format");
    if (this.run && !this.advance(currentFrame)) {
      left.fill(0);
      right.fill(0);
      return !this.stopped;
    }
    if (this.source === "sloop") this.dsp.render(left, right);
    else {
      const start = this.dsp.render() >>> 2;
      this.events = 0;
      for (let i = 0; i < left.length; ++i) {
        left[i] = this.memory[start + 2 * i];
        right[i] = this.memory[start + 2 * i + 1];
      }
    }
    if (!this.started) {
      this.port.postMessage("ready");
      this.started = true;
    }
    return true;
  }
}

registerProcessor("lab-reference", Audition);
