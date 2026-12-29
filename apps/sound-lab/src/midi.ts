/** Optional, input-only Web MIDI session. Call only in response to user action. */
export async function connectMidi(
  press: (id: string, pitch: number, velocity: number) => void,
  release: (id: string) => void,
  changed: (names: string[]) => void,
) {
  if (typeof navigator === "undefined" || !navigator.requestMIDIAccess) {
    throw new Error(
      "Web MIDI is unavailable. Use a supported browser in a secure context.",
    );
  }

  let access: MIDIAccess;
  try {
    access = await navigator.requestMIDIAccess();
  } catch (error) {
    throw new Error(
      `Could not access MIDI inputs. Check your browser permissions. ${error instanceof Error ? error.message : ""}`.trim(),
    );
  }

  const inputs = new Map<string, MIDIInput>();
  const notes = new Map<
    string,
    { device: string; channel: number; held: boolean }
  >();
  const pedals = new Set<string>();
  let closed = false;
  const channelKey = (device: string, channel: number) =>
    JSON.stringify([device, channel]);
  const noteKey = (device: string, channel: number, pitch: number) =>
    `midi:${JSON.stringify([device, channel, pitch])}`;
  const releaseWhere = (
    matches: (note: {
      device: string;
      channel: number;
      held: boolean;
    }) => boolean,
  ) => {
    for (const [id, note] of notes) {
      if (matches(note)) {
        notes.delete(id);
        release(id);
      }
    }
  };
  const listen = (input: MIDIInput) => {
    input.onmidimessage = (event) => {
      const data = event.data;
      if (closed || !data || data.length < 3) return;
      const [status, pitch, velocity] = data;
      if (status === undefined || pitch === undefined || velocity === undefined)
        return;
      const channel = status & 15;
      const command = status & 0xf0;
      const key = channelKey(input.id, channel);
      const id = noteKey(input.id, channel, pitch);
      if (command === 0x90 && velocity > 0) {
        if (notes.has(id)) release(id);
        notes.set(id, { device: input.id, channel, held: true });
        press(id, pitch, velocity);
      } else if (command === 0x80 || command === 0x90) {
        const note = notes.get(id);
        if (!note) return;
        if (pedals.has(key)) note.held = false;
        else {
          notes.delete(id);
          release(id);
        }
      } else if (command === 0xb0 && pitch === 64) {
        if (velocity >= 64) pedals.add(key);
        else {
          pedals.delete(key);
          releaseWhere(
            (note) =>
              note.device === input.id &&
              note.channel === channel &&
              !note.held,
          );
        }
      } else if (command === 0xb0 && (pitch === 120 || pitch === 123)) {
        pedals.delete(key);
        releaseWhere(
          (note) => note.device === input.id && note.channel === channel,
        );
      }
    };
  };
  const refresh = () => {
    if (closed) return;
    const available = new Map(
      Array.from(access.inputs.values())
        .filter((input) => input.state === "connected")
        .map((input) => [input.id, input]),
    );
    for (const [id, input] of inputs) {
      if (available.get(id) !== input) {
        input.onmidimessage = null;
        inputs.delete(id);
        releaseWhere((note) => note.device === id);
        for (let channel = 0; channel < 16; channel++)
          pedals.delete(channelKey(id, channel));
      }
    }
    for (const [id, input] of available) {
      if (!inputs.has(id)) {
        inputs.set(id, input);
        listen(input);
      }
    }
    changed(Array.from(inputs.values(), (input) => input.name || "MIDI input"));
  };
  access.onstatechange = refresh;
  refresh();
  return {
    close() {
      if (closed) return;
      closed = true;
      access.onstatechange = null;
      for (const input of inputs.values()) input.onmidimessage = null;
      inputs.clear();
      pedals.clear();
      releaseWhere(() => true);
    },
  };
}
