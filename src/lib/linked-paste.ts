// Linked paste (Prism 11, seq 168): a block of a table's cells pasted from
// a data file (CSV / TXT / DAT / PRN / XLSX) that stays linked to it, so the
// table updates when the file changes. Prism's side of it is the "Insert and
// maintain link" choice (with "Automatically update Prism when the data
// file is changed") in its Import and Paste Special dialog.
//
// A paste is raw cells — the file's rows as they are, like a plain paste —
// not seq 155's import mapping (no header detection, no new table): the
// block lands at an anchor cell of the table it was pasted into, and a
// refresh re-pastes the file into the same region. The parsers are seq
// 155's (`parseDelimited` / `parseXlsx`), so a linked source reads exactly
// as an imported one does.
import { detectDelimiter, normalizeDecimalCommaRows, parseDelimited, parseXlsx } from "./tabular-import";
import { columnsBeyond, linkedPasteAfterDelete, linkedPasteAfterInsert, writeBlock } from "../views/tables/table-data";
import type { LinkedPaste, TableData, TableType } from "../store/types";
export type { LinkedPaste };

// The link's move/drop rules live with the structural edits in
// table-data.ts (every insert/delete carries them); re-exported here so the
// link engine is the one import for linked-paste work.
export { linkedPasteAfterDelete, linkedPasteAfterInsert };

type Cell = string | null;

/** The source-file kinds a link can name: delimited text, or an .xlsx workbook. */
export const LINKED_PASTE_KINDS = ["csv", "xlsx"] as const;
export type LinkedPasteKind = (typeof LINKED_PASTE_KINDS)[number];

/** A link as a hand-edited `.hlx` file holds it — or undefined, when it
 *  isn't one (a missing field, a path that isn't a string, a bad kind, a
 *  shape that can't hold a block). Only the known fields come back, so a
 *  file can't smuggle anything else in under the link's name. */
export function readLinkedPaste(raw: unknown): LinkedPaste | undefined {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return undefined;
  const o = raw as Record<string, unknown>;
  const { sourcePath, sourceName, kind, row, col, rows, cols, autoUpdate } = o;
  if (typeof sourcePath !== "string" || !sourcePath) return undefined;
  if (typeof sourceName !== "string" || !sourceName) return undefined;
  if (kind !== "csv" && kind !== "xlsx") return undefined;
  const whole = (v: unknown, min: number): v is number =>
    typeof v === "number" && Number.isInteger(v) && v >= min;
  if (!whole(row, 0) || !whole(col, 0) || !whole(rows, 1) || !whole(cols, 1)) return undefined;
  if (typeof autoUpdate !== "boolean") return undefined;
  return { sourcePath, sourceName, kind, row, col, rows, cols, autoUpdate };
}

/** A source file's rows as a paste block ("" = empty, like a pasted blank).
 *  Throws a user-facing message when the file holds no data or isn't a
 *  workbook it can read — the same wording the importer uses. */
export async function parseLinkedSource(name: string, content: string | Uint8Array): Promise<Cell[][]> {
  let rows: string[][];
  if (name.toLowerCase().endsWith(".xlsx")) {
    if (typeof content === "string") throw new Error(`“${name}” couldn't be read as an .xlsx file.`);
    rows = (await parseXlsx(content)).sheet.rows;
  } else {
    if (typeof content !== "string") throw new Error(`“${name}” couldn't be read as a text file.`);
    // Tab is preferred for .txt/.tsv — and for .dat/.prn, which are the
    // same text-table shape (a Prism .prn export is tab-delimited; seq 451).
    // A .dat/.prn file with no other delimiter falls back to whitespace
    // separation (detectDelimiter's third argument) — the same fallback
    // the plain import uses, so a linked source reads exactly as an
    // imported one does.
    const lower = name.toLowerCase();
    const isDatPrn = lower.endsWith(".dat") || lower.endsWith(".prn");
    const preferred = lower.endsWith(".tsv") || lower.endsWith(".txt") || isDatPrn ? "\t" : ",";
    rows = parseDelimited(content, detectDelimiter(content, preferred, isDatPrn));
  }
  // Decimal commas read as decimal points, as the importer reads them
  // (`rowsToTable`): a linked source converted on import ("1,5" stored
  // as 1.5) must refresh to the same values, not restore the comma text
  // that `parseCell` then rejects. Conversion is idempotent, so the
  // first paste and every refresh share this one reading.
  rows = normalizeDecimalCommaRows(rows);
  // Trailing empty rows are the file's padding, not data (parseDelimited
  // already drops the final newline's); a file of nothing but padding has
  // no block to paste.
  while (rows.length && rows[rows.length - 1].every((c) => c === "")) rows.pop();
  if (rows.length === 0) throw new Error(`“${name}” has no data to import.`);
  return rows.map((r) => r.map((c) => (c === "" ? null : c)));
}

/** The cells the link covers now, as a `rows` × `cols` block (null past the
 *  table's stored rows — a block the user cleared reads back blank). */
export function linkedBlockOf(data: TableData, link: LinkedPaste): Cell[][] {
  return Array.from({ length: link.rows }, (_, i) =>
    Array.from({ length: link.cols }, (_, j) => data.rows[link.row + i]?.[link.col + j] ?? null),
  );
}

/** Two blocks are the same shape with the same cells. */
export function blocksEqual(a: Cell[][], b: Cell[][]): boolean {
  return (
    a.length === b.length && a.every((row, i) => row.length === b[i].length && row.every((c, j) => c === b[i][j]))
  );
}

/** Re-pastes `block` into the link's region and returns the table with the
 *  link's shape updated to the block's. A smaller block blanks the cells
 *  the source no longer covers (a row title the source never owned stays);
 *  a larger block grows the table, as a paste does. A grouped table takes
 *  only the columns it has — `droppedColumns` counts the rest, like the
 *  grid's own "Some Values Weren't Pasted" alert. An unchanged source
 *  returns the table itself (`changed: false`), so a refresh that finds
 *  nothing new leaves no undo step and no dirty flag. A plain paste or type
 *  over linked cells never breaks the link (only a structural edit that
 *  moves or removes the anchor does — see table-data.ts): the next refresh
 *  writes the source's values back over them, as in Prism. */
export function applyLinkedBlock(
  data: TableData,
  link: LinkedPaste,
  block: Cell[][],
  type: TableType,
): { data: TableData; changed: boolean; droppedColumns: number } {
  if (block.length === 0) return { data, changed: false, droppedColumns: 0 };
  const droppedColumns = columnsBeyond(data, link.col, block);
  const blockWidth = block.reduce((w, row) => Math.max(w, row.length), 0);
  // A grouped table's written width is what it has room for, not the block's.
  const writtenCols = droppedColumns > 0 ? Math.max(0, data.columns.length - link.col) : blockWidth;
  let next = writeBlock(data, link.row, link.col, block, type);
  // Refreshes clear missing cells within the old link, including the
  // unwritten end of a short row. A first paste keeps ordinary ragged-paste
  // behavior so it does not clear cells outside the supplied source values.
  const previous = data.linkedPaste;
  const refresh = previous?.sourcePath === link.sourcePath && previous.row === link.row && previous.col === link.col;
  const old = refresh ? previous : link;
  const right = old.col + old.cols;
  const bottom = old.row + old.rows;
  const rows = next.rows.map((row, index) => {
    if (index < link.row || index >= bottom) return row;
    const sourceRow = block[index - link.row];
    const supplied = sourceRow ? (refresh ? Math.min(sourceRow.length, writtenCols) : writtenCols) : 0;
    const start = link.col + supplied;
    const end = Math.min(right, row.length);
    if (start >= end) return row;
    return row.slice().fill(null, start, end);
  });
  // Blanked leftovers lose exclusions, as do blank cells handled by writeBlock.
  const excluded = next.excluded?.filter((key) => {
    const [row, col] = key.split(",").map(Number);
    return !(row >= link.row && row < bottom && col >= link.col && col < right && rows[row]?.[col] == null);
  });
  next = { ...next, rows, excluded: excluded?.length ? excluded : undefined };
  const nextLink: LinkedPaste = { ...link, rows: block.length, cols: writtenCols };
  next = { ...next, linkedPaste: nextLink };
  const changed =
    JSON.stringify(next.rows) !== JSON.stringify(data.rows) ||
    JSON.stringify(next.columns) !== JSON.stringify(data.columns) ||
    JSON.stringify(next.excluded) !== JSON.stringify(data.excluded) ||
    nextLink.rows !== link.rows ||
    nextLink.cols !== link.cols;
  return { data: changed ? next : data, changed, droppedColumns };
}

/** Re-reads a source file's contents into the link's region: the parse +
 *  apply every refresh path shares (grid, project open, MCP). Throws the
 *  parse's user-facing message when the file can't be read as data. */
export async function refreshLinked(
  data: TableData,
  link: LinkedPaste,
  content: string | Uint8Array,
  type: TableType,
): Promise<{ data: TableData; changed: boolean; droppedColumns: number }> {
  return applyLinkedBlock(data, link, await parseLinkedSource(link.sourceName, content), type);
}

/** The kind a source path names: `.xlsx` is a workbook, anything else
 *  delimited text (`.csv` / `.tsv` / `.txt` / `.dat` / `.prn` — seq 451:
 *  a .dat/.prn file imports, so it paste-links too). */
export function linkedPasteKindOf(sourcePath: string): LinkedPasteKind {
  return sourcePath.toLowerCase().endsWith(".xlsx") ? "xlsx" : "csv";
}

/** Whether `sourcePath` names a file a link can be pasted from. */
export function isLinkedSourcePath(sourcePath: string): boolean {
  return /\.(csv|tsv|txt|dat|prn|xlsx)$/i.test(sourcePath);
}
