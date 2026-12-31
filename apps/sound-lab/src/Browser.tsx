import { createMemo, createSignal, For } from "solid-js";
import { sounds, sources, type Sound } from "./catalog";
import { Editor } from "./Editor";
import type { Session } from "./session";

const roles = [...new Set(sounds.map((sound) => sound.role))].sort();
const searchIndex = new Map(
  sounds.map((s) => [
    s,
    `${s.name} ${s.role} ${sources[s.source]} ${s.engine}`.toLowerCase(),
  ]),
);

export function Browser({ session: s }: { session: Session }) {
  const [editing, setEditing] = createSignal(false);
  const [search, setSearch] = createSignal("");
  const [source, setSource] = createSignal("");
  const [role, setRole] = createSignal("");
  const [engine, setEngine] = createSignal("");
  const [requestedFilter, setSaved] = createSignal("");
  const saved = createMemo(() => {
    const filter = requestedFilter();
    // A collection stops existing when its last sound is removed.
    if (
      filter.startsWith("list:") &&
      !s.collections().includes(filter.slice(5))
    )
      return "";
    return filter;
  });
  const fromSource = (sound: Sound) => !source() || sound.source === source();
  const engines = createMemo(() =>
    [...new Set(sounds.filter(fromSource).map((x) => x.engine))].sort(),
  );
  const results = createMemo(() => {
    const terms = search().toLowerCase().trim().split(/\s+/).filter(Boolean);
    return sounds.filter((sound) => {
      if (
        !fromSource(sound) ||
        (role() && sound.role !== role()) ||
        (engine() && sound.engine !== engine())
      )
        return false;
      if (!saved() && !terms.length) return true;
      const item = s.library()[sound.key];
      if (saved() === "favorites" && !item?.favorite) return false;
      if (saved() === "notes" && !item?.notes.trim()) return false;
      if (
        saved().startsWith("list:") &&
        !item?.collections.includes(saved().slice(5))
      )
        return false;
      const text = `${searchIndex.get(sound)} ${item?.notes.toLowerCase() ?? ""}`;
      return terms.every((term) => text.includes(term));
    });
  });
  function clear() {
    setSearch("");
    setSource("");
    setRole("");
    setEngine("");
    setSaved("");
  }
  const [list, setList] = createSignal<HTMLDivElement | undefined>(undefined);
  function move(direction: number) {
    const rows = results();
    const at = rows.indexOf(s.current());
    const next = at < 0 ? 0 : (at + direction + rows.length) % rows.length;
    const sound = rows[next];
    if (!sound) return;
    s.select(sound);
    list()?.children[next]?.scrollIntoView({ block: "nearest" });
  }
  return (
    <section
      class="browser"
      aria-label="Sound browser"
      hidden={s.runtimeMode()}
    >
      <div class="mode browse-mode">
        <button
          aria-pressed={editing() ? "false" : "true"}
          onClick={() => setEditing(false)}
        >
          Sounds · {results().length}
        </button>
        <button
          aria-pressed={editing() ? "true" : "false"}
          onClick={() => setEditing(true)}
        >
          Edit {s.slot() === 0 ? "A" : "B"}
        </button>
      </div>
      {editing() && <Editor session={s} />}
      <div class="catalog" hidden={editing()}>
        <div class="row">
          <h2>Find a sound</h2>
          <button class="plain" onClick={clear}>
            Clear filters
          </button>
        </div>
        <input
          class="search"
          type="search"
          aria-label="Search sounds"
          placeholder="Search sounds, engines or notes"
          value={search()}
          onInput={(e) => setSearch(e.currentTarget.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && results()[0]) {
              s.select(results()[0]!);
              e.currentTarget.blur();
            }
          }}
        />
        <div class="filters">
          <select
            aria-label="Instrument"
            value={source()}
            onChange={(e) => {
              setSource(e.currentTarget.value);
              setEngine("");
            }}
          >
            <option value="">All instruments</option>
            {Object.entries(sources).map(([id, name]) => (
              <option value={id}>{name}</option>
            ))}
          </select>
          <select
            aria-label="Engine"
            value={engine()}
            onChange={(e) => setEngine(e.currentTarget.value)}
          >
            <option value="">All engines</option>
            <For each={engines()}>
              {(name) => <option value={name}>{name.toUpperCase()}</option>}
            </For>
          </select>
          <select
            aria-label="Role"
            value={role()}
            onChange={(e) => setRole(e.currentTarget.value)}
          >
            <option value="">All roles</option>
            {roles.map((name) => (
              <option value={name}>{name}</option>
            ))}
          </select>
          <select
            aria-label="Library"
            value={saved()}
            onChange={(e) => setSaved(e.currentTarget.value)}
          >
            <option value="">All sounds</option>
            <option value="favorites">★ Favourites</option>
            <option value="notes">With notes</option>
            <For each={s.collections()}>
              {(name) => <option value={`list:${name}`}>{name}</option>}
            </For>
          </select>
        </div>
        <div class="row browse-controls">
          <span>
            Load into <b>{s.slot() === 0 ? "A" : "B"}</b>
          </span>
          <div class="row">
            <button
              disabled={s.starting() || !results().length}
              onClick={() => move(-1)}
            >
              ↑ Prev
            </button>
            <button
              disabled={s.starting() || !results().length}
              onClick={() => move(1)}
            >
              Next ↓
            </button>
          </div>
        </div>
        <div
          class="results"
          ref={(element) => {
            setList(element);
          }}
        >
          <For each={results()}>
            {(sound) => (
              <div class="result" data-selected={sound === s.current()}>
                <button
                  class="pick"
                  disabled={s.starting()}
                  onClick={() => s.select(sound)}
                  aria-pressed={sound === s.current() ? "true" : "false"}
                >
                  <span>
                    <strong>{sound.name}</strong>
                    <small>
                      {sources[sound.source]} · {sound.engine.toUpperCase()}
                    </small>
                  </span>
                  <span class="role">{sound.role}</span>
                </button>
                <button
                  class="star"
                  aria-label={`Favourite ${sources[sound.source]} ${sound.name}`}
                  aria-pressed={
                    s.library()[sound.key]?.favorite ? "true" : "false"
                  }
                  onClick={() => s.favorite(sound.key)}
                >
                  {s.library()[sound.key]?.favorite ? "★" : "☆"}
                </button>
              </div>
            )}
          </For>
          {!results().length && (
            <p>
              No sounds here.{" "}
              <button class="plain" onClick={clear}>
                Show all
              </button>
            </p>
          )}
        </div>
      </div>
    </section>
  );
}
