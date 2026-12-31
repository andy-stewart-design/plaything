// Internal bridge shared by the worklet and the offline dry-bus checks.
const block = 64;
export const presets = ["TRAP PLUCK", "WARM PAD", "rayon", "dusty pad"];
export const controls = ["cutoff", "cutoff", "brightness", "width"];
const midi = (n) => Number.isInteger(n) && n >= 0 && n <= 127;
const validControl = (e, preset) =>
  (e.type === "on" && midi(e.note) && midi(e.velocity) && e.velocity > 0) ||
  (e.type === "off" && midi(e.note)) ||
  (e.type === (typeof preset === "object" ? "cutoff" : controls[preset]) &&
    midi(e.value));

export class Renderer {
  #dsp;
  #memory;
  #taps;
  #read = 0;
  #cursor = block;
  #nextFrame = 0;
  #bpm = 120;
  // Initial assignments in the three native slots, not a slot per preset.
  #slots = [0, 1, 2];
  #generations = this.#slots.map(() => 1);
  // One busy part can't take the other part's release capacity.
  #queues = this.#slots.map(() => ({
    events: Array.from({ length: 128 }),
    count: 0,
  }));

  constructor(module) {
    const { exports } = new WebAssembly.Instance(module);
    exports._initialize();
    this.#dsp = exports;
    this.#memory = new Float32Array(exports.memory.buffer);
    this.#taps = this.#slots.map((id, part) => {
      if (!exports.load(part, id))
        throw new Error("Runtime slot layout mismatch");
      return new Float32Array(
        exports.memory.buffer,
        exports.tap(part),
        2 * block,
      );
    });
  }

  get nextFrame() {
    return this.#nextFrame;
  }

  generation(part) {
    if (Number.isInteger(part)) return this.#generations[part];
  }

  // Lifecycle changes apply at the next unrendered block. Do not discard a
  // partial output block: it also contains the other part's audio.
  #load(part, id) {
    const loaded =
      typeof id === "object"
        ? this.#dsp.load_analog(part, id.preset)
        : this.#dsp.load(part, id);
    if (!loaded) return "invalid";
    this.#slots[part] = id;
    ++this.#generations[part];
    const queue = this.#queues[part];
    queue.events.fill(undefined, 0, queue.count);
    queue.count = 0;
    return "ok";
  }

  apply(event) {
    if (event?.type === "tempo") {
      if (
        event.frame !== undefined ||
        !Number.isFinite(event.bpm) ||
        event.bpm < 40 ||
        event.bpm > 240
      )
        return "invalid";
      this.#bpm = event.bpm;
      return "ok";
    }
    const part = event?.part;
    if (!Number.isInteger(part) || part < 0 || part >= this.#slots.length)
      return "invalid";
    if (event.generation !== this.#generations[part]) return "stale";
    if (event.type === "replace" && event.frame === undefined) {
      if (event.engine !== undefined) {
        if (
          event.engine !== "analog" ||
          !Number.isInteger(event.preset) ||
          event.preset < 0 ||
          event.preset > 0xffffffff
        )
          return "invalid";
        return this.#load(part, { preset: event.preset });
      }
      const id = presets.indexOf(event.preset);
      return id < 0 ? "invalid" : this.#load(part, id);
    }
    if (this.#slots[part] < 0) return "retired";
    if (event.type === "retire" && event.frame === undefined)
      return this.#load(part, -1);
    if (event.type === "reset" && event.frame === undefined)
      return this.#load(part, this.#slots[part]);

    const frame = event.frame === undefined ? this.#nextFrame : event.frame;
    if (
      !validControl(event, this.#slots[part]) ||
      !Number.isSafeInteger(frame) ||
      frame < 0
    )
      return "invalid";
    const queue = this.#queues[part];
    const events = queue.events;
    if (queue.count === events.length) {
      if (event.type !== "off") return "full";
      // Don't leave a held voice (or a future on) without its matching off.
      this.#load(part, this.#slots[part]);
      return "overflow-reset";
    }

    // Reverse chronological order; pop from the end, FIFO at equal boundaries.
    const due = Math.max(this.#nextFrame, Math.ceil(frame / block) * block);
    let i = queue.count++;
    while (i > 0 && events[i - 1].due <= due) {
      events[i] = events[i - 1];
      --i;
    }
    const { type, note, velocity, value } = event;
    events[i] = { due, type, note, velocity, value };
    return "ok";
  }

  #refill() {
    for (let part = 0; part < this.#queues.length; ++part) {
      const queue = this.#queues[part];
      const events = queue.events;
      while (queue.count && events[queue.count - 1].due <= this.#nextFrame) {
        const e = events[--queue.count];
        events[queue.count] = undefined;
        if (e.type === "on") this.#dsp.note_on(part, e.note, e.velocity);
        else if (e.type === "off") this.#dsp.note_off(part, e.note);
        else this.#dsp[e.type](part, e.value);
      }
    }
    this.#read =
      this.#dsp.render(this.#nextFrame, this.#bpm) /
      Float32Array.BYTES_PER_ELEMENT;
    this.#nextFrame += block;
    this.#cursor = 0;
  }

  render(left, right, taps) {
    for (let i = 0; i < left.length; ++i) {
      if (this.#cursor === block) this.#refill();
      left[i] = this.#memory[this.#read++];
      right[i] = this.#memory[this.#read++];
      if (taps) {
        for (let part = 0; part < this.#taps.length; ++part) {
          taps[part][0][i] = this.#taps[part][2 * this.#cursor];
          taps[part][1][i] = this.#taps[part][2 * this.#cursor + 1];
        }
      }
      ++this.#cursor;
    }
  }
}
