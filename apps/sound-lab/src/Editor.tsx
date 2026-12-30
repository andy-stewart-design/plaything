import { createMemo, createSignal, For } from "solid-js";
import type { Control } from "./patch";
import { sources } from "./catalog";
import type { Session } from "./session";
import "./Editor.css";

function Parameter({
  session: s,
  control: c,
}: {
  session: Session;
  control: Control;
}) {
  const value = () => s.patch().edits[c.id] ?? c.value;
  const label = () => {
    const variants = c.labels;
    const name =
      variants?.names[s.patch().edits[variants.id] ?? variants.value];
    return (name ?? c.label).replaceAll("_", " ");
  };
  const display = (v: number) =>
    (c.choices ?? c.display)?.[v - c.min]?.replaceAll("_", " ") ?? String(v);
  return (
    <div class="parameter" data-edited={value() !== c.value} title={c.hint}>
      <div class="row">
        <span>{label()}</span>
        <button
          class="plain"
          hidden={Boolean(c.choices) && value() === c.value}
          disabled={s.starting() || value() === c.value}
          title={`Default: ${display(c.value)}`}
          aria-label={`Reset ${c.group} ${label()} to ${display(c.value)}`}
          onClick={() => s.edit(c, c.value)}
        >
          {value() !== c.value && "↺ "}
          {c.choices ? (value() !== c.value ? "Reset" : "") : display(value())}
        </button>
      </div>
      {c.choices ? (
        <select
          aria-label={`${c.group} ${label()}`}
          disabled={s.starting()}
          value={String(value())}
          onChange={(e) => {
            s.edit(c, Number(e.currentTarget.value));
            e.currentTarget.blur();
          }}
        >
          {c.choices.map(
            (choice, i) =>
              choice && (
                <option value={String(c.min + i)}>{display(c.min + i)}</option>
              ),
          )}
        </select>
      ) : (
        <input
          type="range"
          aria-label={`${c.group} ${label()}`}
          min={c.min}
          max={c.max}
          step="1"
          aria-valuetext={display(value())}
          disabled={s.starting()}
          value={value()}
          onInput={(e) => s.edit(c, e.currentTarget.valueAsNumber)}
        />
      )}
    </div>
  );
}

export function Editor({ session: s }: { session: Session }) {
  const [name, setName] = createSignal("");
  const count = () => Object.keys(s.patch().edits).length;
  const saved = createMemo(() => s.variation(s.patch()));
  const bypasses = createMemo(() => s.parameters().filter((c) => c.bypass));
  const groups = createMemo(() => {
    const result = new Map<string, Control[]>();
    for (const control of s.parameters()) {
      if (control.bypass) continue;
      if (!result.has(control.group)) result.set(control.group, []);
      result.get(control.group)!.push(control);
    }
    return [...result];
  });
  return (
    <div class="editor">
      <div class="row">
        <h2>
          {s.current().name} <span>· {s.current().engine.toUpperCase()}</span>
        </h2>
        <button onClick={s.copy} disabled={s.starting()}>
          Copy to {s.slot() === 0 ? "B" : "A"}
        </button>
      </div>
      <div class="row variation">
        <select
          aria-label="Load variation"
          disabled={s.starting() || !s.variations().items.length}
          onChange={(e) => {
            const item = s
              .variations()
              .items.find((v) => v.name === e.currentTarget.value);
            e.currentTarget.value = "";
            e.currentTarget.blur();
            if (item) s.load(item);
          }}
        >
          <option value="">
            {saved()?.name ?? `Load variation (${s.variations().items.length})`}
          </option>
          <For each={s.variations().items}>
            {(v) => (
              <option value={v.name}>
                {v.name} · {sources[v.sound.source]} / {v.sound.name}
              </option>
            )}
          </For>
        </select>
        {saved() && (
          <button class="plain" onClick={() => s.remove(saved()!.name)}>
            Delete
          </button>
        )}
        <button disabled={s.starting() || !count()} onClick={s.reset}>
          Reset edits{count() ? ` (${count()})` : ""}
        </button>
      </div>
      {!saved() && (
        <form
          class="row"
          onSubmit={(e) => {
            e.preventDefault();
            if (s.save(name())) setName("");
          }}
        >
          <input
            aria-label="Variation name"
            placeholder="Variation name"
            maxlength="64"
            value={name()}
            onInput={(e) => setName(e.currentTarget.value)}
          />
          <button disabled={!name().trim() || !count()}>Save variation</button>
        </form>
      )}
      {s.variations().error && <p role="alert">{s.variations().error}</p>}
      {s.variations().skipped > 0 && (
        <p role="status">
          {s.variations().skipped} incompatible variations left in storage.
        </p>
      )}
      <p class="advice">
        Some changes need a new note. Matching uses the factory trim; lower
        Level before editing.
      </p>
      <div class="editor-scroll">
        <h3>Bypass</h3>
        <div class="bypasses">
          <For each={bypasses()}>
            {(c) => (
              <button
                disabled={s.starting()}
                title={c.hint}
                aria-pressed={s.patch().edits[c.id] ? "true" : "false"}
                onClick={() => s.edit(c, s.patch().edits[c.id] ? 0 : 1)}
              >
                {c.label === "Bypass" ? c.group : c.label}
              </button>
            )}
          </For>
        </div>
        {s.current().source === "sloop" && (
          <p class="advice">
            Muted sends let tails ring. Changing voice mode or unison size cuts
            held notes; play them again.
          </p>
        )}
        <For each={groups()}>
          {([group, params]) => (
            <div class="control-group">
              <h3>{group}</h3>
              <div class="knobs">
                <For each={params}>
                  {(c) => <Parameter session={s} control={c} />}
                </For>
              </div>
            </div>
          )}
        </For>
      </div>
    </div>
  );
}
