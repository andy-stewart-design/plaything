import type { CpuLoad } from "@plaything/sloop/sloop3";
import styles from "./CpuMeter.module.css";

function percent(value: number | undefined) {
  return value === undefined ? "0.0%" : value.toFixed(value < 10 ? 1 : 0) + "%";
}

export function CpuMeter(props: { load?: CpuLoad }) {
  const description = () =>
    "Combined DSP render time vs. audio budget. Average and peak over ~250 ms; overruns since audio started. " +
    (props.load?.coarse
      ? "Millisecond clock: peak uses ~50 ms groups; borderline overruns are excluded."
      : "Peak is the busiest audio block.");

  return (
    <div
      class={styles.meter}
      role="group"
      aria-label="Audio CPU load"
      title={description()}
    >
      <strong>CPU</strong>
      <span>
        Avg <strong>{percent(props.load?.average)}</strong>
      </span>
      <span>
        Peak <strong>{percent(props.load?.peak)}</strong>
      </span>
      <span>
        Overruns <strong>{props.load?.overruns ?? "0"}</strong>
      </span>
      <div class={styles.scale} aria-hidden="true">
        <div style={{ width: Math.min(props.load?.average ?? 0, 100) + "%" }} />
      </div>
    </div>
  );
}
