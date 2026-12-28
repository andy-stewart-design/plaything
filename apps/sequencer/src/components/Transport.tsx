import type { Session } from "../session";
import { CpuMeter } from "./CpuMeter";
import { Icon } from "./Icon";
import styles from "./Transport.module.css";

export function Transport(props: { session: Session; reset: () => void }) {
  const session = props.session;
  const bpm = () => session.score().get().bpm;

  function adjust(delta: number) {
    void session.run((s) =>
      s.set("bpm", Math.max(40, Math.min(240, s.get("bpm") + delta))),
    );
  }

  return (
    <header class={styles.bar}>
      <h1>
        <Icon name="wave" size={28} />
        Plaything <span>Sequencer</span>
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
                if (!input.value || !input.validity.valid) {
                  input.value = String(bpm());
                  return;
                }
                const value = input.valueAsNumber;
                void session.run((s) => s.set("bpm", value));
              }}
            />{" "}
            BPM
          </label>
          <button aria-label="Increase tempo" onClick={() => adjust(1)}>
            <Icon name="plus" />
          </button>
        </div>
        <div class={`${styles.tempo} ${styles.swing}`}>
          <label>
            Swing
            <input
              aria-label="Global swing"
              type="number"
              min="0"
              max="100"
              value={session.score().get().swing}
              onChange={(event) => {
                const input = event.currentTarget;
                if (!input.value || !input.validity.valid) {
                  input.value = String(session.score().get().swing);
                  return;
                }
                const value = input.valueAsNumber;
                void session.run((s) => s.set("swing", value));
              }}
            />
            %
          </label>
        </div>
        <button
          class={styles.fill}
          aria-pressed={session.current()?.get("fill") ? "true" : "false"}
          title="Toggle Fill and Not fill conditions during playback"
          onClick={() => session.run((s) => s.set("fill", !s.get("fill")))}
        >
          Fill
        </button>
      </div>
      <div class={styles.actions}>
        <CpuMeter load={session.cpu()} />
        <button
          disabled={session.loading()}
          onClick={props.reset}
          aria-label="Clear sequencer and restore demo code"
        >
          <Icon name="reset" />
        </button>
        <button
          onClick={session.panic}
          title="Silence all notes (Escape)"
          aria-label="Panic"
        >
          <Icon name="panic" />
        </button>
      </div>
    </header>
  );
}
