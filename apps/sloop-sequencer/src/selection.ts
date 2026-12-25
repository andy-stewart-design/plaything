export type Selection = {
  track: number;
  step: number;
  midi: number;
};

export const trackIndices = Array.from({ length: 8 }, (_, index) => index);
export const defaultPitch = (index: number) => [36, 60, 72][index] ?? 60;
export const initialSelection: Selection = { track: 0, step: 0, midi: 36 };
export type Tab = "Step" | "Sound" | "Track";
