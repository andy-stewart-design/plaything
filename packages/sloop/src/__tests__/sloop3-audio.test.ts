import assert from "node:assert/strict";
import test from "node:test";
import { connect, type Report } from "../sloop3/audio.ts";
import { mockAudio } from "./support/audio.ts";

const cpu = { average: 10, peak: 12, overruns: 1, coarse: true };
const meters = {
  voices: 2,
  left: { peak: -8, hold: -6 },
  right: { peak: -5, hold: -4 },
  reduction: 1,
  momentary: -18,
  shortTerm: -Infinity,
  integrated: -16,
  truePeak: -3,
};

const ignore = () => {};

test("resumes immediately, waits for ready, sends commands and normalizes reports", async (t) => {
  const browser = mockAudio(t);
  const reports: Report[] = [];
  const errors: string[] = [];
  const pending = connect(
    0.5,
    (report) => reports.push(report),
    (error) => errors.push(error),
  );
  assert.deepEqual(browser.calls, ["resume"]);
  assert.deepEqual(browser.contexts[0]?.options, { sampleRate: 44100 });

  const node = await browser.worklet;
  assert.match(browser.modules[0] ?? "", /\/sloop3\/worklet\.mjs$/);
  assert.match(browser.fetched[0] ?? "", /\/sloop3\/sloop3\.wasm$/);
  assert.equal(node.name, "sloop3");
  assert.equal(node.destination, node.context.destination);
  assert.equal(node.options.numberOfInputs, 0);
  assert.equal(node.options.numberOfOutputs, 1);
  assert.deepEqual(node.options.outputChannelCount, [2]);
  assert.equal(node.options.processorOptions.master, 0.5);
  assert(node.options.processorOptions.module instanceof WebAssembly.Module);

  const positions = [0, 1, 2, -1, -1, -1, -1, 7];
  node.emit({ positions });
  assert.equal(await Promise.race([pending, "pending"]), "pending");
  assert.deepEqual(reports, []);
  node.emit("ready");
  const audio = await pending;
  audio.send(["batch", [["tempo", 120]]]);
  assert.deepEqual(browser.commands, [["batch", [["tempo", 120]]]]);
  node.emit({ positions, generation: 4 });
  node.emit({ ...cpu, ...meters });
  assert.deepEqual(reports, [
    { positions, generation: 4 },
    { cpu, meters },
  ]);

  node.onprocessorerror?.();
  node.port.onmessageerror?.();
  assert.match(errors[0] ?? "", /processor/);
  assert.match(errors[1] ?? "", /report/);

  await Promise.all([audio.dispose(), audio.dispose()]);
  assert.deepEqual(browser.calls, [
    "resume",
    "close port",
    "disconnect",
    "close context",
  ]);
  assert.equal(node.port.onmessage, null);
  assert.equal(node.port.onmessageerror, null);
  assert.equal(node.onprocessorerror, null);
  audio.send(["panic"]);
  assert.equal(browser.commands.length, 1);
});

for (const [stage, error] of [
  ["resume", /resume failed/],
  ["addModule", /module failed/],
  ["fetch", /WASM.*404/],
  ["compile", WebAssembly.CompileError],
  ["node", /node failed/],
] as const) {
  test(`closes the owned context when startup fails at ${stage}`, async (t) => {
    const browser = mockAudio(t, stage);
    await assert.rejects(connect(1, ignore, assert.fail), error);
    assert.deepEqual(browser.calls, ["resume", "close context"]);
  });
}

for (const event of ["processorerror", "messageerror"] as const) {
  test(`rejects on ${event} before ready and releases the worklet`, async (t) => {
    const browser = mockAudio(t);
    const pending = connect(1, ignore, assert.fail);
    const rejection = assert.rejects(pending, /SLOOP 3 audio/);
    const node = await browser.worklet;
    if (event === "processorerror") node.onprocessorerror?.();
    else node.port.onmessageerror?.();
    await rejection;
    assert.deepEqual(browser.calls, [
      "resume",
      "close port",
      "disconnect",
      "close context",
    ]);
    assert.equal(node.port.onmessage, null);
    assert.equal(node.port.onmessageerror, null);
    assert.equal(node.onprocessorerror, null);
  });
}
