// File names from paths, as Titer shows them (window titles, Open Recent, alerts).

const lastSeparator = (path: string) =>
  path.startsWith("/") && !path.startsWith("//")
    ? path.lastIndexOf("/")
    : Math.max(path.lastIndexOf("/"), path.lastIndexOf("\\"));

/** "/a/b/Tumor.hlx" → "Tumor.hlx" */
export const fileName = (path: string) => path.slice(lastSeparator(path) + 1);

/** "/a/b/Tumor.hlx" → "Tumor" */
export const fileTitle = (path: string) => fileName(path).replace(/\.[^.]+$/, "");

/** "/a/b/Tumor.hlx" → "/a/b" ("" for a bare file name). */
export const parentDir = (path: string) => {
  const i = lastSeparator(path);
  if (i < 0) return "";
  const root = i === 0 || (i === 2 && /^[a-z]:/i.test(path));
  return path.slice(0, root ? i + 1 : i);
};

/** Append a name, preserving the folder's path separator. */
export function joinFilePath(folder: string, name: string): string {
  if (!folder) return name;
  const i = lastSeparator(folder);
  if (i === folder.length - 1) return folder + name;
  return folder + (folder[i] ?? "/") + name;
}

/** A rename / move target, or why there is none. */
export type RelocateTarget = { ok: true; path: string } | { ok: false; error: string };

/** The target of renaming `currentPath` to `newName`: the same folder, the
 *  same extension — the file's format never changes with its name. The
 *  typed name may carry the extension or not; either way the current one
 *  wins. Names that can't be a file (empty, a separator, just dots) are
 *  refused, not cleaned up silently. */
export function renameTargetPath(currentPath: string, newName: string): RelocateTarget {
  const name = newName.trim();
  if (!name) return { ok: false, error: "A file name can't be empty." };
  if (name.includes("/") || name.includes("\\"))
    return { ok: false, error: "A file name can't contain / or \\." };
  if (name === "." || name === "..") return { ok: false, error: "“.” and “..” aren't file names." };
  const ext = fileName(currentPath).match(/\.[^.]+$/)?.[0] ?? "";
  const trimmed = name.replace(/\.+$/, "");
  const suffix = trimmed.match(/\.[^.]+$/)?.[0];
  const hasExtension = suffix !== undefined && (
    suffix.toLowerCase() === ext.toLowerCase() || /^(\.hlx|\.prism|\.pzfx|\.pzf|\.pzt|\.pzm)$/i.test(suffix)
  );
  const base = hasExtension ? trimmed.slice(0, -suffix.length) : trimmed;
  if (!base) return { ok: false, error: "A file name can't be empty." };
  return { ok: true, path: joinFilePath(parentDir(currentPath), base + ext) };
}

/** The target of moving `currentPath` into `folder`: the same file name,
 *  under the new folder. */
export function moveTargetPath(currentPath: string, folder: string): RelocateTarget {
  const dir = folder.trim();
  if (!dir) return { ok: false, error: "Choose a folder to move the project to." };
  return { ok: true, path: joinFilePath(dir, fileName(currentPath)) };
}

/** Same file? Pickers spell one file differently (case, `\` vs `/`), so
 *  compare case-insensitively with slashes unified. A false "same" only
 *  refuses a merge; a false "different" would merge a project into
 *  itself — so err toward "same". */
export const sameFilePath = (a: string, b: string) =>
  a.replace(/\\/g, "/").toLowerCase() === b.replace(/\\/g, "/").toLowerCase();

/** Same path with case preserved: slashes unified, case kept. Rename…
 *  uses this, not `sameFilePath` — a case-only rename (`data.hlx` →
 *  `Data.hlx`) is a real rename, and the case-insensitive guard would
 *  swallow it and report success without moving anything. Move To…
 *  keeps `sameFilePath`: it cannot change case, so "same" there is
 *  always right. */
export const sameFilePathCaseSensitive = (a: string, b: string) =>
  a.replace(/\\/g, "/") === b.replace(/\\/g, "/");

/** Safe file stem from a user-visible sheet/graph/figure name: path
 *  separators, forbidden filename punctuation, and ASCII control
 *  characters become "-", whitespace collapses, leading/trailing dots
 *  and spaces are trimmed, and over-long stems are capped at 200 chars.
 *  Falls back to `fallback` when nothing survives. (Mirrors
 *  `sanitize_export_stem` in Rust — keep the two in step.) */
export function sanitizeFileStem(name: string, fallback: string): string {
  const stem = name
    // eslint-disable-next-line no-control-regex -- intentional ASCII control-character sanitizer
    .replace(/[\\/:*?"<>|\u0000-\u001f\u007f]/g, "-")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^[.\s]+|[.\s]+$/g, "");
  return stem ? stem.slice(0, 200) : fallback;
}
