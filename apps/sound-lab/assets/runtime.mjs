// Lab-only A/B. A uses one original dry reference per part. B is ONE
// experimental instance. Both advance together, even when not monitored.
import {
  Renderer,
  presets,
  controls,
} from "@plaything/runtime/assets/renderer.mjs";

class Reference {
  constructor(modules, preset) {
    const id = presets.indexOf(preset);
    if (id < 0) throw new Error("Unknown dry preset");
    const module = id >= 2 ? modules.loom : modules.sloop;
    const { exports } = new WebAssembly.Instance(module);
    exports._initialize();
    exports.init(id);
    this.dsp = exports;
    this.memory = new Float32Array(exports.memory.buffer);
    this.control = controls[id];
    this.cursor = 64;
  }

  render(left, right) {
    for (let i = 0; i < left.length; ++i) {
      if (this.cursor === 64) {
        this.read = this.dsp.render() / Float32Array.BYTES_PER_ELEMENT;
        this.cursor = 0;
      }
      left[i] = this.memory[this.read++];
      right[i] = this.memory[this.read++];
      ++this.cursor;
    }
  }
}

class RuntimeComparison extends AudioWorkletProcessor {
  constructor({ processorOptions: { modules, parts } }) {
    super();
    if (sampleRate !== 44100) throw new Error("Runtime requires 44.1 kHz");
    this.modules = modules;
    this.runtime = new Renderer(modules.runtime);
    this.originals = [];
    this.taps = [null, null, null];
    parts.forEach((patch, part) => this.load(part, patch));
    this.port.onmessageerror = () =>
      this.fail("Could not receive runtime command");
    this.port.onmessage = ({ data }) => {
      if (this.failed) return;
      try {
        if (data.type === "stop") {
          this.stopped = true;
        } else if (data.type === "note") {
          for (let i = 0; i < 3; ++i) this.note(i, data.pitch, data.velocity);
        } else if (data.type === "load") {
          this.load(data.part, data.patch);
          for (const [pitch, velocity] of data.notes)
            this.note(data.part, pitch, velocity);
        } else if (data.type === "edit") {
          this.edit(data.part, data.value);
        } else if (data.type === "tempo") {
          this.send(data);
        }
      } catch (error) {
        this.fail(error.message);
      }
    };
    this.port.postMessage("ready");
  }

  fail(error) {
    this.failed = true;
    this.port.postMessage({ error });
  }

  // One port orders edits, replacements and releases. Read the generation
  // synchronously here rather than predicting a future handle on the UI thread.
  send(event) {
    const generation = this.runtime.generation(event.part);
    const result = this.runtime.apply({ ...event, generation });
    if (result !== "ok") throw new Error(`Runtime ${event.type}: ${result}`);
  }

  load(part, { preset, value }) {
    const original = new Reference(this.modules, preset);
    this.send({ type: "replace", part, preset });
    this.originals[part] = original;
    this.edit(part, value);
  }

  edit(part, value) {
    const { control, dsp } = this.originals[part];
    this.send({ type: control, part, value });
    dsp[control](value);
  }

  note(part, note, velocity) {
    const { dsp } = this.originals[part];
    this.send({ type: velocity ? "on" : "off", part, note, velocity });
    if (velocity) dsp.note_on(note, velocity);
    else dsp.note_off(note);
  }

  process(_inputs, outputs) {
    if (this.failed || this.stopped) return false;
    // A mix, A taps 1–3, B mix, B taps 1–3. Monitor gains are external.
    const left = outputs[0][0],
      right = outputs[0][1];
    left.fill(0);
    right.fill(0);
    for (let i = 0; i < 3; ++i) {
      const tap = outputs[1 + i];
      this.originals[i].render(tap[0], tap[1]);
      for (let n = 0; n < left.length; ++n) {
        left[n] += 0.25 * tap[0][n];
        right[n] += 0.25 * tap[1][n];
      }
      this.taps[i] = outputs[5 + i];
    }
    this.runtime.render(outputs[4][0], outputs[4][1], this.taps);
    return true;
  }
}

registerProcessor("lab-runtime", RuntimeComparison);
