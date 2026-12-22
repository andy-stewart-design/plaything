import { createSignal, onSettled } from "solid-js";
import { EditorView, minimalSetup } from "codemirror";
import { javascript } from "@codemirror/lang-javascript";
import type { Session } from "../session";
import { demoCode, evaluate, storageKey } from "../demo";
import styles from "./Scratchpad.module.css";

export default function Scratchpad(props: { session: Session }) {
  const [nextBar, setNextBar] = createSignal(true);
  const [output, setOutput] = createSignal("");

  function run() {
    const code = view.state.doc.toString();
    setOutput("");
    void props.session.run((sloop) => {
      const lines: string[] = [];
      function log(...args: unknown[]) {
        lines.push(
          args
            .map((value) =>
              typeof value === "object" ? JSON.stringify(value) : String(value),
            )
            .join(" "),
        );
      }
      const score = evaluate(code, log);
      sloop.apply(score, nextBar() ? "bar" : "immediate");
      sloop.play();
      setOutput(lines.join("\n"));
    });
  }

  const view = new EditorView({
    doc: localStorage.getItem(storageKey) ?? demoCode,
    extensions: [
      EditorView.domEventHandlers({
        keydown(event) {
          if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey))
            return false;
          if (!event.repeat) run();
          return true;
        },
      }),
      EditorView.darkTheme.of(true),
      minimalSetup,
      javascript(),
      EditorView.contentAttributes.of({
        "aria-label": "JavaScript scratchpad",
      }),
      EditorView.updateListener.of((update) => {
        if (update.docChanged)
          localStorage.setItem(storageKey, update.state.doc.toString());
      }),
    ],
  });
  onSettled(() => {
    view.focus();
    return () => view.destroy();
  });

  return (
    <section class={styles.panel}>
      <header>
        <strong>JavaScript</strong>
        {props.session.current()?.queued && (
          <strong role="status">Queued</strong>
        )}
        <span>⌘ / Ctrl + Enter</span>
        <select
          aria-label="Apply changes"
          value={nextBar() ? "bar" : "immediate"}
          onChange={(event) => setNextBar(event.currentTarget.value === "bar")}
        >
          <option value="bar">Next bar</option>
          <option value="immediate">Immediate</option>
        </select>
        <button onClick={run}>Run</button>
      </header>
      {view.dom}
      {output() && <pre>{output()}</pre>}
    </section>
  );
}
