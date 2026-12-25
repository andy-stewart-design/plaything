const paths = {
  wave: "M2 10v4 M7 6v12 M12 2v20 M17 7v10 M22 10v4",
  play: "M6 4 20 12 6 20Z",
  stop: "M5 5h14v14H5z",
  reset: "M4 4v6h6 M4 10a8 8 0 1 1 2 8",
  panic: "M11 4 5 9H2v6h3l6 5z M16 9l6 6 M16 15l6-6",
  minus: "M5 12h14",
  plus: "M5 12h14 M12 5v14",
  right: "m9 6 6 6-6 6",
  left: "m15 6-6 6 6 6",
  saw: "M2 17 9 6v12L16 6v12l6-10",
  sine: "M2 12c3-12 7-12 10 0s7 12 10 0",
  square: "M2 17h3V7h7v10h7V7h3",
  drum: "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
  trash: "M3 6h18 M9 6V3h6v3 M5 6l1 15h12l1-15 M10 10v7 M14 10v7",
  lock: "M5 10h14v11H5z M8 10V7a4 4 0 0 1 8 0v3",
};
export const trackIcons = [
  "saw",
  "sine",
  "square",
  "wave",
  "sine",
  "square",
  "saw",
  "wave",
] as const;

export function Icon(props: { name: keyof typeof paths; size?: number }) {
  return (
    <svg
      aria-hidden="true"
      width={props.size ?? 16}
      height={props.size ?? 16}
      viewBox="0 0 24 24"
      fill={
        props.name === "play" || props.name === "stop" ? "currentColor" : "none"
      }
      stroke="currentColor"
      stroke-width={props.name === "wave" ? 3.3 : 1.9}
      stroke-linecap="round"
      stroke-linejoin="round"
    >
      <path d={paths[props.name]} />
    </svg>
  );
}
