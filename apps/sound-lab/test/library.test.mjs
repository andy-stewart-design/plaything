import { test } from "node:test";
import { deepStrictEqual, equal, throws } from "node:assert/strict";
import {
  collectionNames,
  emptyLibrary,
  entry,
  readLibrary,
  removeCollection,
  renameCollection,
  saveLibrary,
  updateEntry,
} from "../src/library.ts";

function storage() {
  const data = new Map();
  return {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
    data,
  };
}

test("immutable annotations and collection operations", () => {
  const initial = emptyLibrary();
  const first = updateEntry(initial, "sloop:172", {
    favorite: true,
    notes: "warm",
    trim: -3,
    collections: [" A ", "", "A", "B"],
  });
  deepStrictEqual(initial, {});
  deepStrictEqual(entry(first, "sloop:172").collections, ["A", "B"]);
  entry(first, "sloop:172").collections.push("C");
  deepStrictEqual(collectionNames(first), ["A", "B"]);
  const renamed = renameCollection(first, "A", " B ");
  deepStrictEqual(collectionNames(renamed), ["B"]);
  deepStrictEqual(collectionNames(removeCollection(renamed, "B")), []);
  deepStrictEqual(collectionNames(first), ["A", "B"]);
  throws(() => renameCollection(first, "A", " "), /blank/);
  throws(() => updateEntry(first, "sloop:01", {}), /key/);
  throws(() => updateEntry(first, "peak:1", { trim: 13 }), /entry/);
});

test("storage round trip and corrupt saves are not overwritten", () => {
  const store = storage();
  deepStrictEqual(readLibrary(store), {});
  const library = updateEntry({}, "loom:0", { notes: "note" });
  saveLibrary(library, store);
  deepStrictEqual(readLibrary(store), library);
  const key = [...store.data.keys()][0];
  for (const bad of [
    "{",
    '{"version":2,"entries":{}}',
    '{"version":1,"entries":{"peak:1":{"favorite":true}}}',
  ]) {
    store.data.set(key, bad);
    throws(() => readLibrary(store), /corrupt/);
    throws(() => saveLibrary(library, store), /corrupt/);
    equal(store.data.get(key), bad);
  }
  throws(
    () =>
      saveLibrary(
        {
          "peak:0": { favorite: false, notes: "", trim: NaN, collections: [] },
        },
        store,
      ),
    /invalid/,
  );
});

test("storage failures are reported", () => {
  throws(
    () =>
      readLibrary({
        getItem() {
          throw Error("blocked");
        },
      }),
    /read/,
  );
  throws(
    () =>
      saveLibrary(
        {},
        {
          getItem() {
            return null;
          },
          setItem() {
            throw Error("quota");
          },
        },
      ),
    /save/,
  );
  throws(() => readLibrary(), /storage/);
});
