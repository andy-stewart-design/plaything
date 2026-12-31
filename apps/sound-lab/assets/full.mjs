import { Renderer } from "../../../packages/instrument/assets/worklet.mjs";
import factory from "../../../packages/instrument/assets/factory.json" with { type: "json" };

const presets = new Map(
  factory.engines.flatMap((engine) =>
    engine.presets
      .filter((preset) => [10, 13, 194].includes(preset.id))
      .map((preset) => [preset.id, preset]),
  ),
);
const integer = (value, min, max) =>
  Number.isInteger(value) && value >= min && value <= max;

class FullComparison extends AudioWorkletProcessor {
  constructor({ processorOptions: options }) {
    super();
    this.failed = false;
    this.cursor = 64;
    this.frame = 0;
    try {
      if (sampleRate !== 44100) throw new Error("Full requires 44.1 kHz");
      const preset = presets.get(options.preset);
      if (
        !preset ||
        !integer(options.bpm, 40, 240) ||
        (options.cutoff !== undefined && !integer(options.cutoff, 0, 127)) ||
        (options.delay !== undefined && !integer(options.delay, 0, 127))
      )
        throw new Error("Invalid Full options");
      this.bpm = options.bpm;
      this.sends = [...preset.sends];
      this.reference = new Renderer(options.modules.sloop, 44100, 1);
      this.reference.send(["preset", 0, options.preset]);
      this.reference.send(["tempo", this.bpm]);
      this.runtime = new WebAssembly.Instance(options.modules.runtime).exports;
      this.runtime._initialize();
      if (this.runtime.full_init(options.preset) !== 1)
        throw new Error("Unsupported Full preset");
      this.memory = new Float32Array(this.runtime.memory.buffer);
      if (options.cutoff !== undefined)
        this.command({ type: "cutoff", value: options.cutoff });
      if (options.delay !== undefined)
        this.command({ type: "delay", value: options.delay });
      this.port.onmessageerror = () =>
        this.fail("Could not receive Full command");
      this.port.onmessage = ({ data }) => {
        if (this.failed) return;
        try {
          this.command(data);
        } catch (error) {
          this.fail(error.message);
        }
      };
      this.port.postMessage("ready");
    } catch (error) {
      this.fail(error.message);
    }
  }

  fail(error) {
    if (this.failed) return;
    this.failed = true;
    this.runtime?.full_panic();
    this.port.postMessage({ error });
  }

  command(data) {
    if (!data || typeof data !== "object")
      throw new Error("Invalid Full command");
    switch (data.type) {
      case "note":
        if (!integer(data.pitch, 0, 127) || !integer(data.velocity, 0, 127))
          throw new Error("Invalid note");
        this.reference.send(["note", 0, data.pitch, data.velocity]);
        if (data.velocity) this.runtime.note_on(0, data.pitch, data.velocity);
        else this.runtime.note_off(0, data.pitch);
        break;
      case "tempo":
        if (!integer(data.bpm, 40, 240)) throw new Error("Invalid tempo");
        this.reference.send(["tempo", data.bpm]);
        this.bpm = data.bpm;
        break;
      case "cutoff":
        if (!integer(data.value, 0, 127)) throw new Error("Invalid cutoff");
        this.reference.send(["param", 0, 4, data.value]);
        this.runtime.cutoff(0, data.value);
        break;
      case "delay": {
        if (!integer(data.value, 0, 127)) throw new Error("Invalid delay");
        const sends = [this.sends[0], data.value, this.sends[2]];
        this.reference.send(["sends", 0, sends]);
        if (this.runtime.full_sends(...sends) !== 1)
          throw new Error("Full sends failed");
        this.sends = sends;
        break;
      }
      case "panic":
      case "stop":
        this.fail("Full stopped; create a fresh node to restart");
        break;
      default:
        throw new Error("Unknown Full command");
    }
  }

  process(_inputs, outputs) {
    const a = outputs[0],
      b = outputs[1];
    try {
      if (this.failed) throw new Error("Full stopped");
      if (
        !a?.[0] ||
        !a[1] ||
        !b?.[0] ||
        !b[1] ||
        a[0].length !== a[1].length ||
        a[0].length !== b[0].length ||
        a[0].length !== b[1].length
      )
        throw new Error("Unexpected audio format");
      this.reference.render(a[0], a[1]);
      for (let i = 0; i < b[0].length; ++i) {
        if (this.cursor === 64) {
          this.read = this.runtime.full_render(this.frame, this.bpm) >>> 2;
          this.frame += 64;
          this.cursor = 0;
        }
        b[0][i] = this.memory[this.read++];
        b[1][i] = this.memory[this.read++];
        ++this.cursor;
      }
      return true;
    } catch (error) {
      for (const output of outputs)
        for (const channel of output) channel.fill(0);
      this.fail(error.message);
      return false;
    }
  }
}

registerProcessor("lab-full", FullComparison);
