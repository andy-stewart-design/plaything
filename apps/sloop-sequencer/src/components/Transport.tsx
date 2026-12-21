import { tempo } from "../demo";
import type { Session } from "../session";
import { CpuMeter } from "./CpuMeter";
import { Icon } from "./Icon";
import styles from "./Transport.module.css";

export function Transport(props: {
  session: Session;
  reset: () => void;
  codeOpen: boolean;
  toggleCode: () => void;
}) {
  const session = props.session;
  const bpm = () => session.current()?.bpm() ?? tempo;

  function adjust(delta: number) {
    void session.run((s) =>
      s.bpm(Math.max(40, Math.min(240, s.bpm() + delta))),
    );
  }

  return (
    <header class={styles.bar}>
      <h1>
        <Icon name="wave" size={28} />
        Plaything <span>SLOOP</span>
      </h1>
      <div class={styles.transport}>
        <button
          class={styles.play}
          disabled={session.loading()}
          onClick={session.toggle}
          title="Play / stop (Space)"
        >
          <Icon name={session.playing() ? "stop" : "play"} />
          {session.loading() ? "Loading" : session.playing() ? "Stop" : "Play"}
        </button>
        <div class={styles.tempo}>
          <button aria-label="Decrease tempo" onClick={() => adjust(-1)}>
            <Icon name="minus" />
          </button>
          <label>
            <input
              aria-label="Tempo"
              type="number"
              min="40"
              max="240"
              value={bpm()}
              onChange={(e) => {
                const input = e.currentTarget;
                if (!input.value || !input.validity.valid)
                  input.value = String(bpm());
                const value = input.valueAsNumber;
                void session.run((s) => s.bpm(value));
              }}
            />{" "}
            BPM
          </label>
          <button aria-label="Increase tempo" onClick={() => adjust(1)}>
            <Icon name="plus" />
          </button>
        </div>
        <button
          aria-expanded={props.codeOpen ? "true" : "false"}
          onClick={props.toggleCode}
        >
          Code
        </button>
      </div>
      <div class={styles.actions}>
        <CpuMeter load={session.cpu()} />
        <button onClick={props.reset} aria-label="Reset demo">
          <Icon name="reset" />
        </button>
        <button
          onClick={() => session.current()?.panic()}
          title="Silence all notes (Escape)"
          aria-label="Panic"
        >
          <Icon name="panic" />
        </button>
      </div>
    </header>
  );
}
