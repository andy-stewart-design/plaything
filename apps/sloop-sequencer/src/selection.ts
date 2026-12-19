export type Selection = {
  track: number;
  step: number;
  pad: number;
};

export const initialSelection: Selection = { track: 0, step: 0, pad: 36 };
export type Tab = "Step" | "Sound" | "Track";
