# 003 — Keep the instrument API imperative and framework-independent

**Status:** Accepted · [Architecture](../architecture.md)

## Decision

[`@plaything/sloop`](../../packages/sloop/README.md) owns the browser audio lifecycle, instrument and pattern state, validation, and communication with the worklet. Callers tell it what to change and can read back the result.

```ts
const bass = sloop.track(1);
bass.engine("analog");
bass.preset("Acid 303");
bass.step(0).note(36, { slide: true });
bass.step(1).note(43);
sloop.play();
```

The API knows about SLOOP. It does not know about editor selection, visual components, Fluid expressions or how a composition was generated.

## Why

Both demos need the same instrument. A future composition runtime should be able to use it too. Putting worklet messages directly in each caller would duplicate firmware-specific knowledge, such as how MIDI drum notes map to lanes. Putting application state in the package would make the audio runtime depend on a particular editor.

## Consequences

- The [public API](../../packages/sloop/src/index.ts) owns editable state. The audio thread owns actual playback. The [preview adapter](../../packages/sloop/src/preview.ts) translates between musical values and firmware fields.
- Reads reflect edits immediately. Synchronous edits can share a worklet snapshot, flushed before playback or live audition. This batching does not schedule changes for a future bar.
- Callers observe edits, transport and optional DSP load separately. The [sequencer session](../../apps/sloop-sequencer/src/session.ts) shows how to keep playhead updates independent of pattern editing.

## Revisit when

Multiple callers need the same higher-level operation. If it describes the instrument, consider adding it here. If it describes how to generate music, keep it in the [composition layer](005-fluid-and-intermediate-representation.md).
