# 007 — Use Web MIDI for device access and SLOOP for musical events

**Status:** Proposed · [Architecture](../architecture.md)

## Problem

We want to play SLOOP from a MIDI keyboard and drive external instruments from Plaything’s sequencer. The hardware firmware already processes incoming MIDI and generates outgoing events. The [browser preview](../../vendor/sloop-fm1/firmware/host/preview.c) does not connect those paths to browser devices. Its direct synth note input currently uses a fixed velocity of 100.

## Proposal

Keep MIDI optional. Internal playback must work without a connected device, browser support or permission to access MIDI ports.

| Layer              | Responsibility                                                                                                                                      |
| ------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| Web MIDI adapter   | Request access on demand in a secure context, discover ports, handle connection changes and send or receive messages.                               |
| Plaything          | Bind ports and channels to tracks, configure controller mappings and choose internal, external or combined output.                                  |
| `@plaything/sloop` | Expose musical input and timestamped output through the [instrument API](003-typescript-api-boundary.md), without accepting browser device objects. |
| SLOOP firmware     | Process performance input and generate the notes actually played by the sequencer and arpeggiator.                                                  |

**Input first.** Route note-on and note-off to a chosen track, preserving velocity. Extend the preview bridge to reuse firmware handling for pitch bend and sustain rather than reimplementing those behaviors in each caller.

**Output next.** Capture generated note events at the firmware’s `midi_out_event` boundary in a bounded queue. Timestamp them in audio frames and pass them through the worklet to the browser. The adapter would translate frame times to Web MIDI timestamps, accounting for audio output latency. Keep raw input echo off by default to avoid feedback loops.

## Alternatives and tradeoffs

- **Infer notes from playhead updates.** A step index cannot tell us which arpeggiator notes or ratchet hits fired, or when to release them. [Transport reports are observational](004-sequencer-architecture.md).
- **Schedule a second copy of the pattern in TypeScript.** This allows lookahead, but duplicates native playback rules and risks audible divergence. Prefer the firmware’s events for tracks it sequences.
- **Bind devices directly in Fluid.** That would tie a [composition](005-fluid-and-intermediate-representation.md) to one browser’s connected hardware. Keep device bindings separate from musical intent.

Timestamps preserve intended timing but cannot make a late event arrive earlier. Measure alignment with external hardware before promising tight sync. Track outstanding notes by destination so stop, panic, routing changes, disconnects and queue overflow have explicit recovery behavior.

## Open questions and reasons to revisit

- Does the audio output buffer provide enough lead time for external devices? If not, revisit lookahead or latency compensation.
- Should external-only parts use existing SLOOP tracks or independent MIDI tracks?
- Which controller changes should update the TypeScript state visible to editors?

Treat MIDI clock and transport synchronization as a separate decision. The browser preview currently uses its internal clock; supporting note input and output does not require changing who keeps musical time.
