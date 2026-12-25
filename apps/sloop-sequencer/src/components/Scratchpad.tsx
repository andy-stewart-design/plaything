import { createSignal, onSettled } from "solid-js";
import { EditorView, minimalSetup } from "codemirror";
import { javascript } from "@codemirror/lang-javascript";
import type { Session } from "../session";
import { demoCode, evaluate, storageKey } from "../demo";
import styles from "./Scratchpad.module.css";

export default function Scratchpad(props: { session: Session }) {
  const [nextBar, setNextBar] = createSignal(true);
  const [output, setOutput] = createSignal("");
  const [storageWarning, setStorageWarning] = createSignal("");

  function initialCode() {
    try {
      return localStorage.getItem(storageKey) ?? demoCode;
    } catch {
      setStorageWarning("Saved code is unavailable. Editing in memory only.");
      return demoCode;
    }
  }

  function run() {
    const code = view.state.doc.toString();
    const quantize = nextBar();
    setOutput("");
    try {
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
      setOutput(lines.join("\n"));
      void props.session.run((sloop) => {
        if (sloop.playing && quantize) sloop.apply(score, { quantize: "bar" });
        else sloop.apply(score);
        if (!sloop.playing) sloop.play();
      });
    } catch (reason) {
      props.session.report(reason);
    }
  }

  const view = new EditorView({
    doc: initialCode(),
    extensions: [
      EditorView.domEventHandlers({
        keydown(event) {
          if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey))
            return false;
          event.preventDefault();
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
        if (!update.docChanged) return;
        try {
          localStorage.setItem(storageKey, update.state.doc.toString());
          setStorageWarning("");
        } catch {
          setStorageWarning(
            "Code could not be saved. Copy it before leaving this page.",
          );
        }
      }),
    ],
  });
  onSettled(() => () => view.destroy());

  return (
    <section class={styles.panel}>
      <header>
        <strong>JavaScript</strong>
        {props.session.queued() && <strong role="status">Queued</strong>}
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
      {storageWarning() && <p role="status">{storageWarning()}</p>}
      {view.dom}
      {output() && <pre>{output()}</pre>}
    </section>
  );
}
