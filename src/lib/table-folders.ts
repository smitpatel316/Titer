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

/** Manual folder folds (sweeps 160-163): folderId -> the active
 *  sheet at fold time. A fold the user made by hand while a sheet
 *  is active stands for that sheet; the sidebar's auto-unfold
 *  (the active sheet is never hidden in a folded folder) must
 *  not fight it. Records are per folder, and clear when the
 *  active sheet changes, when the sheet moves between folders
 *  (or out of one) without changing, and when the folder is
 *  opened again or deleted. Pure transitions so the sequences
 *  are unit-testable without the sidebar. */
export type ManualFoldRecord = Map<string, string | null>;

export interface ManualFoldState {
  manual: ManualFoldRecord;
  prevActiveFolder: { activeNodeId: string | null; folderId: string | undefined } | null;
}

/** A folder fold/unfold by hand: record a fold (the folder is
 *  about to collapse) against the active sheet, clear on unfold. */
export function toggleManualFold(
  manual: ManualFoldRecord,
  folder: { id: string; collapsed?: boolean },
  activeNodeId: string | null,
): ManualFoldRecord {
  const next = new Map(manual);
  if (!folder.collapsed) next.set(folder.id, activeNodeId);
  else next.delete(folder.id);
  return next;
}

/** One auto-unfold evaluation: prune stale manual-fold records
 *  for the current active sheet/folder, then name the folder to
 *  transiently unfold (the active sheet's, collapsed with no
 *  standing manual fold), or null. */
export function transitionManualFolds(
  state: ManualFoldState,
  input: {
    activeNodeId: string | null;
    activeFolderId: string | undefined;
    activeFolderCollapsed: boolean | undefined;
    folders: readonly { id: string; collapsed?: boolean }[];
  },
): { state: ManualFoldState; autoUnfoldFolderId: string | null } {
  const { activeNodeId, activeFolderId, activeFolderCollapsed, folders } = input;
  const manual = new Map(state.manual);
  // Active sheet changed: a manual fold stands only for the sheet
  // that was active when it was made (sweep 160/161).
  for (const [folderId, foldedActiveNodeId] of manual) {
    if (foldedActiveNodeId !== activeNodeId) manual.delete(folderId);
  }
  // Sweep 161: the manual fold only stands for its own folder —
  // if the active sheet's folder is now a different one (the table
  // was moved/ungrouped, its folder deleted, undo, MCP) without
  // the sheet changing, the stale records for both the folder it
  // left and the one it entered must not suppress an auto-unfold.
  const prevActiveFolder = state.prevActiveFolder;
  if (
    prevActiveFolder &&
    prevActiveFolder.activeNodeId === activeNodeId &&
    prevActiveFolder.folderId !== activeFolderId
  ) {
    if (prevActiveFolder.folderId) manual.delete(prevActiveFolder.folderId);
    if (activeFolderId) manual.delete(activeFolderId);
  }
  const nextState: ManualFoldState = {
    manual,
    prevActiveFolder: { activeNodeId, folderId: activeFolderId },
  };
  // A folder that has been opened again, or deleted, no longer
  // carries a manual-fold record.
  for (const folderId of manual.keys()) {
    const folder = folders.find((candidate) => candidate.id === folderId);
    if (!folder || !folder.collapsed) manual.delete(folderId);
  }
  if (!activeFolderId || !activeFolderCollapsed)
    return { state: nextState, autoUnfoldFolderId: null };
  if (manual.has(activeFolderId)) return { state: nextState, autoUnfoldFolderId: null };
  return { state: nextState, autoUnfoldFolderId: activeFolderId };
}
