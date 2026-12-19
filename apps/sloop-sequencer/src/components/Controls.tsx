import styles from "./Editor.module.css";

export function Slider(props: {
  name: string;
  value: number;
  min: number;
  max: number;
  change: (value: number) => void;
}) {
  return (
    <label class={styles.slider}>
      <span>
        {props.name} <output>{props.value}</output>
      </span>
      <input
        aria-label={props.name}
        type="range"
        min={props.min}
        max={props.max}
        value={props.value}
        onInput={(e) => props.change(e.currentTarget.valueAsNumber)}
      />
    </label>
  );
}

export function Ratchet(props: { value: number; change: (v: number) => void }) {
  return (
    <div class={styles.field}>
      Ratchet
      <div class={styles.group}>
        {[1, 2, 3, 4].map((v) => (
          <button
            aria-label={`Ratchet ${v}`}
            aria-pressed={props.value === v ? "true" : "false"}
            onClick={() => props.change(v)}
          >
            ×{v}
          </button>
        ))}
      </div>
    </div>
  );
}
