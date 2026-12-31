import { createMemo, createSignal, For } from "solid-js";
import type { Control } from "./patch";
import { sources } from "./catalog";
import type { Session } from "./session";
import "./Editor.css";

export function Parameter({
  session: s,
  control: c,
  edits,
  onEdit,
}: {
  session: Session;
  control: Control;
  edits?: () => Record<number, number>;
  onEdit?: (control: Control, value: number) => void;
}) {
  const currentEdits = () => (edits ? edits() : s.patch().edits);
  const edit = (value: number) =>
    onEdit ? onEdit(c, value) : s.edit(c, value);
  const value = () => currentEdits()[c.id] ?? c.value;
  const group = c.slot ? `${c.group} ${c.slot}` : c.group;
  const label = () => {
    const variants = c.labels;
    const name = variants?.names[currentEdits()[variants.id] ?? variants.value];
    return (name ?? c.label).replaceAll("_", " ");
  };
  const display = (v: number) => {
    if (c.center !== undefined) {
      const delta = v - c.center;
      return delta > 0 ? `+${delta}` : String(delta);
    }
    return (
      (c.choices ?? c.display)?.[v - c.min]?.replaceAll("_", " ") ?? String(v)
    );
  };
  return (
    <div class="parameter" data-edited={value() !== c.value} title={c.hint}>
      <div class="row">
        <span>
          {c.slot && c.label === "Source A" ? `#${c.slot}` : !c.slot && label()}
        </span>
        <button
          class="plain"
          hidden={Boolean(c.choices) && value() === c.value}
          disabled={s.starting() || value() === c.value}
          title={`Default: ${display(c.value)}`}
          aria-label={`Reset ${group} ${label()} to ${display(c.value)}`}
          onClick={() => edit(c.value)}
        >
          {value() !== c.value && "↺ "}
          {c.choices
            ? value() !== c.value && !c.slot
              ? "Reset"
              : ""
            : display(value())}
        </button>
      </div>
      {c.choices ? (
        <select
          aria-label={`${group} ${label()}`}
          disabled={s.starting()}
          value={String(value())}
          onChange={(e) => {
            edit(Number(e.currentTarget.value));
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
          aria-label={`${group} ${label()}`}
          min={c.min}
          max={c.max}
          step="1"
          aria-valuetext={display(value())}
          disabled={s.starting()}
          value={value()}
          onInput={(e) => edit(e.currentTarget.valueAsNumber)}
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
      <div class="row">
        <p class="advice">
          Some changes need a new note. Matching uses the factory trim; lower
          Level before editing.
        </p>
        <select
          class="jump"
          aria-label="Jump to controls"
          onChange={(e) => {
            const i = e.currentTarget.selectedIndex;
            if (i) {
              const target = e.currentTarget
                .closest(".editor")
                ?.querySelectorAll(".editor-scroll h3")[i - 1];
              target?.scrollIntoView({ block: "start" });
            }
            e.currentTarget.selectedIndex = 0;
            e.currentTarget.blur();
          }}
        >
          <option>Jump to…</option>
          <option>Bypass</option>
          <For each={groups()}>{([group]) => <option>{group}</option>}</For>
        </select>
      </div>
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
              {params[0]?.slot && (
                <p class="advice">
                  A × B × depth. Direct = 1, depth 0 = off. LFO+ is unipolar,
                  LFO+- bipolar.
                </p>
              )}
              <div class="knobs" data-matrix={Boolean(params[0]?.slot)}>
                {params[0]?.slot && (
                  <>
                    <span>Source A</span>
                    <span>Source B</span>
                    <span>Target</span>
                    <span>Depth</span>
                  </>
                )}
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
