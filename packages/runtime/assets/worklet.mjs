import { Renderer } from "./renderer.mjs";

class RuntimeProcessor extends AudioWorkletProcessor {
  constructor({ processorOptions }) {
    super();
    if (sampleRate !== 44100) throw new Error("Runtime requires 44.1 kHz");
    this.renderer = new Renderer(processorOptions.module);
    this.port.onmessage = ({ data }) => {
      const status = this.renderer.apply(data);
      const part = data?.part;
      if (
        status !== "ok" ||
        ["reset", "retire", "replace"].includes(data?.type)
      ) {
        this.port.postMessage({
          status,
          part,
          generation:
            part === 0 || part === 1
              ? this.renderer.generation(part)
              : undefined,
          frame: this.renderer.nextFrame,
        });
      }
    };
  }

  process(_inputs, outputs) {
    this.renderer.render(outputs[0][0], outputs[0][1]);
    return true;
  }
}

registerProcessor("plaything-runtime", RuntimeProcessor);
