// Pure structural-sharing cell-edit undo/redo patch engine (Roadmap Q6-4b).
//
// Clones ONLY the touched row arrays + shallow-copies the outer `rows` array,
// leaving every untouched row shared by reference — eliminating full 100k-row
// deep clones on every single edit and undo step. Optionally keeps a
// `ColumnarTableCache` synchronized in O(1) per edited cell.
import type { TableData } from "../store/types";
import { columnarCellText, editColumnarCell, type ColumnarTableCache } from "./columnar-table";

export interface CellEdit {
  row: number;
  col: number;
  before: string | null;
  after: string | null;
  /** The row's exact length before this edit (sweep 176 D5): a
   *  ragged short row edited past its end grows, and undo must
   *  restore the original length, not leave explicit nulls. */
  rowLengthBefore?: number;
  /** Applying this edit truncates the row back to this length
   *  (set by invertTableEditPatch from rowLengthBefore). */
  restoreRowLength?: number;
}

export interface TableEditPatch {
  edits: readonly CellEdit[];
  timestamp: number;
}

/** Apply cell edits immutably using structural sharing and emit a reversible patch. */
export function applyCellEditsImmutable(
  data: TableData,
  edits: readonly { row: number; col: number; value: string | null; restoreRowLength?: number }[],
  cache?: ColumnarTableCache,
): { data: TableData; patch: TableEditPatch; cache?: ColumnarTableCache } {
  // Validate the whole batch before touching anything: out-of-bounds
  // edits were silently skipped, and a non-integer row/col threw
  // mid-batch after earlier edits had already landed in the cache
  // (sweep 175 D10). The batch is atomic now.
  for (const edit of edits) {
    if (!Number.isInteger(edit.row) || edit.row < 0 || edit.row >= data.rows.length)
      throw new RangeError(`Row index ${edit.row} out of bounds [0, ${data.rows.length}).`);
    if (!Number.isInteger(edit.col) || edit.col < 0 || edit.col >= data.columns.length)
      throw new RangeError(`Column index ${edit.col} out of bounds [0, ${data.columns.length}).`);
    if (edit.value !== null && edit.value !== undefined && typeof edit.value !== "string")
      throw new TypeError(`Cell value at ${edit.row},${edit.col} must be a string or null.`);
  }
  if (cache) {
    // Cache/data desync was unchecked: a stale cache silently diverged
    // from the data it claimed to mirror (D10).
    if (cache.rowCount !== data.rows.length || cache.columns.length < data.columns.length)
      throw new Error("Columnar cache does not match the table shape; refusing to edit against a stale cache.");
    for (let c = 0; c < data.columns.length; c++) {
      if (cache.columns[c]!.name !== data.columns[c])
        throw new Error("Columnar cache columns do not match the table; refusing to edit against a stale cache.");
    }
    const checkedCells = new Set<string>();
    for (const edit of edits) {
      const key = `${edit.row},${edit.col}`;
      if (checkedCells.has(key)) continue;
      checkedCells.add(key);
      if (columnarCellText(cache, edit.row, edit.col) !== (data.rows[edit.row]?.[edit.col] ?? null))
        throw new Error(`Columnar cache cell ${key} does not match the table; refusing to edit against a stale cache.`);
    }
  }
  const nextRows = data.rows.slice();
  const clonedRowSet = new Set<number>();
  const recorded: CellEdit[] = [];
  let nextCache = cache;

  for (const edit of edits) {
    if (!clonedRowSet.has(edit.row)) {
      nextRows[edit.row] = nextRows[edit.row]!.slice();
      clonedRowSet.add(edit.row);
    }
    const rowArr = nextRows[edit.row]!;
    const before = rowArr[edit.col] ?? null;
    const after = edit.value ?? null;
    const rowLengthBefore = rowArr.length;
    rowArr[edit.col] = after;
    // Undo of an edit that extended a ragged row truncates it back
    // to its exact original length (sweep 176 D5).
    if (edit.restoreRowLength !== undefined && edit.restoreRowLength < rowArr.length)
      rowArr.length = edit.restoreRowLength;
    recorded.push({ row: edit.row, col: edit.col, before, after, rowLengthBefore });
    if (nextCache) {
      nextCache = editColumnarCell(nextCache, edit.row, edit.col, after, edit.restoreRowLength);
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
    patch.edits.map((e) => ({ row: e.row, col: e.col, value: e.after, restoreRowLength: e.restoreRowLength })),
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
      ...(e.rowLengthBefore !== undefined ? { restoreRowLength: e.rowLengthBefore } : {}),
    });
  }
  return { edits: inverted, timestamp: Date.now() };
}
