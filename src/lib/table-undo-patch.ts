// Pure structural-sharing cell-edit undo/redo patch engine (Roadmap Q6-4b).
//
// Clones ONLY the touched row arrays + shallow-copies the outer `rows` array,
// leaving every untouched row shared by reference — eliminating full 100k-row
// deep clones on every single edit and undo step. Optionally keeps a
// `ColumnarTableCache` synchronized in O(1) per edited cell.
import type { TableData } from "../store/types";
import { editColumnarCell, type ColumnarTableCache } from "./columnar-table";

export interface CellEdit {
  row: number;
  col: number;
  before: string | null;
  after: string | null;
}

export interface TableEditPatch {
  edits: readonly CellEdit[];
  timestamp: number;
}

/** Apply cell edits immutably using structural sharing and emit a reversible patch. */
export function applyCellEditsImmutable(
  data: TableData,
  edits: readonly { row: number; col: number; value: string | null }[],
  cache?: ColumnarTableCache,
): { data: TableData; patch: TableEditPatch; cache?: ColumnarTableCache } {
  const nextRows = data.rows.slice();
  const clonedRowSet = new Set<number>();
  const recorded: CellEdit[] = [];
  let nextCache = cache;

  for (const edit of edits) {
    if (edit.row < 0 || edit.row >= nextRows.length || edit.col < 0 || edit.col >= data.columns.length) {
      continue;
    }
    if (!clonedRowSet.has(edit.row)) {
      nextRows[edit.row] = nextRows[edit.row]!.slice();
      clonedRowSet.add(edit.row);
    }
    const rowArr = nextRows[edit.row]!;
    const before = rowArr[edit.col] ?? null;
    const after = edit.value ?? null;
    rowArr[edit.col] = after;
    recorded.push({ row: edit.row, col: edit.col, before, after });
    if (nextCache) {
      nextCache = editColumnarCell(nextCache, edit.row, edit.col, after);
    }
  }

  return {
    data: { ...data, rows: nextRows },
    patch: { edits: recorded, timestamp: Date.now() },
    ...(nextCache ? { cache: nextCache } : {}),
  };
}

/** Apply a previously recorded `TableEditPatch` (for redo or after inversion for undo). */
export function applyTableEditPatch(
  data: TableData,
  patch: TableEditPatch,
  cache?: ColumnarTableCache,
): { data: TableData; cache?: ColumnarTableCache } {
  const res = applyCellEditsImmutable(
    data,
    patch.edits.map((e) => ({ row: e.row, col: e.col, value: e.after })),
    cache,
  );
  return {
    data: res.data,
    ...(res.cache ? { cache: res.cache } : {}),
  };
}

/** Invert a patch so applying it restores exact prior cell values (even with duplicate cells). */
export function invertTableEditPatch(patch: TableEditPatch): TableEditPatch {
  const inverted: CellEdit[] = [];
  for (let i = patch.edits.length - 1; i >= 0; i--) {
    const e = patch.edits[i]!;
    inverted.push({
      row: e.row,
      col: e.col,
      before: e.after,
      after: e.before,
    });
  }
  return { edits: inverted, timestamp: Date.now() };
}
