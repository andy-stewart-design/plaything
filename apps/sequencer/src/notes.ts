const pitches = [
  "C",
  "C♯",
  "D",
  "D♯",
  "E",
  "F",
  "F♯",
  "G",
  "G♯",
  "A",
  "A♯",
  "B",
];

export function noteName(note: number) {
  return pitches[note % 12] + (Math.floor(note / 12) - 1);
}

export function numberLabel(value: number) {
  return String(value).padStart(2, "0");
}

export function title(value: string) {
  return value.toLowerCase().replace(/\b\w/g, (letter) => letter.toUpperCase());
}
