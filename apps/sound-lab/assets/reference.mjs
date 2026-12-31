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
    this.bpm = 120;
    this.tempo(processorOptions.bpm ?? 120);
    this.load(processorOptions);
    this.port.onmessageerror = () => {
      this.stopped = true;
      this.port.postMessage({ error: "Could not receive audio command" });
    };
    this.port.onmessage = ({ data }) => {
      if (this.stopped) return;
      try {
        if (data.type === "stop") this.stopped = true;
        else if (data.type === "reset") this.load(data);
        else if (data.type === "tempo") this.tempo(data.bpm);
        else if (data.type === "edit") this.edit(data.changes);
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
    this.tempo(this.bpm);
  }

  tempo(bpm) {
    if (!Number.isInteger(bpm) || bpm < 40 || bpm > 240) return;
    this.bpm = bpm;
    if (this.source === "sloop") this.dsp.send(["tempo", bpm]);
    else if (this.source === "loom" || this.source === "peak")
      this.dsp.tempo(bpm);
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

  process(_inputs, [[left, right]]) {
    if (this.stopped) return false;
    if (left.length !== 128 || sampleRate !== 44100)
      throw new Error("Unexpected audio format");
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
