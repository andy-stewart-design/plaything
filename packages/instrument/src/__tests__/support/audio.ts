import { readFile } from "node:fs/promises";
import type { TestContext } from "node:test";

export function mockAudio(
  t: TestContext,
  failure?: "resume" | "addModule" | "fetch" | "compile" | "node",
) {
  const calls: string[] = [];
  const commands: unknown[] = [];
  const modules: string[] = [];
  const fetched: string[] = [];
  const contexts: Context[] = [];
  let connected: (node: Worklet) => void = () => {};
  const worklet = new Promise<Worklet>((resolve) => {
    connected = resolve;
  });
  class Context {
    sampleRate = 44100;
    destination = {};
    audioWorklet = {
      async addModule(url: string) {
        modules.push(url);
        if (failure === "addModule") throw new Error("module failed");
      },
    };

    options: AudioContextOptions;

    constructor(options: AudioContextOptions) {
      this.options = options;
      contexts.push(this);
    }

    async resume() {
      calls.push("resume");
      if (failure === "resume") throw new Error("resume failed");
    }

    async close() {
      calls.push("close context");
    }
  }

  class Worklet {
    onprocessorerror: (() => void) | null = null;
    port = {
      onmessage: null as ((message: { data: unknown }) => void) | null,
      onmessageerror: null as (() => void) | null,
      close: () => calls.push("close port"),
      postMessage: (command: unknown) =>
        commands.push(structuredClone(command)),
    };
    destination: object | undefined;

    context: Context;
    name: string;
    options: AudioWorkletNodeOptions;

    constructor(
      context: Context,
      name: string,
      options: AudioWorkletNodeOptions,
    ) {
      this.context = context;
      this.name = name;
      this.options = options;
      if (failure === "node") throw new Error("node failed");
    }

    connect(destination: object) {
      this.destination = destination;
      connected(this);
    }

    disconnect() {
      calls.push("disconnect");
    }

    emit(data: unknown) {
      this.port.onmessage?.({ data });
    }
  }

  // Missing in Node; adding properties directly also works when node:test's mock
  // methods cannot replace an absent global.
  for (const [key, value] of Object.entries({
    ErrorEvent: class extends Event {
      message: string;
      constructor(type: string, { message }: ErrorEventInit) {
        super(type);
        this.message = message ?? "";
      }
    },
    AudioContext: Context,
    AudioWorkletNode: Worklet,
  })) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { configurable: true, value });
    t.after(() => {
      if (original) Object.defineProperty(globalThis, key, original);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
  t.mock.method(globalThis, "fetch", async (input: URL) => {
    fetched.push(input.href);
    if (failure === "fetch") return new Response(null, { status: 404 });
    // Compile the actual asset selected by the public entry point. Only
    // the browser connection is mocked, not the module sent to the node.
    return new Response(
      failure === "compile" ? "invalid" : await readFile(input),
    );
  });
  return { calls, commands, modules, fetched, contexts, worklet };
}
