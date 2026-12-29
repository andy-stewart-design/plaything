/** User-authored annotations, separate from the generated preset catalog. */
export type Entry = {
  favorite: boolean;
  notes: string;
  trim: number;
  collections: string[];
};

export type Library = Record<string, Entry>;

const storageKey = "sound-lab:library:v1";
const keyPattern = /^(sloop|loom|peak):(0|[1-9]\d*)$/;

export const emptyLibrary = (): Library => ({});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function validEntry(value: unknown): value is Entry {
  return (
    isRecord(value) &&
    typeof value.favorite === "boolean" &&
    typeof value.notes === "string" &&
    typeof value.trim === "number" &&
    Number.isFinite(value.trim) &&
    value.trim >= -12 &&
    value.trim <= 12 &&
    Array.isArray(value.collections) &&
    value.collections.every(
      (name: unknown) =>
        typeof name === "string" && name.length > 0 && name === name.trim(),
    ) &&
    new Set(value.collections).size === value.collections.length
  );
}

function validLibrary(value: unknown): value is Library {
  return (
    isRecord(value) &&
    Object.entries(value).every(
      ([key, item]) => keyPattern.test(key) && validEntry(item),
    )
  );
}

function getStorage(storage?: Storage) {
  try {
    const result = storage ?? globalThis.localStorage;
    if (!result) throw new Error("not available");
    return result;
  } catch (error) {
    throw new Error("Sound Lab library storage is unavailable", {
      cause: error,
    });
  }
}

export function readLibrary(storage?: Storage): Library {
  let raw: string | null;
  try {
    raw = getStorage(storage).getItem(storageKey);
  } catch (error) {
    throw new Error("Could not read Sound Lab library storage", {
      cause: error,
    });
  }
  if (raw === null) return emptyLibrary();
  try {
    const data: unknown = JSON.parse(raw);
    if (!isRecord(data) || data.version !== 1 || !validLibrary(data.entries))
      throw new Error("invalid shape");
    return data.entries;
  } catch (error) {
    throw new Error("Sound Lab library save is corrupt or unsupported", {
      cause: error,
    });
  }
}

export function saveLibrary(library: Library, storage?: Storage): void {
  if (!validLibrary(library))
    throw new Error("Cannot save invalid Sound Lab library");
  const target = getStorage(storage);
  // Refuse to replace data we cannot understand, including future versions.
  readLibrary(target);
  try {
    target.setItem(
      storageKey,
      JSON.stringify({ version: 1, entries: library }),
    );
  } catch (error) {
    throw new Error(
      "Could not save Sound Lab library (storage may be blocked or full)",
      { cause: error },
    );
  }
}

export function entry(library: Library, key: string): Entry {
  const current = library[key];
  return current
    ? { ...current, collections: [...current.collections] }
    : { favorite: false, notes: "", trim: 0, collections: [] };
}

export function updateEntry(
  library: Library,
  key: string,
  patch: Partial<Entry>,
): Library {
  if (!keyPattern.test(key)) throw new Error("Invalid preset key");
  const next = { ...entry(library, key), ...patch };
  if (Array.isArray(next.collections))
    next.collections = [
      ...new Set(next.collections.map((name) => name.trim()).filter(Boolean)),
    ];
  if (!validEntry(next)) throw new Error("Invalid library entry");
  return { ...library, [key]: next };
}

export function collectionNames(library: Library): string[] {
  return [
    ...new Set(Object.values(library).flatMap((item) => item.collections)),
  ].sort();
}

export function renameCollection(
  library: Library,
  oldName: string,
  newName: string,
): Library {
  const name = newName.trim();
  if (!name) throw new Error("Collection name cannot be blank");
  return Object.fromEntries(
    Object.entries(library).map(([key, item]) => [
      key,
      {
        ...item,
        collections: [
          ...new Set(
            item.collections.map((value) => (value === oldName ? name : value)),
          ),
        ],
      },
    ]),
  );
}

export function removeCollection(library: Library, name: string): Library {
  return Object.fromEntries(
    Object.entries(library).map(([key, item]) => [
      key,
      {
        ...item,
        collections: item.collections.filter((value) => value !== name),
      },
    ]),
  );
}
