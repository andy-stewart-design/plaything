import { createSignal, onSettled } from "solid-js";
import { EditorView, minimalSetup } from "codemirror";
import { javascript } from "@codemirror/lang-javascript";
import type { Session } from "../session";
import styles from "./Scratchpad.module.css";

const storageKey = "plaything.scratchpad";
const example = `const bass = sloop.track(1)
const notes = [36, 39, 43, 46]

bass.clear()
notes.forEach((note, i) => bass.step(i * 4).note(note))
sloop.play()
console.log(bass.step(0).read())`;

export default function Scratchpad(props: { session: Session }) {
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
      // Trusted, synchronous scratch code. Each run gets fresh local bindings.
      const evaluate = new Function(
        "sloop",
        "console",
        '"use strict";\n' + code,
      );
      evaluate(sloop, { ...console, log });
      setOutput(lines.join("\n") || "Ran successfully");
    });
  }

  const view = new EditorView({
    doc: localStorage.getItem(storageKey) ?? example,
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
        <span>⌘ / Ctrl + Enter</span>
        <button onClick={run}>Run</button>
      </header>
      {view.dom}
      {output() && <pre>{output()}</pre>}
    </section>
  );
}
