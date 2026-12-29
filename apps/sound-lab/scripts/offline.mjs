// Minimal AudioWorkletGlobalScope for Node tests and calibration, not playback.
import { readFileSync } from "node:fs";

let Processor;
globalThis.sampleRate = 44100;
globalThis.AudioWorkletProcessor = class {
  messages = [];
  port = { postMessage: (message) => this.messages.push(message) };
};
globalThis.registerProcessor = (name, Type) => {
  if (name === "lab-reference") Processor = Type;
};
await import("../assets/reference.mjs");

const compile = (path) =>
  new WebAssembly.Module(readFileSync(new URL(path, import.meta.url)));
export const modules = {
  sloop: compile("../../../packages/instrument/assets/sloop3.wasm"),
  loom: compile("../assets/loom.wasm"),
  peak: compile("../assets/peak.wasm"),
};
export function offline(source, preset) {
  return new Processor({
    processorOptions: { source, modules, preset },
  });
}
