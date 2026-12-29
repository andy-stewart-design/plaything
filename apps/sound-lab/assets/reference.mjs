// Sound Lab only. Both reference hosts render one stereo quantum at 44.1 kHz.
class Reference extends AudioWorkletProcessor {
  constructor({ processorOptions: { module, preset, source } }) {
    super();
    this.module = module;
    this.peak = source === "peak";
    this.started = false;
    this.stopped = false;
    this.port.onmessage = ({ data }) => {
      try {
        if (data.type === "stop") this.stopped = true;
        else if (data.type === "reset") this.load(data.preset);
        else if (data.type === "note") {
          // PEAK's event ring is finite. Fail closed rather than dropping a key-up.
          if (this.peak && ++this.events > 64)
            throw new Error("Too many note events in one audio block");
          if (data.velocity) this.dsp.note_on(data.pitch, data.velocity);
          else this.dsp.note_off(data.pitch);
        }
      } catch (error) {
        this.stopped = true;
        this.port.postMessage({ error: error.message });
      }
    };
    this.load(preset);
  }

  load(preset) {
    // Reset the entire instrument, including held keys, phase and shared tails.
    const { exports } = new WebAssembly.Instance(this.module);
    if (!exports.init(preset)) throw new Error("Unsupported reference preset");
    this.dsp = exports;
    this.memory = new Float32Array(exports.memory.buffer);
    this.events = 0;
  }

  process(_inputs, [[left, right]]) {
    if (this.stopped) return false;
    if (left.length !== 128 || sampleRate !== 44100)
      throw new Error("Unexpected audio format");
    const start = this.dsp.render() >>> 2;
    this.events = 0;
    for (let i = 0; i < left.length; ++i) {
      left[i] = this.memory[start + 2 * i];
      right[i] = this.memory[start + 2 * i + 1];
    }
    if (!this.started) {
      this.port.postMessage("ready");
      this.started = true;
    }
    return true;
  }
}

registerProcessor("lab-reference", Reference);
