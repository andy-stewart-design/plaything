import { Renderer } from "./renderer.mjs";

class RuntimeProcessor extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    if (sampleRate !== 44100) throw new Error("Runtime requires 44.1 kHz");
    this.renderer = new Renderer(processorOptions.module);
    this.port.onmessage = ({ data }) => this.renderer.apply(data);
  }

  process(_inputs, outputs) {
    this.renderer.render(outputs[0][0], outputs[0][1]);
    return true;
  }
}

registerProcessor("plaything-runtime", RuntimeProcessor);
