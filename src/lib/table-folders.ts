// Table folders in the sidebar (seq 954, clean-room from the Plane
// spec): named, colored folders grouping tables — create/rename/
// delete, drag tables (and their children, which travel with the
// table) in and out, collapse/expand, persisted in the project file.
// Deleting a folder keeps its tables. A .prism/.pzfx write cannot
// carry folders, so the write report names them (seq 289 remainder).
import { SHEET_HIGHLIGHTS, type SheetHighlight, type TableFolder } from "../store/types";

/** A new folder's id, in the codebase's `<type>_<random>` shape. */
export function newFolderId(): string {
  return `folder_${Math.random().toString(36).slice(2, 10)}`;
}

/** `name` made unique among the project's folders: trimmed, never
 *  empty, suffixed " (2)", " (3)", … on a collision. */
export function uniqueFolderName(name: string, existing: readonly TableFolder[]): string {
  const base = name.trim() || "Folder";
  if (!existing.some((f) => f.name === base)) return base;
  let n = 2;
  while (existing.some((f) => f.name === `${base} (${n})`)) n++;
  return `${base} (${n})`;
}

/** The folders block of a `.hlx` file, validated: an entry needs a
 *  string id and name; an unknown color reads as blue, a duplicate id
 *  keeps its first copy. Returns the kept folders and how many were
 *  dropped, like parseSavedLayouts. */
export function parseTableFolders(value: unknown): { folders: TableFolder[]; dropped: number } {
  if (value === undefined) return { folders: [], dropped: 0 };
  if (!Array.isArray(value)) return { folders: [], dropped: 1 };
  const folders: TableFolder[] = [];
  const seen = new Set<string>();
  let dropped = 0;
  for (const entry of value) {
    if (
      typeof entry !== "object" ||
      entry === null ||
      typeof (entry as TableFolder).id !== "string" ||
      (entry as TableFolder).id === "" ||
      typeof (entry as TableFolder).name !== "string" ||
      (entry as TableFolder).name.trim() === "" ||
      seen.has((entry as TableFolder).id)
    ) {
      dropped++;
      continue;
    }
    const e = entry as TableFolder;
    seen.add(e.id);
    folders.push({
      id: e.id,
      name: e.name,
      color: (SHEET_HIGHLIGHTS as readonly string[]).includes(e.color)
        ? e.color
        : ("blue" as SheetHighlight),
      ...(e.collapsed === true ? { collapsed: true } : {}),
    });
  }
  return { folders, dropped };
}

/** Tables grouped for the sidebar: each folder with its tables (in
 *  the tables' own order), then the ungrouped tables. A table naming
 *  a folder that no longer exists is ungrouped, never hidden. */
export function groupTablesByFolder<T extends { folderId?: string }>(
  tables: readonly T[],
  folders: readonly TableFolder[],
): { folder: TableFolder; tables: T[] }[] & { ungrouped: T[] } {
  const known = new Set(folders.map((f) => f.id));
  const groups = folders.map((folder) => ({
    folder,
    tables: tables.filter((t) => t.folderId === folder.id),
  })) as { folder: TableFolder; tables: T[] }[] & { ungrouped: T[] };
  groups.ungrouped = tables.filter((t) => !t.folderId || !known.has(t.folderId));
  return groups;
}
