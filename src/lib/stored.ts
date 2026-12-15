// What Titer keeps on this Mac between launches (local storage, one for every window): this
// Mac's choices, never a project's. Storage may be off or full: a value not read is its
// default, one not kept is simply not kept.

/** What is kept under `key`, as `read` takes it (undefined: nothing kept, or not of use).
 *  Kept as JSON; an older plain text is read as it is. */
export function readStored<T>(key: string, read: (saved: unknown) => T | undefined): T | undefined {
  try {
    const text = localStorage.getItem(key);
    if (text === null) return undefined;
    let saved: unknown = text;
    try {
      saved = JSON.parse(text);
    } catch {
      // plain text, kept before JSON
    }
    return read(saved);
  } catch {
    return undefined;
  }
}

/** Keeps `value` under `key`, as JSON. */
export function writeStored(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Not kept: the next launch starts from the default.
  }
}

/** The key a saved value's unreadable original is kept under. */
export const CORRUPT_BACKUP_SUFFIX = ".corrupt-backup";

/** The backup key for `key`'s corrupt original. */
export function corruptBackupKey(key: string): string {
  return `${key}${CORRUPT_BACKUP_SUFFIX}`;
}

/** Keep an unreadable saved value recoverable before defaults replace it.
 *  A loader that fell back to a default and a later save would otherwise
 *  overwrite the only copy of the user's stored value — silently, on the
 *  first launch after an update that changed a settings shape. The raw
 *  text moves to `<key>.corrupt-backup` (once per distinct raw) and a
 *  console warning names the key; the raw itself is never logged (it can
 *  hold folder paths). Callers still return their default, so the app
 *  always opens. Never throws. */
export function preserveCorruptStoredValue(key: string, raw: string): void {
  try {
    const backup = corruptBackupKey(key);
    if (localStorage.getItem(backup) === raw) return;
    localStorage.setItem(backup, raw);
    console.warn(
      `[titer/stored] the saved value for ${key} could not be read; the original is kept under ${backup} and the default is in use`,
    );
  } catch {
    // No storage to preserve into: the default already applies.
  }
}

/** A list of texts kept (its other entries left out), for `readStored`. */
export const texts = (kept: unknown): string[] | undefined =>
  Array.isArray(kept) ? kept.filter((t): t is string => typeof t === "string") : undefined;
