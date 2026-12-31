// Internal bridge shared by the worklet and the offline dry-bus checks.
const block = 64;
const midi = (n) => Number.isInteger(n) && n >= 0 && n <= 127;

export class Renderer {
  #dsp;
  #memory;
  #read = 0;
  #remaining = 0;

  constructor(module) {
    const { exports } = new WebAssembly.Instance(module);
    exports._initialize();
    exports.init();
    this.#dsp = exports;
    this.#memory = new Float32Array(exports.memory.buffer);
  }

  apply(event) {
    switch (event?.type) {
      case "on":
        if (midi(event.note) && midi(event.velocity) && event.velocity > 0)
          this.#dsp.note_on(event.note, event.velocity);
        break;
      case "off":
        if (midi(event.note)) this.#dsp.note_off(event.note);
        break;
      case "cutoff":
        if (midi(event.value)) this.#dsp.cutoff(event.value);
        break;
      case "reset":
        this.#remaining = 0;
        this.#dsp.init();
        break;
    }
  }

  render(left, right) {
    for (let i = 0; i < left.length; ++i) {
      if (this.#remaining === 0) {
        this.#read = this.#dsp.render() / Float32Array.BYTES_PER_ELEMENT;
        this.#remaining = block;
      }
      left[i] = this.#memory[this.#read++];
      right[i] = this.#memory[this.#read++];
      --this.#remaining;
    }
  }
}
