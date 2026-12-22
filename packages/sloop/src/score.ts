import { arpeggiator } from "./arp.ts";
import { check } from "./check.ts";
import { kits, type Kit } from "./drums.ts";
import { drumPattern, synthPattern } from "./pattern.ts";
import { previewState, previewSynth } from "./preview.ts";
import { sound, trackSound } from "./sounds.ts";

// The editable part of Sloop, without audio, transport or live audition.
export class Score {
  private tempo = 90;
  private kit: Kit = "808";
  private readonly changed: () => void;

  constructor(changed = () => {}) {
    this.changed = changed;
  }

  private readonly synths = [
    sound("analog"),
    sound("digital"),
    sound("sample", "LOFI FLUTE"),
  ].map((patch) => {
    const changed = () => this.changed();
    const pattern = synthPattern(changed);
    const { arp, replace: replaceArp } = arpeggiator(changed);
    const controls = Object.assign(
      trackSound(patch, changed),
      pattern.controls,
      { arp },
    );
    return { patch, pattern, controls, replaceArp };
  });
  private readonly rhythm = drumPattern(() => this.changed());

  track(number: number) {
    check(number, "Track", 1, 3);
    return this.synths[number - 1]!.controls;
  }

  readonly drums = {
    ...this.rhythm.controls,
    kit: (name?: Kit) => {
      if (name !== undefined && name !== this.kit) {
        if (!kits.includes(name)) throw new RangeError(`Unknown kit: ${name}`);
        this.kit = name;
        this.changed();
      }
      return this.kit;
    },
  };

  bpm(value?: number) {
    if (value !== undefined && value !== this.tempo) {
      check(value, "BPM", 40, 240);
      this.tempo = value;
      this.changed();
    }
    return this.tempo;
  }

  replace(source: Score) {
    this.tempo = source.tempo;
    this.kit = source.kit;
    this.synths.forEach(({ patch, pattern, replaceArp }, index) => {
      const next = source.synths[index]!;
      Object.assign(patch, structuredClone(next.patch));
      pattern.replace(next.pattern);
      replaceArp(next.controls.arp());
    });
    this.rhythm.replace(source.rhythm);
  }

  preview() {
    const tracks = this.synths.map(({ patch, pattern, controls }) =>
      previewSynth(patch, pattern, controls.arp()),
    );
    return previewState(this.tempo, tracks, this.rhythm, this.kit);
  }
}
