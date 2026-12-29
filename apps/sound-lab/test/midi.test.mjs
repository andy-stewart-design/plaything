import { test } from "node:test";
import assert from "node:assert/strict";
import { connectMidi } from "../src/midi.ts";

test("unavailable MIDI reports a useful error", async () => {
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {},
  });
  await assert.rejects(
    connectMidi(
      () => {},
      () => {},
      () => {},
    ),
    /unavailable/i,
  );
});

test("input notes, sustain, hotplug and close", async () => {
  const input = {
    id: "one",
    name: "Keyboard",
    state: "connected",
    onmidimessage: null,
  };
  const access = { inputs: new Map([[input.id, input]]), onstatechange: null };
  let requested = 0;
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      requestMIDIAccess: async (...args) => {
        requested++;
        assert.equal(args.length, 0);
        return access;
      },
    },
  });
  const presses = [],
    releases = [],
    names = [];
  assert.equal(requested, 0);
  const session = await connectMidi(
    (...args) => presses.push(args),
    (id) => releases.push(id),
    (list) => names.push(list),
  );
  assert.deepEqual(names, [["Keyboard"]]);
  const send = (...data) => input.onmidimessage({ data });
  send(0x90, 60, 100);
  send(0xb0, 64, 127);
  send(0x90, 60, 0);
  assert.equal(releases.length, 0);
  send(0xb0, 64, 0);
  assert.deepEqual(releases, [presses[0][0]]);
  assert.deepEqual(presses[0].slice(1), [60, 100]);
  assert.match(presses[0][0], /^midi:/);
  send(0x91, 60, 90);
  send(0xb1, 123, 0);
  assert.equal(releases[1], presses[1][0]);
  send(0x90, 61, 80);
  access.inputs.clear();
  access.onstatechange();
  assert.equal(releases[2], presses[2][0]);
  assert.deepEqual(names.at(-1), []);
  access.inputs.set(input.id, input);
  access.onstatechange();
  send(0x80, 61, 0);
  send(0x90, 62, 80);
  session.close();
  session.close();
  assert.equal(releases[3], presses[3][0]);
  assert.equal(input.onmidimessage, null);
});

test("permission errors are explained", async () => {
  Object.defineProperty(globalThis, "navigator", {
    configurable: true,
    value: {
      requestMIDIAccess: async () => {
        throw new Error("denied");
      },
    },
  });
  await assert.rejects(
    connectMidi(
      () => {},
      () => {},
      () => {},
    ),
    /permissions.*denied/i,
  );
});
