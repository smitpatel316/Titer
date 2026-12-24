// Pure operations on a table's data. Every edit — typing, pasting, inserting,
// renaming, excluding — returns a new TableData, which makes undo a matter of
// keeping the previous value. Column 0 holds the row titles; data columns start
// at 1 (an XY table's X is column 1).
//
// Only rows and columns that were written are stored; the grid shows empty
// ones beyond them, and writing there extends the table.
//
// Excluded cells ("row,col" keys) follow the cells around: structural edits remap
// them so they stay attached to their values. (Graphs follow on their own: see
// store/references.ts.)
import type { LinkedPaste, ProjectNode, RowGroup, Summary, TableData, TableErrorFormat, TableType } from "../../store/types";
import type { TableMove } from "../../store/references";
import { CELL_BACKGROUND_HEX, cellBackgroundKey, isCellBackgroundColor, type CellBackgroundColor } from "../../lib/cell-colors";
import { GROUPED_LIMITS, tableErrorFormat } from "../../store/types";
import { isXColumnFormat, sameConversion, type XColumnFormat, type XConversion } from "../../lib/date-time";
import { isCalculatedColumn, renameCalculatedReferences, renameCalculatedReferencesMany } from "../../lib/calcvars";
import { remapCellFormulas } from "../../lib/formula-engine";
import {
  commaDecimalCells,
  formatDecimalCell,
  hasCommaDecimalCells,
  hasThousandsGroupedCells,
  normalizeDecimalInput,
  setDecimalPlaces,
  thousandsGroupedCells,
  type DecimalSeparator,
} from "../../lib/decimal-format";
import { loadClipboardOptions, type ClipboardOptions } from "../../lib/preferences";
import { seriesKeyOf, groupRuns } from "../../lib/columns";
import { isGrouped, isNested, leadOf } from "../../lib/dataset";
import {
  summaryFormatOf,
  summarySubcolumns,
  type SummaryFormat,
} from "../../lib/summary-format";

type Cell = string | null;

/** An inclusive, normalized block of cells. */
export interface Range {
  r0: number;
  c0: number;
  r1: number;
  c1: number;
}

/** Spreadsheet-style letter for a 0-based index: 0→A, 25→Z, 26→AA… */
function columnLetter(index: number): string {
  let s = "";
  for (let n = index; n >= 0; n = Math.floor(n / 26) - 1) s = String.fromCharCode(65 + (n % 26)) + s;
  return s;
}

/** Default name of the `i`-th data column (0-based) for a table type. */
function columnLabel(type: TableType, i: number): string {
  if (type === "xy") return i === 0 ? "X" : `Y${i}`;
  if (type === "survival") return i === 0 ? "Time" : `Group ${columnLetter(i - 1)}`;
  if (type === "multiple") return `Var ${i + 1}`;
  if (type === "contingency") return `Outcome ${columnLetter(i)}`;
  return columnLetter(i);
}

/** The default names of the next `count` columns after `columns` (the Title column
 *  first), each named for its place ("D" for the 4th, as a grouped table's groups are),
 *  or the next one free when that is taken: a renamed column never frees its name for a
 *  new one. A table with an X (its 1st data column, whatever its name) gets Y names after it. */
export function freshColumnNames(columns: string[], type: TableType, count: number): string[] {
  const taken = new Set(columns);
  const names: string[] = [];
  for (let i = columns.length - 1; names.length < count; i++) {
    const name = columnLabel(type, i);
    if (!taken.has(name)) names.push(name);
  }
  return names;
}

const emptyRows = (count: number, width: number): Cell[][] =>
  Array.from({ length: count }, () => Array<Cell>(width).fill(null));

/** A new table: the Title column, then `count` data columns named for `type`. */
export function newTable(type: TableType, count: number): TableData {
  return { columns: ["Title", ...freshColumnNames(["Title"], type, count)], rows: [] };
}

/** A grouped table's sub-column names: "A:Y1", "A:Y2"… for each group key — or,
 *  for a summary format, its named sub-columns ("A:Mean", "A:SD", "A:N"), whose
 *  count is the format's width. */
const subColumns = (keys: string[], replicates: number, format: SummaryFormat = "replicates") => {
  const names = summarySubcolumns(format);
  return keys.flatMap((key) =>
    names.length ? names.map((n) => `${key}:${n}`) : Array.from({ length: replicates }, (_, r) => `${key}:Y${r + 1}`),
  );
};

/** The sub-columns of a data set of summaries, in their order. */
export const summaryColumns = (summary: Summary) => ["Mean", summary === "sd" ? "SD" : "SEM", "N"];

/** A new table of `groups` groups of sub-columns after `lead` (the Title, and an XY table's
 *  X): `replicates` each, or a table of summaries' three. */
export function newGroupedTable(groups: number, replicates: number, lead = ["Title"], summary?: Summary): TableData {
  const keys = Array.from({ length: groups }, (_, g) => columnLetter(g));
  return {
    // A table of summaries holds three sub-columns per data set (Mean, SD or
    // SEM, N) — the grouped entry format of the same names.
    columns: [
      ...lead,
      ...subColumns(keys, summary ? 3 : replicates, summary ? (summary === "sd" ? "mean-sd-n" : "mean-sem-n") : "replicates"),
    ],
    rows: [],
    groups,
    replicates: summary ? 3 : replicates,
    ...(summary && { summary }),
  };
}

/** A nested table's sub-column names: "A:S1:R1", "A:S1:R2"… for each group and
 *  subgroup. Subgroups are "S1", "S2"… (renamable in the grid, as groups are). */
const nestedSubColumns = (keys: string[], subgroups: string[], replicates: number) =>
  keys.flatMap((key) =>
    subgroups.flatMap((sub) => Array.from({ length: replicates }, (_, r) => `${key}:${sub}:R${r + 1}`)),
  );

/** A nested table: `groups` groups × `subgroups` subgroups per group ×
 *  `replicates` replicate sub-columns per subgroup. */
export function newNestedTable(groups: number, subgroups: number, replicates: number): TableData {
  const keys = Array.from({ length: groups }, (_, g) => columnLetter(g));
  const subs = Array.from({ length: subgroups }, (_, s) => `S${s + 1}`);
  return { columns: ["Title", ...nestedSubColumns(keys, subs, replicates)], rows: [], groups, subgroups, replicates };
}

/** How many rows a table holds at most: a Column table of summaries, one (each data set's
 *  Mean, SD and N); others, any number. */
export const rowLimit = (data: TableData, type: TableType) => (type === "column" && data.summary ? 1 : Infinity);

// ── Annotation remapping ───────────────────────────────────────────────

/** Moves excluded cells through `fn` (null drops a cell). */
function remapExcluded(data: TableData, fn: (r: number, c: number) => [number, number] | null): string[] | undefined {
  const out: string[] = [];
  for (const key of data.excluded ?? []) {
    const [r, c] = key.split(",").map(Number);
    const moved = fn(r, c);
    if (moved) out.push(`${moved[0]},${moved[1]}`);
  }
  return out.length ? out : undefined;
}

// ── Cells ──────────────────────────────────────────────────────────────

/**
 * Writes `block` with its top-left corner at (r, c): typing (1×1) and pasting.
 * Adds rows as needed, and columns too unless the table is grouped (whose
 * columns come from its group structure). `type` names any new columns.
 * With a comma decimal separator, a decimal comma typed or pasted ("1,5")
 * stores as its canonical point form ("1.5") — see decimal-format.ts.
 */
export function writeBlock(data: TableData, r: number, c: number, cells: Cell[][], type: TableType, separator: DecimalSeparator = "."): TableData {
  const block = cells.slice(0, Math.max(0, rowLimit(data, type) - r));
  const blockWidth = block.reduce((w, row) => Math.max(w, row.length), 0);
  const needCols = isGrouped(data) || isNested(data) ? 0 : c + blockWidth - data.columns.length;
  const columns = needCols > 0 ? [...data.columns, ...freshColumnNames(data.columns, type, needCols)] : data.columns;
  const width = columns.length;
  const height = Math.max(data.rows.length, r + block.length);
  // Slice-and-patch (2.0.40 perf): untouched rows keep their identity
  // (the incremental dataset read diffs on it), and a one-cell edit on
  // a 500k-row table no longer rebuilds the row array through a
  // per-row callback. Rows shorter than the table still pad to width,
  // exactly as the old Array.from construction did.
  const rows = data.rows.slice();
  for (let i = 0; i < height; i++) {
    const src = data.rows[i];
    const line = block[i - r];
    if (!line) {
      if (!src) rows[i] = Array<Cell>(width).fill(null);
      // A row wider than the columns (ragged data) keeps its extra cells:
      // the pad count clamps at 0 — unclamped it threw RangeError (sweep 138).
      else if (src.length !== width) rows[i] = [...src, ...Array<Cell>(Math.max(0, width - src.length)).fill(null)];
      continue;
    }
    const row = [...(src ?? []), ...Array<Cell>(Math.max(0, width - (src?.length ?? 0))).fill(null)];
    line.forEach((value, j) => {
      if (c + j < width) row[c + j] = value === null || value === "" ? null : normalizeDecimalInput(value, separator);
    });
    rows[i] = row;
  }
  // Typing or pasting past the last row grows the table — the last band grows
  // with it, so the bands still tile the rows exactly.
  const rowGroups =
    data.rowGroups && height > data.rows.length ? growRowGroups(data.rowGroups, height - data.rows.length) : data.rowGroups;
  // Clearing a cell (blank paste/typing) drops its exclusion too: otherwise the
  // empty cell keeps a phantom `*` that ⌘E cannot toggle off (the toggle skips
  // empty cells) and any value typed there later is auto-excluded (#21).
  const excluded = new Set(data.excluded);
  block.forEach((line, i) =>
    line.forEach((value, j) => {
      if ((value === "" || value === null) && c + j < width) excluded.delete(`${r + i},${c + j}`);
    }),
  );
  // Writing over a cell replaces it, formula included (seq 944): a typed or
  // pasted value over an A1 formula cell takes the cell over, so its stored
  // formula goes with the old computed value. The grid's `=` gesture sets a
  // new formula through setCellFormula instead — never through here.
  let cellFormulas = data.cellFormulas;
  if (cellFormulas) {
    const next = { ...cellFormulas };
    let touched = false;
    block.forEach((line, i) =>
      line.forEach((_value, j) => {
        const key = `${r + i},${c + j}`;
        if (c + j < width && key in next) {
          delete next[key];
          touched = true;
        }
      }),
    );
    if (touched) cellFormulas = Object.keys(next).length ? next : undefined;
  }
  return { ...data, columns, rows, rowGroups, cellFormulas, excluded: excluded.size ? [...excluded] : undefined };
}

/** Where a paste that didn't fit says to make room (upstream 1.1.2): an XY
 *  table's Replicates panel, any other table's Groups panel. */
export const pasteOverflowAdvice = (type: TableType) =>
  type === "xy"
    ? "Add data sets or replicates in the Replicates panel, then paste again."
    : "Add groups or sub-columns in the Groups panel, then paste again.";

/** How many of `block`'s columns, written from column `c`, a grouped or
 *  nested table has no room for (its columns come from its group
 *  structure: `writeBlock` adds none). */

/** `block` turned over: its rows become columns and its columns rows (Paste Transposed). */
export function transposed(block: Cell[][]): Cell[][] {
  const width = block.reduce((w, row) => Math.max(w, row.length), 0);
  return Array.from({ length: width }, (_, j) => block.map((row) => row[j] ?? null));
}
export function columnsBeyond(data: TableData, c: number, block: Cell[][]): number {
  const width = block.reduce((w, row) => Math.max(w, row.length), 0);
  return isGrouped(data) || isNested(data) ? Math.max(0, c + width - data.columns.length) : 0;
}

/** Sets every stored cell of `range` to `value` (null clears). Clearing also
 *  drops the cells' exclusions (#21): an excluded-but-empty cell would keep a
 *  phantom `*` that ⌘E cannot toggle off, and auto-exclude any value typed
 *  there later. Writing a value leaves exclusions untouched. Slice-and-patch
 *  (like writeBlock): rows outside the range — and in-range rows the fill
 *  doesn't change — keep their identity, so a small fill on a huge table
 *  copies no row arrays it doesn't need to. */
export function fillRange(data: TableData, range: Range, value: Cell): TableData {
  const rows = data.rows.slice();
  const r1 = Math.min(range.r1, data.rows.length - 1);
  for (let r = Math.max(0, range.r0); r <= r1; r++) {
    const src = data.rows[r];
    const c1 = Math.min(range.c1, src.length - 1);
    const c0 = Math.max(0, range.c0);
    if (c1 < c0) continue;
    let row: Cell[] | undefined;
    for (let c = c0; c <= c1; c++) {
      if (src[c] === value) continue;
      row ??= src.slice();
      row[c] = value;
    }
    if (row) rows[r] = row;
  }
  // Filling replaces values, formulas included (seq 944): scan the (small)
  // formula map for the range rather than formatting a key per cell.
  let cellFormulas = data.cellFormulas;
  if (cellFormulas) {
    let next: Record<string, string> | null = null;
    for (const key of Object.keys(cellFormulas)) {
      const [fr, fc] = key.split(",").map(Number);
      if (fr >= range.r0 && fr <= range.r1 && fc >= range.c0 && fc <= range.c1) {
        next ??= { ...cellFormulas };
        delete next[key];
      }
    }
    if (next) cellFormulas = Object.keys(next).length ? next : undefined;
  }
  if (value !== null) return { ...data, rows, cellFormulas };
  // Drop the cleared cells' exclusions by scanning the marks, not the
  // range: formatting a "row,col" key per cell made a whole-table Delete
  // allocate millions of strings even with nothing excluded, and a range
  // past the stored rows/cols (whole-column select) iterated empty space.
  // The marks are the smaller side. Bounds are the range as given (not
  // clamped to stored rows/cols), and only a canonical in-range key
  // drops — exactly the keys the per-cell delete could name.
  if (!data.excluded?.length) return { ...data, rows, cellFormulas, excluded: undefined };
  const excluded = new Set(data.excluded);
  for (const key of excluded) {
    const comma = key.indexOf(",");
    if (comma < 0) continue;
    const r = Number(key.slice(0, comma));
    const c = Number(key.slice(comma + 1));
    if (r >= range.r0 && r <= range.r1 && c >= range.c0 && c <= range.c1 && key === `${r},${c}`)
      excluded.delete(key);
  }
  return { ...data, rows, cellFormulas, excluded: excluded.size ? [...excluded] : undefined };
}

/** How many stored data cells (column ≥ 1) of `range` hold a value — the
 *  count ⌘E's size guard needs before it formats a "row,col" key per cell.
 *  Pure counting: no string allocations. With `limit`, stops as soon as the
 *  count passes it (the caller only asks "over the limit?"). */
export function filledCellCount(data: TableData, range: Range, limit = Infinity): number {
  let count = 0;
  const r1 = Math.min(range.r1, data.rows.length - 1);
  const c1 = Math.min(range.c1, data.columns.length - 1);
  for (let r = Math.max(0, range.r0); r <= r1; r++) {
    const row = data.rows[r];
    for (let c = Math.max(1, range.c0); c <= c1; c++) {
      if (row[c] != null && ++count > limit) return count;
    }
  }
  return count;
}

/** The most filled cells one Exclude/Include toggle may touch (grid ceiling):
 *  past it, each toggled cell is a retained "row,col" string in the project
 *  (and inlined again by every save), so toggling a 10M-cell table whole
 *  froze for seconds and pinned ~2GB. The grid refuses past the limit
 *  with a loud message instead of hanging. */
export const EXCLUDE_CELL_LIMIT = 4_000_000;

/** What the grid says when a toggle refuses past EXCLUDE_CELL_LIMIT (the
 *  count behind it stopped at the limit, so the message names the limit,
 *  not a partial count). */
export const excludeOverLimitMessage =
  `That selection holds more than ${EXCLUDE_CELL_LIMIT.toLocaleString()} filled cells — over the limit for one ` +
  "Exclude/Include, because every excluded cell is stored in the project file. " +
  "Exclude a smaller range and try again.";

/** How many stored cells a copy of `range` would serialize (the range cut at
 *  the stored rows and columns, as toTSV/toHTMLTable/toTiterCells cut it) —
 *  the count the grid's copy guard needs before it builds the clipboard
 *  strings. */
export function rangeCellCount(data: TableData, range: Range): number {
  const rows = Math.max(0, Math.min(range.r1, data.rows.length - 1) - Math.max(0, range.r0) + 1);
  const cols = Math.max(0, Math.min(range.c1, data.columns.length - 1) - Math.max(0, range.c0) + 1);
  return rows * cols;
}

/** The most stored cells one grid Copy may serialize into the three clipboard
 *  formats at once: past it the synchronous build freezes the UI and the
 *  strings alone run to hundreds of MB. The grid refuses past the limit with
 *  a loud message instead. */
export const COPY_CELL_LIMIT = 4_000_000;

export function isRangeExcluded(data: TableData, range: Range): boolean {
  const excluded = new Set(data.excluded);
  let any = false;
  const r1 = Math.min(range.r1, data.rows.length - 1);
  for (let r = Math.max(0, range.r0); r <= r1; r++) {
    const row = data.rows[r];
    for (let c = Math.max(1, range.c0); c <= Math.min(range.c1, data.columns.length - 1); c++) {
      if (row[c] == null) continue;
      any = true;
      if (!excluded.has(`${r},${c}`)) return false;
    }
  }
  return any;
}

/** Prism's ⌘E: excludes the range's values, or includes them back if all are excluded.
 *  Two direct scans (decide, then apply) instead of materializing every cell's
 *  "row,col" key up front: the old form retained one string per filled cell
 *  in a keys array on top of the Set it built — at millions of cells that
 *  transient alone ran to hundreds of MB before the toggle even started. */
export function toggleExcluded(data: TableData, range: Range): TableData {
  const excluded = new Set(data.excluded);
  const include = isRangeExcluded(data, range);
  const r1 = Math.min(range.r1, data.rows.length - 1);
  for (let r = Math.max(0, range.r0); r <= r1; r++) {
    const row = data.rows[r];
    for (let c = Math.max(1, range.c0); c <= Math.min(range.c1, data.columns.length - 1); c++) {
      if (row[c] == null) continue;
      const key = `${r},${c}`;
      if (include) excluded.delete(key);
      else excluded.add(key);
    }
  }
  return { ...data, excluded: excluded.size ? [...excluded] : undefined };
}

/** Moves cell background colors through `fn` (null drops a cell) — the
 *  `cellBackgrounds` twin of `remapExcluded`, so every structural edit
 *  carries the colors with the values they flag. */
function remapCellBackgrounds(
  data: TableData,
  fn: (r: number, c: number) => [number, number] | null,
): Record<string, CellBackgroundColor> | undefined {
  const out: Record<string, CellBackgroundColor> = {};
  for (const [key, color] of Object.entries(data.cellBackgrounds ?? {})) {
    const [r, c] = key.split(",").map(Number);
    const moved = fn(r, c);
    if (moved) out[`${moved[0]},${moved[1]}`] = color;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Prism's paint-bucket (seq 325): paints every cell of `range` with
 *  `color`, or clears the range when `color` is null. A color is
 *  presentation only — the values stay, and clearing a value never drops
 *  its color (unlike an exclusion: a tinted empty cell is a cell flagged
 *  to be filled in). Returns the table unchanged when nothing moves, so
 *  the grid takes no undo step for a no-op paint. */
export function setCellBackground(data: TableData, range: Range, color: CellBackgroundColor | null): TableData {
  const next = { ...(data.cellBackgrounds ?? {}) };
  let changed = false;
  // Clamp the start at 0 like fillRange/toggleExcluded: a negative range
  // start painted phantom "-1,c" keys into the project (sweep 138).
  for (let r = Math.max(0, range.r0); r <= Math.min(range.r1, data.rows.length - 1); r++) {
    for (let c = Math.max(0, range.c0); c <= Math.min(range.c1, data.columns.length - 1); c++) {
      const key = `${r},${c}`;
      if (color === null) {
        if (key in next) {
          delete next[key];
          changed = true;
        }
      } else if (next[key] !== color) {
        next[key] = color;
        changed = true;
      }
    }
  }
  if (!changed) return data;
  return { ...data, cellBackgrounds: Object.keys(next).length ? next : undefined };
}

/** The range's color when every stored cell in it wears the same one,
 *  `"mixed"` when several (or some colored and some not), `null` when none
 *  is colored — the menu's checkmark and its None entry read this. */
export function rangeCellBackground(data: TableData, range: Range): CellBackgroundColor | "mixed" | null {
  const seen = new Set<CellBackgroundColor | null>();
  // Clamp the start at 0 like the other range readers (sweep 138): a
  // negative start counted empty phantom rows and read "mixed".
  for (let r = Math.max(0, range.r0); r <= Math.min(range.r1, data.rows.length - 1); r++) {
    for (let c = Math.max(0, range.c0); c <= Math.min(range.c1, data.columns.length - 1); c++) {
      seen.add(data.cellBackgrounds?.[`${r},${c}`] ?? null);
      if (seen.size > 1) return "mixed";
    }
  }
  return seen.size === 1 ? [...seen][0] : null;
}

// ── Rows and columns ───────────────────────────────────────────────────

/** The link after `count` rows/columns are inserted at `at` on `axis`: the
 *  anchor moves down/right with its values when the insert lands at or
 *  above/before it, and stays when the insert is past it. (Prism 11,
 *  seq 168 — the link engine lives in src/lib/linked-paste.ts; the
 *  adjustment itself sits here so every structural edit carries it.) */
export function linkedPasteAfterInsert(
  link: LinkedPaste,
  axis: "row" | "col",
  at: number,
  count: number,
): LinkedPaste {
  if (axis === "row") return link.row >= at ? { ...link, row: link.row + count } : link;
  return link.col >= at ? { ...link, col: link.col + count } : link;
}

/** The link after `count` rows/columns are deleted from `at` on `axis` —
 *  or undefined, when the deletion takes the anchor itself: the region no
 *  longer lines up with the source, so the link goes rather than refresh
 *  into the wrong cells. A deletion past the anchor pulls it up/left. */
export function linkedPasteAfterDelete(
  link: LinkedPaste,
  axis: "row" | "col",
  at: number,
  count: number,
): LinkedPaste | undefined {
  if (axis === "row") {
    if (link.row >= at && link.row < at + count) return undefined;
    return link.row >= at + count ? { ...link, row: link.row - count } : link;
  }
  if (link.col >= at && link.col < at + count) return undefined;
  return link.col >= at + count ? { ...link, col: link.col - count } : link;
}

/** Where each row goes when `count` rows are inserted before row `at`. */
export const rowsInserted = (at: number, count: number) => (r: number) => (r >= at ? r + count : r);
/** Where each row goes when `count` rows are deleted from row `at` (null: deleted). */
export const rowsDeleted = (at: number, count: number) => (r: number) =>
  r < at ? r : r >= at + count ? r - count : null;

/** The column-move a column deletion carries (TITER-588 follow-up 3): the
 *  surviving columns' old indices in order (permuteColumns-style), plus the
 *  deleted columns with their titles — a fit pinned by column index to a
 *  deleted column is orphaned by the store funnel, and survivors remap
 *  through the permutation. The clamp matches deleteColumns, so the move
 *  always agrees with the edit; a no-op deletion carries an empty move. */
export function columnsDeleted(data: TableData, at: number, count: number): TableMove {
  const n = Math.min(count, data.columns.length - 2);
  if (n <= 0) return {};
  const deleted = Array.from({ length: n }, (_, i) => ({ index: at + i, name: data.columns[at + i]! }));
  const permuted = data.columns.map((_, c) => c).filter((c) => c < at || c >= at + n);
  return { permuted, deleted };
}

/** The column-move a column insertion carries (TITER-588 follow-up 4): the
 *  permutation over the NEW columns (permuteColumns-style: the column at
 *  new position i is the old column `permuted[i]`), with -1 for the
 *  inserted columns, which have no old column — `followTable` only looks
 *  an old index up, so the -1s never match. A fit pinned by column index
 *  at or after the insertion point shifts with its column — without the
 *  move it keeps the old slot, which the column that moved into it
 *  silently rebinds it to. The range matches insertColumns, so the move
 *  always agrees with the edit; a no-op insertion carries an empty move. */
export function columnsInserted(data: TableData, at: number, count: number): TableMove {
  if (count <= 0 || at < 1 || at > data.columns.length) return {};
  const before = data.columns.map((_, c) => c).filter((c) => c < at);
  const after = data.columns.map((_, c) => c).filter((c) => c >= at);
  return { permuted: [...before, ...Array<number>(count).fill(-1), ...after] };
}

export function insertRows(data: TableData, at: number, count: number): TableData {
  if (at >= data.rows.length) return data; // the grid already shows empty rows there
  const rows = [...data.rows.slice(0, at), ...emptyRows(count, data.columns.length), ...data.rows.slice(at)];
  const shift = rowsInserted(at, count);
  return {
    ...data,
    rows,
    excluded: remapExcluded(data, (r, c) => [shift(r), c]),
    cellBackgrounds: remapCellBackgrounds(data, (r, c) => [shift(r), c]),
    cellFormulas: remapCellFormulas(data, (r, c) => [shift(r), c]),
    rowGroups: shiftRowGroupsForInsert(data.rowGroups, at, count),
    // An insert strictly inside the linked block tears it (only the anchor
    // could follow): the link goes, values stay — the same refusal class
    // as the multi-row sort refusal. At/above the anchor it shifts whole.
    linkedPaste:
      data.linkedPaste && data.linkedPaste.row < at && at < data.linkedPaste.row + data.linkedPaste.rows
        ? undefined
        : data.linkedPaste
          ? linkedPasteAfterInsert(data.linkedPaste, "row", at, count)
          : undefined,
  };
}

/** ── Sort rows by a column (seq 334) ────────────────────────────────────
 *  A user's sort of the table's rows by one data column's values: numeric
 *  values order numerically, other text lexically (numbers before text),
 *  blanks always last in both directions, ties keep their old order
 *  (stable). Excluded cells, cell backgrounds and a linked paste's row
 *  anchor follow their rows. Refused (the table comes back unchanged)
 *  where rowGroups bands tile the rows — sorting would tear a band's rows
 *  apart, so the user must remove the bands first. `rowsSortedMove`
 *  carries the same permutation as a TableMove, so point styles follow
 *  their rows; analyses re-run on the new row order like any edit. */

export type RowSortDirection = "asc" | "desc";

/** The old row indices in sorted order for `column`, or null when the sort
 *  is refused (no such data column, or rowGroups bands tile the rows). */
export function rowOrderForSort(data: TableData, column: number, direction: RowSortDirection): number[] | null {
  if (column < 1 || column >= data.columns.length) return null;
  if (data.rowGroups?.length) return null;
  // A multi-row linked paste is one block: only its anchor row could
  // follow the sort, scattering the rest — and a later refresh would
  // write source rows over unrelated rows. Refuse loudly instead
  // (hardening #139); a one-row link's anchor simply follows.
  if (data.linkedPaste && data.linkedPaste.rows > 1) return null;
  const num = (v: string | null | undefined) => {
    if (v == null || v.trim() === "") return null;
    const n = Number(v.trim().replace(/,/g, "."));
    return Number.isFinite(n) ? n : null;
  };
  const dir = direction === "desc" ? -1 : 1;
  return data.rows
    .map((_, r) => r)
    .sort((a, b) => {
      const va = data.rows[a]?.[column] ?? null;
      const vb = data.rows[b]?.[column] ?? null;
      const na = num(va);
      const nb = num(vb);
      const blankA = va == null || va.trim() === "";
      const blankB = vb == null || vb.trim() === "";
      if (blankA || blankB) {
        if (blankA && blankB) return a - b;
        return blankA ? 1 : -1; // blanks last, whichever way the sort runs
      }
      if (na !== null && nb !== null) return na !== nb ? dir * (na - nb) : a - b;
      if (na !== null || nb !== null) return dir * (na !== null ? -1 : 1);
      const text = String(va).localeCompare(String(vb), undefined, { numeric: true });
      return text !== 0 ? dir * text : a - b;
    });
}

/** The rows of `data` sorted by `column` (see above); unchanged when the
 *  sort is refused. */
export function sortRowsByColumn(data: TableData, column: number, direction: RowSortDirection): TableData {
  const order = rowOrderForSort(data, column, direction);
  if (!order) return data;
  // Already sorted (sweep 129 L4): the identity permutation returns
  // the data itself, so the store's identity guard makes it a no-op
  // instead of a dirty undo step that drops cached results.
  if (order.every((r, i) => r === i)) return data;
  const at = new Map(order.map((old, next) => [old, next]));
  return {
    ...data,
    rows: order.map((r) => data.rows[r]),
    excluded: remapExcluded(data, (r, c) => [at.get(r) ?? r, c]),
    cellBackgrounds: remapCellBackgrounds(data, (r, c) => [at.get(r) ?? r, c]),
    cellFormulas: remapCellFormulas(data, (r, c) => [at.get(r) ?? r, c]),
    linkedPaste: data.linkedPaste ? { ...data.linkedPaste, row: at.get(data.linkedPaste.row) ?? data.linkedPaste.row } : undefined,
  };
}

/** The TableMove a row sort carries: each old row's new index (null for a
 *  row the sort refused — none such exist, the sort keeps every row). */
export function rowsSortedMove(data: TableData, column: number, direction: RowSortDirection): TableMove {
  const order = rowOrderForSort(data, column, direction);
  if (!order) return {};
  const at = new Map(order.map((old, next) => [old, next]));
  return { rows: (r: number) => at.get(r) ?? null };
}

export function deleteRows(data: TableData, at: number, count: number): TableData {
  const rows = data.rows.filter((_, r) => r < at || r >= at + count);
  const shift = rowsDeleted(at, count);
  return {
    ...data,
    rows,
    excluded: remapExcluded(data, (r, c) => (shift(r) === null ? null : [shift(r)!, c])),
    cellBackgrounds: remapCellBackgrounds(data, (r, c) => (shift(r) === null ? null : [shift(r)!, c])),
    cellFormulas: remapCellFormulas(data, (r, c) => (shift(r) === null ? null : [shift(r)!, c])),
    rowGroups: shiftRowGroupsForDelete(data.rowGroups, at, count),
    // A deletion starting strictly inside the linked block tears it (the
    // span would outlive the block by the deleted rows): link goes.
    linkedPaste:
      data.linkedPaste && data.linkedPaste.row < at && at < data.linkedPaste.row + data.linkedPaste.rows
        ? undefined
        : data.linkedPaste
          ? linkedPasteAfterDelete(data.linkedPaste, "row", at, count)
          : undefined,
  };
}

/** Inserts `count` columns before column `at` (≥ 1), named for `type`. */
export function insertColumns(data: TableData, at: number, count: number, type: TableType): TableData {
  const columns = [...data.columns];
  columns.splice(at, 0, ...freshColumnNames(data.columns, type, count));
  const rows = data.rows.map((row) => {
    const next = [...row];
    next.splice(at, 0, ...Array<Cell>(count).fill(null));
    return next;
  });
  return {
    ...data,
    columns,
    rows,
    excluded: remapExcluded(data, (r, c) => [r, c >= at ? c + count : c]),
    cellBackgrounds: remapCellBackgrounds(data, (r, c) => [r, c >= at ? c + count : c]),
    cellFormulas: remapCellFormulas(data, (r, c) => [r, c >= at ? c + count : c]),
    // Interior column insert tears the block, as on rows (plane6 lane G).
    linkedPaste:
      data.linkedPaste && data.linkedPaste.col < at && at < data.linkedPaste.col + data.linkedPaste.cols
        ? undefined
        : data.linkedPaste
          ? linkedPasteAfterInsert(data.linkedPaste, "col", at, count)
          : undefined,
  };
}

/** The widths of `columns` alone: a column gone takes its width with it. */
function widthsOf(widths: TableData["widths"], columns: string[]): TableData["widths"] {
  const columnSet = new Set(columns);
  const kept = widths && Object.entries(widths).filter(([name]) => columnSet.has(name));
  return kept?.length ? Object.fromEntries(kept) : undefined;
}

/** The decimal settings of `columns` alone: a column gone takes its setting with it. */
function decimalsOf(decimals: TableData["decimals"], columns: string[]): TableData["decimals"] {
  const columnSet = new Set(columns);
  const kept = decimals && Object.entries(decimals).filter(([name]) => columnSet.has(name));
  return kept?.length ? Object.fromEntries(kept) : undefined;
}

/** The variable types of `columns` alone: a column gone takes its type with it. */
function variableTypesOfColumns(
  types: TableData["variableTypes"],
  columns: string[],
): TableData["variableTypes"] {
  const kept = types && Object.entries(types).filter(([name]) => columns.includes(name));
  return kept?.length ? Object.fromEntries(kept) : undefined;
}

/** The integer-entry declarations of `columns` alone (seq 337). */
function integerColumnsOfColumns(
  declared: TableData["integerColumns"],
  columns: string[],
): TableData["integerColumns"] {
  const kept = declared && Object.entries(declared).filter(([name]) => columns.includes(name));
  return kept?.length ? Object.fromEntries(kept) : undefined;
}

/** Whether column `c` takes integer entries only (seq 337). */
export function isIntegerColumn(data: TableData, c: number): boolean {
  const name = data.columns[c];
  return name !== undefined && data.integerColumns?.[name] === true;
}

/** Declares (or clears) integer-only entry on the column named `name`
 *  (seq 337). Keyed by name like `decimals`, so renames carry it. */
export function setIntegerColumn(data: TableData, name: string, on: boolean): TableData {
  if (!data.columns.includes(name)) return data;
  if (!on) {
    if (!data.integerColumns?.[name]) return data;
    const { [name]: _drop, ...rest } = data.integerColumns;
    return { ...data, integerColumns: Object.keys(rest).length ? rest : undefined };
  }
  if (data.integerColumns?.[name] === true) return data;
  return { ...data, integerColumns: { ...data.integerColumns, [name]: true } };
}

/** True when `value` (in stored point-decimal form) is an integer text. */
export const isIntegerText = (value: string): boolean => /^[+-]?\d+$/.test(value.trim());

/** True when `value` enters an integer column without any rounding: an
 *  integer text, or a numeric text whose value is already whole ("1.0",
 *  "1e3"). "1.5" is false — accepting it would mean rounding or storing
 *  a fraction in a whole-number column, both refused (seq 337). */
export const isIntegralEntry = (value: string): boolean => {
  const t = value.trim().replace(/,/g, ".");
  // Number() alone would take hex/binary/octal text ("0x10") as a whole
  // value; an integer column holds decimal entries (hardening #139).
  if (/^[+-]?0[xXbBoO]/.test(t)) return false;
  if (isIntegerText(t)) return true;
  // Validate the decimal/exponent text itself, never the rounded float:
  // Number("1e-324") is 0 and Number("1.0000000000000001") is 1, but the
  // stored text is a fraction either way. The value is
  // digits × 10^(exponent − fractionDigits); it is whole when that power
  // is non-negative, or the digits carry enough trailing zeros.
  const m = /^[+-]?(\d*)(?:\.(\d*))?(?:[eE]([+-]?\d+))?$/.exec(t);
  if (!m || (m[1] === "" && !m[2])) return false;
  const digits = (m[1] + (m[2] ?? "")).replace(/^0+/, "");
  if (digits === "") return true; // zero in any notation (0.0, 0e5, -0…10k)
  const shift = (m[3] ? Number(m[3]) : 0) - (m[2]?.length ?? 0);
  if (shift >= 0) return Number.isFinite(10 ** shift);
  return -shift < digits.length && /^0+$/.test(digits.slice(digits.length + shift));
};

/** The loud problem with entering `value` in column `c`, or null when the
 *  entry is allowed (blank always allowed; undeclared columns unrestricted).
 *  seq 337: never silently rounded — the caller refuses and says why. */
export function integerEntryProblem(data: TableData, c: number, value: string | null): string | null {
  if (value === null || value.trim() === "" || !isIntegerColumn(data, c)) return null;
  if (isIntegralEntry(value)) return null;
  return `“${value}” is not an integer — column “${data.columns[c]}” takes whole numbers only.`;
}

/** Every non-integer entry `block` would write into integer-declared
 *  columns, anchored at (r0, c0) — the paste-time twin of
 *  `integerEntryProblem` (seq 337). */
export function integerBlockProblems(
  data: TableData,
  r0: number,
  c0: number,
  block: Cell[][],
): { r: number; c: number; value: string; column: string }[] {
  const out: { r: number; c: number; value: string; column: string }[] = [];
  block.forEach((row, i) =>
    row.forEach((value, j) => {
      const c = c0 + j;
      // A whitespace-only cell is a blank (typing it succeeds), and a
      // calculated column's pasted value is recomputed away — neither
      // is refused here, mirroring `integerEntryProblem` + `finishEdit`.
      if (
        value !== null &&
        value.trim() !== "" &&
        isIntegerColumn(data, c) &&
        !isCalculatedColumn(data, data.columns[c] ?? "") &&
        !isIntegralEntry(value)
      )
        out.push({ r: r0 + i, c, value, column: data.columns[c]! });
    }),
  );
  return out;
}

/** The level orders of `columns` alone: a column gone takes its order with it. */
function levelOrderOfColumns(
  orders: TableData["levelOrder"],
  columns: string[],
): TableData["levelOrder"] {
  const kept = orders && Object.entries(orders).filter(([name]) => columns.includes(name));
  return kept?.length ? Object.fromEntries(kept) : undefined;
}

/** A name-keyed map carried through a rename (old name → new name): entries
 *  follow their column's new name; a key naming no surviving column goes
 *  with it, as in `widthsOf`. */
function renamedMap<T>(
  map: Record<string, T> | undefined,
  renamed: Record<string, string>,
  columns: string[],
): Record<string, T> | undefined {
  if (!map) return undefined;
  const out: Record<string, T> = {};
  for (const [name, value] of Object.entries(map)) {
    const next = renamed[name] ?? name;
    if (columns.includes(next)) out[next] = value;
  }
  return Object.keys(out).length ? out : undefined;
}

/** Deletes `count` columns from column `at` (≥ 1); at least one data column remains. */
export function deleteColumns(data: TableData, at: number, count: number): TableData {
  const n = Math.min(count, data.columns.length - 2);
  if (n <= 0) return data;
  const keep = (_: unknown, c: number) => c < at || c >= at + n;
  const columns = data.columns.filter(keep);
  return {
    ...data,
    columns,
    rows: data.rows.map((row) => row.filter(keep)),
    excluded: remapExcluded(data, (r, c) => (c < at ? [r, c] : c >= at + n ? [r, c - n] : null)),
    cellBackgrounds: remapCellBackgrounds(data, (r, c) => (c < at ? [r, c] : c >= at + n ? [r, c - n] : null)),
    cellFormulas: remapCellFormulas(data, (r, c) => (c < at ? [r, c] : c >= at + n ? [r, c - n] : null)),
    widths: widthsOf(data.widths, columns),
    decimals: decimalsOf(data.decimals, columns),
    integerColumns: integerColumnsOfColumns(data.integerColumns, columns),
    variableTypes: variableTypesOfColumns(data.variableTypes, columns),
    // The X column's format goes with it: what was X is a Y column now.
    xFormat: at <= 1 && at + n > 1 ? undefined : data.xFormat,
    // A deleted row-label source goes with its column.
    labelVariable: data.labelVariable !== undefined && columns.includes(data.labelVariable) ? data.labelVariable : undefined,
    levelOrder: levelOrderOfColumns(data.levelOrder, columns),
    // Interior column delete tears the block, as on rows (plane6 lane G).
    linkedPaste:
      data.linkedPaste && data.linkedPaste.col < at && at < data.linkedPaste.col + data.linkedPaste.cols
        ? undefined
        : data.linkedPaste
          ? linkedPasteAfterDelete(data.linkedPaste, "col", at, n)
          : undefined,
    // A deleted calculated variable goes with its column; a formula that
    // used a deleted source keeps its text and reads as an error until it
    // is edited or removed (the recompute names the missing variable).
    calculated: (data.calculated ?? []).filter((v) => columns.includes(v.name)).length
      ? (data.calculated ?? []).filter((v) => columns.includes(v.name))
      : undefined,
  };
}

/** Reorders the table's columns to `order` (a permutation of 0..n-1): every
 *  row's cells, the excluded cells and the linked paste's anchor follow
 *  their column. Widths and calculated variables are keyed by column name,
 *  so they need no remap. Anything but a permutation returns the table
 *  unchanged. (Data-set manager, seq 309: a reorder moves a set's block.) */
export function permuteColumns(data: TableData, order: number[]): TableData {
  if (
    order.length !== data.columns.length ||
    new Set(order).size !== order.length ||
    order.some((c) => !Number.isInteger(c) || c < 0 || c >= data.columns.length)
  )
    return data;
  const at = (c: number) => order.indexOf(c);
  return {
    ...data,
    columns: order.map((c) => data.columns[c]),
    rows: data.rows.map((row) => order.map((c) => row[c] ?? null)),
    excluded: remapExcluded(data, (r, c) => [r, at(c)]),
    cellBackgrounds: remapCellBackgrounds(data, (r, c) => [r, at(c)]),
    cellFormulas: remapCellFormulas(data, (r, c) => [r, at(c)]),
    // The link survives only when the block itself moves whole, in order:
    // a permutation that scatters or reorders its columns tears the span
    // (plane6 lane G) — values stay, the link goes.
    linkedPaste: data.linkedPaste
      ? Array.from({ length: data.linkedPaste.cols }, (_, i) => at(data.linkedPaste!.col + i) === at(data.linkedPaste!.col) + i).every(Boolean)
        ? { ...data.linkedPaste, col: at(data.linkedPaste.col) }
        : undefined
      : undefined,
  };
}

/** Deletes the columns at `columns` (any set, in any order): every row's
 *  cells, the excluded cells, the widths and the linked paste follow — a
 *  link anchored in a deleted column goes, as on a delete. At least one
 *  data column remains. (Data-set manager, seq 309: a remove drops a set's
 *  columns, which need not sit together.) */
export function dropColumns(data: TableData, columns: number[]): TableData {
  const drop = new Set(columns.filter((c) => c >= 1 && c < data.columns.length));
  if (drop.size === 0 || data.columns.length - 1 - drop.size < 1) return data;
  const kept: number[] = [];
  data.columns.forEach((_, c) => {
    if (!drop.has(c)) kept.push(c);
  });
  const at = (c: number) => kept.indexOf(c);
  const nextColumns = kept.map((c) => data.columns[c]);
  return {
    ...data,
    columns: nextColumns,
    rows: data.rows.map((row) => kept.map((c) => row[c] ?? null)),
    excluded: remapExcluded(data, (r, c) => {
      const to = at(c);
      return to < 0 ? null : [r, to];
    }),
    cellBackgrounds: remapCellBackgrounds(data, (r, c) => {
      const to = at(c);
      return to < 0 ? null : [r, to];
    }),
    cellFormulas: remapCellFormulas(data, (r, c) => {
      const to = at(c);
      return to < 0 ? null : [r, to];
    }),
    widths: widthsOf(data.widths, nextColumns),
    decimals: decimalsOf(data.decimals, nextColumns),
    integerColumns: integerColumnsOfColumns(data.integerColumns, nextColumns),
    variableTypes: variableTypesOfColumns(data.variableTypes, nextColumns),
    // The X column's format goes with it: what was X is a Y column now.
    xFormat: drop.has(1) ? undefined : data.xFormat,
    // A deleted row-label source goes with its column.
    labelVariable: data.labelVariable !== undefined && nextColumns.includes(data.labelVariable) ? data.labelVariable : undefined,
    levelOrder: levelOrderOfColumns(data.levelOrder, nextColumns),
    // The link survives only when every block column survives, together
    // and in order; dropping a non-anchor block column tears the span
    // (plane6 lane G) — values stay, the link goes.
    linkedPaste: data.linkedPaste
      ? at(data.linkedPaste.col) < 0 ||
        !Array.from({ length: data.linkedPaste.cols }, (_, i) => at(data.linkedPaste!.col + i) === at(data.linkedPaste!.col) + i).every(Boolean)
        ? undefined
        : { ...data.linkedPaste, col: at(data.linkedPaste.col) }
      : undefined,
    // A deleted calculated variable goes with its column; a formula that
    // used a deleted source keeps its text and reads as an error until it
    // is edited or removed (the recompute names the missing variable).
    calculated: (data.calculated ?? []).filter((v) => nextColumns.includes(v.name)).length
      ? (data.calculated ?? []).filter((v) => nextColumns.includes(v.name))
      : undefined,
  };
}

/** Moves `map[from]` to `map[to]` (widths are keyed by column name). */
function renameKey<T>(map: Record<string, T> | undefined, from: string, to: string): Record<string, T> | undefined {
  if (!map || map[from] === undefined) return map;
  const { [from]: value, ...rest } = map;
  return { ...rest, [to]: value };
}

/** Renames column `c`, carrying its width and its variable type over — and, for a Multiple
 *  Variables table, carrying the rename through its calculated variables'
 *  formulas, so `=A + B` still reads `A` after `A` becomes `Dose`. */
export function renameColumn(data: TableData, c: number, name: string): TableData {
  const old = data.columns[c];
  if (!name || name === old || data.columns.includes(name)) return data;
  const next = {
    ...data,
    // Sweep 122: renaming column 0 spends the imported heading, so
    // renaming back to "Title" cannot resurrect it on export.
    ...(c === 0 ? { rowTitleHeader: undefined } : {}),
    columns: data.columns.map((n, i) => (i === c ? name : n)),
    widths: renameKey(data.widths, old, name),
    decimals: renameKey(data.decimals, old, name),
    integerColumns: renameKey(data.integerColumns, old, name),
    variableTypes: renameKey(data.variableTypes, old, name),
    labelVariable: data.labelVariable === old ? name : data.labelVariable,
    levelOrder: renameKey(data.levelOrder, old, name),
  };
  return renameCalculatedReferences(next, old, name);
}

/** Names pasted onto the columns (Paste Column Names): a copied row or column of `text`,
 *  given in order from column `from` rightwards, one per column (on a grouped table, per
 *  group after its lead columns); an empty one keeps its column's name. Columns are added
 *  for names beyond the last, except on a grouped table, whose groups come from its Groups
 *  panel (`unplaced`). Refused (`problem`, said) where two columns would share a name, or a
 *  group's would hold ":" (which parts a group from its sub-column, "A:Y1"). */
export function pasteNames(
  data: TableData,
  type: TableType,
  from: number,
  text: string,
): { data: TableData; renamed: Record<string, string>; unplaced: number } | { problem: string } {
  let block: Cell[][];
  try {
    block = parseTSV(text, true);
  } catch (err) {
    return { problem: err instanceof Error ? err.message : "The clipboard text couldn't be read as cells." };
  }
  const names = block.length === 1 ? block[0] : block.map((row) => row[0] ?? null);
  // What each name goes to: a column, or a grouped table's group (its key, as "A").
  // A nested table pastes onto its groups too (its menu offers "Paste Group
  // Names" there) — isGrouped alone is false for one, so its sub-columns
  // would take the bare names and lose their Group:Subgroup:Replicate shape.
  const grouped = isGrouped(data) || isNested(data);
  const lead = grouped ? leadOf(data) : data.columns.length;
  const slots = [...data.columns.slice(0, lead), ...new Set(data.columns.slice(lead).map(seriesKeyOf))];
  const start = from < lead ? from : slots.indexOf(seriesKeyOf(data.columns[from]), lead);
  const room = grouped ? slots.length - start : names.length;
  const given = [...slots];
  names.slice(0, room).forEach((name, i) => (given[start + i] = name ?? given[start + i]));
  const fresh = freshColumnNames(data.columns, type, given.length - slots.length);
  const final = given.map((name, i) => name ?? fresh[i - slots.length]);
  // Lead columns and groups are named apart ("X" and the group "X" make "X" and "X:Y1").
  for (const part of [final.slice(0, lead), final.slice(lead)]) {
    const clash = part.find((name, i) => part.indexOf(name) !== i);
    if (clash !== undefined) return { problem: `Two columns would both be named “${clash}”.` };
  }
  const colon = grouped && final.slice(lead).find((name) => name.includes(":"));
  if (colon) return { problem: `A group's name can't hold “:”, as “${colon}” does.` };
  // Lead and group renames stay apart: one map would merge a lead "X" and a
  // group "X" into a single entry, cross-renaming whichever it didn't name.
  const leadRenamed = Object.fromEntries(
    slots.slice(0, lead).flatMap((old, i) => (final[i] === old ? [] : [[old, final[i]]])),
  );
  const groupRenamed = Object.fromEntries(
    slots.slice(lead).flatMap((old, i) => (final[lead + i] === old ? [] : [[old, final[lead + i]]])),
  );
  const renamed = { ...leadRenamed, ...groupRenamed };
  const unplaced = Math.max(0, names.length - room);
  if (!Object.keys(renamed).length && final.length === slots.length) return { data, renamed, unplaced };
  const toLead = (name: string) => leadRenamed[name] ?? name;
  const toGroup = (name: string) => groupRenamed[name] ?? name;
  const columns = [
    ...data.columns.map((n, c) => (c < lead ? toLead(n) : toGroup(seriesKeyOf(n)) + n.slice(n.indexOf(":")))),
    ...final.slice(slots.length),
  ];
  const newName = new Map(data.columns.map((n, c) => [n, columns[c]]));
  // The per-column metadata rides the rename, keyed by the new full name —
  // widths alone used to, leaving decimals, types, labels, level orders and
  // calculated formulas pointing at names the table no longer has.
  const remapKeys = <T>(map: Record<string, T> | undefined) =>
    map && Object.fromEntries(Object.entries(map).map(([n, v]) => [newName.get(n) ?? n, v]));
  const withCalculated = renameCalculatedReferencesMany(data, newName);
  return {
    data: {
      ...withCalculated,
      // Sweep 122: pasting a new name onto column 0 spends the imported
      // row-title heading (see renameColumn).
      ...(columns[0] !== data.columns[0] ? { rowTitleHeader: undefined } : {}),
      columns,
      // Added columns start empty.
      rows:
        columns.length > data.columns.length
          ? data.rows.map((row) => [...row, ...Array<Cell>(Math.max(0, columns.length - row.length)).fill(null)])
          : data.rows,
      widths: remapKeys(data.widths),
      decimals: remapKeys(data.decimals),
      integerColumns: remapKeys(data.integerColumns),
      variableTypes: remapKeys(data.variableTypes),
      labelVariable:
        data.labelVariable === undefined ? undefined : (newName.get(data.labelVariable) ?? data.labelVariable),
      levelOrder: remapKeys(data.levelOrder),
    },
    renamed,
    unplaced,
  };
}

/** Renames a group of a grouped table: its shared prefix across all its sub-columns. */
export function renameGroup(data: TableData, oldKey: string, newKey: string): TableData {
  if (!newKey || newKey === oldKey || newKey.includes(":") || data.columns.some((n) => seriesKeyOf(n) === newKey)) {
    return data;
  }
  const rename = (n: string) => (seriesKeyOf(n) === oldKey && n.includes(":") ? newKey + n.slice(n.indexOf(":")) : n);
  const widths = data.widths && Object.fromEntries(Object.entries(data.widths).map(([n, w]) => [rename(n), w]));
  const decimals =
    data.decimals && Object.fromEntries(Object.entries(data.decimals).map(([n, d]) => [rename(n), d]));
  // The integer declaration follows the new full names too (plane6 lane G):
  // leaving it keyed by the old names silently disarmed the guard. The
  // variable types and level orders are keyed by full column name as well
  // (sweep 138): leaving them behind silently dropped a manual type (and
  // its level order) from every renamed sub-column.
  const integerColumns =
    data.integerColumns && Object.fromEntries(Object.entries(data.integerColumns).map(([n, v]) => [rename(n), v]));
  const variableTypes =
    data.variableTypes && Object.fromEntries(Object.entries(data.variableTypes).map(([n, v]) => [rename(n), v]));
  const levelOrder =
    data.levelOrder && Object.fromEntries(Object.entries(data.levelOrder).map(([n, v]) => [rename(n), v]));
  return {
    ...data,
    columns: data.columns.map(rename),
    widths,
    decimals,
    integerColumns,
    variableTypes,
    levelOrder,
    labelVariable: data.labelVariable === undefined ? undefined : rename(data.labelVariable),
  };
}

/** Renames one subgroup of one group of a nested table ("A:S1:R1" → "A:Mouse 1:R1"):
 *  the subgroup's name within its group only — every group has its own "S1". */
export function renameSubgroup(data: TableData, groupKey: string, oldSub: string, newSub: string): TableData {
  const parts = (n: string) => n.split(":");
  const isSub = (n: string) => parts(n).length === 3 && parts(n)[0] === groupKey;
  if (
    !newSub ||
    newSub === oldSub ||
    newSub.includes(":") ||
    data.columns.some((n) => isSub(n) && parts(n)[1] === newSub)
  ) {
    return data;
  }
  const rename = (n: string) =>
    isSub(n) && parts(n)[1] === oldSub ? `${groupKey}:${newSub}:${parts(n)[2]}` : n;
  const widths = data.widths && Object.fromEntries(Object.entries(data.widths).map(([n, w]) => [rename(n), w]));
  const decimals =
    data.decimals && Object.fromEntries(Object.entries(data.decimals).map(([n, d]) => [rename(n), d]));
  // The integer declaration follows the new full names too (plane6 lane G),
  // as do the name-keyed variable types and level orders (sweep 138).
  const integerColumns =
    data.integerColumns && Object.fromEntries(Object.entries(data.integerColumns).map(([n, v]) => [rename(n), v]));
  const variableTypes =
    data.variableTypes && Object.fromEntries(Object.entries(data.variableTypes).map(([n, v]) => [rename(n), v]));
  const levelOrder =
    data.levelOrder && Object.fromEntries(Object.entries(data.levelOrder).map(([n, v]) => [rename(n), v]));
  return {
    ...data,
    columns: data.columns.map(rename),
    widths,
    decimals,
    integerColumns,
    variableTypes,
    levelOrder,
    labelVariable: data.labelVariable === undefined ? undefined : rename(data.labelVariable),
  };
}

/** Renames one subcolumn of a grouped or nested table by its title
 *  (seq 335): the part after the last ":" of column `c`'s name ("A:Y1" →
 *  "A:Replicate 1", "A:S1:R1" → "A:S1:Rep A"). The group (and subgroup)
 *  parts stay, so the table's structure is untouched; the column's width,
 *  decimal places, integer declaration, variable type and level order
 *  follow the new full name (sweep 138).
 *  Returns the table unchanged for a title that is blank, holds ":", is
 *  already the title, or would duplicate another column's full name. */
export function renameSubcolumn(data: TableData, c: number, title: string): TableData {
  if (c < 1) return data; // the row-title column has no subcolumn (hardening #139)
  const name = data.columns[c];
  if (name === undefined || !name.includes(":")) return data;
  const clean = title.trim();
  if (!clean || clean.includes(":")) return data;
  const next = name.slice(0, name.lastIndexOf(":") + 1) + clean;
  if (next === name || data.columns.includes(next)) return data;
  return {
    ...data,
    columns: data.columns.map((n, i) => (i === c ? next : n)),
    widths: renameKey(data.widths, name, next),
    decimals: renameKey(data.decimals, name, next),
    integerColumns: renameKey(data.integerColumns, name, next),
    variableTypes: renameKey(data.variableTypes, name, next),
    levelOrder: renameKey(data.levelOrder, name, next),
    labelVariable: data.labelVariable === name ? next : data.labelVariable,
  };
}

/** A summary error subcolumn's suffix: `_SD`, `_SEM` or `_SE` (Prism's
 *  YFormats SDN/SEN/SD/SE name them so on import — see src/lib/pzfx.ts). */
const SUMMARY_ERROR_SUFFIXES = ["_SD", "_SEM", "_SE"] as const;

/** The error suffix a format's columns carry: `_SD` for SD, `_SEM` for SEM. */
const errorSuffix = (format: TableErrorFormat) => (format === "sd" ? "_SD" : "_SEM");

/**
 * A table's error format, changed: the format is recorded, and its summary
 * error subcolumns are renamed to match (`A_SD` → `A_SEM`, values untouched)
 * — Prism's "you entered SD but the table is formatted for SEM" switch. A
 * rename that would collide with a column already there is skipped, so no
 * column ever loses its name to another. Returns the table unchanged when
 * the format already holds and every error column already matches, so the
 * switch leaves no undo entry behind.
 */
export function changeErrorFormat(data: TableData, format: TableErrorFormat): TableData {
  const target = errorSuffix(format);
  const columns = data.columns.map((name) => {
    const hit = SUMMARY_ERROR_SUFFIXES.find((s) => name.endsWith(s));
    if (!hit || hit === target) return name;
    const next = name.slice(0, -hit.length) + target;
    return data.columns.includes(next) ? name : next;
  });
  const renamed = columns.some((c, i) => c !== data.columns[i]);
  if (tableErrorFormat(data) === format && !renamed) return data;
  return { ...data, errorFormat: format, columns };
}

/** What an XY table's X column holds — "numbers" when nothing is recorded. */
export const xFormatOf = (data: TableData): XColumnFormat =>
  data.xFormat === undefined ? "numbers" : data.xFormat;

/**
 * An XY table's X format, changed (Prism 11, seq 332): the format is
 * recorded, and the conversion with it when one is given. Switching back to
 * numbers clears the format but keeps the conversion, so switching back to
 * dates restores the units and start date. The cells are never touched — a
 * date column switched to numbers still holds its date text, and switching
 * back re-reads it. Returns the table unchanged when nothing would change,
 * so the switch leaves no undo entry behind.
 */
export function changeXFormat(data: TableData, format: XColumnFormat, conversion?: XConversion): TableData {
  if (!isXColumnFormat(format)) return data;
  const nextConversion = conversion === undefined ? data.xConversion : conversion;
  if (xFormatOf(data) === format && sameConversion(data.xConversion, nextConversion)) return data;
  return {
    ...data,
    xFormat: format === "numbers" ? undefined : format,
    xConversion: nextConversion,
  };
}

/**
 * An XY table's X conversion, changed (units, start date, day-first): only
 * the conversion moves, never the format or the cells. Returns the table
 * unchanged when the conversion already holds, so the change leaves no undo
 * entry behind.
 */
export function changeXConversion(data: TableData, conversion: XConversion): TableData {
  if (sameConversion(data.xConversion, conversion)) return data;
  return { ...data, xConversion: { ...conversion } };
}

/** A grouped table's group names, in run order (duplicates kept). */
export function groupRunKeys(columns: string[], lead: number): string[] {
  return groupRuns(columns.slice(lead)).map((r) => r.name);
}

/** Changes how many groups and sub-columns a grouped table has. Every value stays
 *  in its group and sub-column (with its exclusion); groups keep their
 *  names; only groups or sub-columns beyond the new counts are dropped.
 *  Format-aware: a summary table's sub-columns keep their summary names
 *  ("A:Mean"…), so a load-time rebuild or a group-count change never renames
 *  them back to "A:Y1" (the name-based mapping then still finds them).
 *  Run-aware: the mapping is by (name, occurrence), so two same-named groups
 *  keep their own values instead of both reading the first group's. */
export function regroupTable(
  data: TableData,
  groups: number,
  replicates: number,
  type: "grouped" | "xy" = "grouped",
): TableData {
  // An XY table's X stays before its data sets; a table of summaries' have their three.
  const lead = type === "xy" ? 2 : 1;
  const subs = data.summary ? 3 : replicates;
  const keys = groupRunKeys(data.columns, lead).slice(0, groups);
  // A new group takes the letter of its place (C for the third), or the next free one.
  for (let i = keys.length; keys.length < groups; i++) if (!keys.includes(columnLetter(i))) keys.push(columnLetter(i));
  const rebuilt = [
    ...data.columns.slice(0, lead),
    ...subColumns(keys, subs, data.summary ? (data.summary === "sd" ? "mean-sd-n" : "mean-sem-n") : summaryFormatOf(data)),
  ];
  // Renamed display suffixes survive the rebuild (Med #55): the slot at
  // the same group-run index and sub-column index keeps its old name
  // when the run keeps its key — its values then map by name below
  // instead of dropping, and the user's title ("A:Average") is not
  // silently reset to "A:Mean". (Absolute-position reuse would misname
  // slots when the sub-column count changes.)
  // Summary formats only: a replicates table's canonical Y-names ARE the
  // slot identity, and a gapped name ("A:Y3" with no "A:Y2") must still
  // drop-and-warn on rebuild rather than ride into the Y2 slot.
  const runs = groupRuns(data.columns.slice(lead));
  const keepDisplay = data.summary !== undefined || summaryFormatOf(data) !== "replicates";
  const columns = rebuilt.map((name, c) => {
    if (c < lead || !keepDisplay) return name;
    const run = runs[Math.floor((c - lead) / subs)];
    if (!run || run.name !== seriesKeyOf(name)) return name;
    const oldIdx = run.columns[(c - lead) % subs];
    return oldIdx !== undefined ? (data.columns[lead + oldIdx] ?? name) : name;
  });
  // Occurrence-aware mapping: the n-th column of a name maps to the n-th
  // column of that name in the old table (and back), so duplicate-named
  // groups keep their own values instead of both reading the first group's.
  // Positions are indexed once per name: counting occurrences and searching
  // per column made a wide table's rebuild quadratic in its column count.
  const byOccurrence = (fromNames: string[], toNames: string[]): number[] => {
    const positions = new Map<string, number[]>();
    toNames.forEach((n, i) => {
      const list = positions.get(n);
      if (list) list.push(i);
      else positions.set(n, [i]);
    });
    const counted = new Map<string, number>();
    return fromNames.map((n) => {
      const occurrence = counted.get(n) ?? 0;
      counted.set(n, occurrence + 1);
      return positions.get(n)?.[occurrence] ?? -1;
    });
  };
  const fromMapped = byOccurrence(columns, data.columns);
  const from = columns.map((_, c) => (c < lead ? c : fromMapped[c]));
  const toMapped = byOccurrence(data.columns, columns);
  const to = (c: number): number => (c < lead ? c : toMapped[c]);
  return {
    ...data,
    columns,
    rows: data.rows.map((row) => from.map((c) => (c < 0 ? null : (row[c] ?? null)))),
    groups,
    replicates: subs,
    excluded: remapExcluded(data, (r, c) => (to(c) < 0 ? null : [r, to(c)])),
    cellBackgrounds: remapCellBackgrounds(data, (r, c) => (to(c) < 0 ? null : [r, to(c)])),
    cellFormulas: remapCellFormulas(data, (r, c) => (to(c) < 0 ? null : [r, to(c)])),
    widths: widthsOf(data.widths, columns),
    decimals: decimalsOf(data.decimals, columns),
    // Regrouping rebuilds the columns, but the link's anchor is a position
    // (seq 168): it stays where it was, and a refresh re-pastes the source
    // into that same region — values keep their slots, as they do here.
  };
}

/** The valued columns regrouping to these counts would drop (a group or
 *  sub-column beyond them holding a value) — the names, so a load can warn
 *  about them instead of losing them silently. */
export function regroupDropped(data: TableData, groups: number, replicates: number, type: "grouped" | "xy" = "grouped"): string[] {
  const kept = new Set(regroupTable(data, groups, replicates, type).columns);
  return data.columns.filter((name, c) => !kept.has(name) && data.rows.some((row) => row[c]));
}

/** Switches a grouped table's sub-column format (raw replicates, or
 *  pre-calculated summaries). Unlike `regroupTable`'s name-based mapping —
 *  which would drop every value on a rename, since no "A:Mean" is ever an
 *  "A:Y1" — this rebuilds positionally: every value stays in its group's
 *  slot, so switching formats never moves a value, and narrowing to a
 *  shorter format drops only the slots past its width. */
export function applySummaryFormat(data: TableData, format: SummaryFormat): TableData {
  const groups = data.groups!;
  const oldWidth = data.replicates!;
  const newWidth = format === "replicates" ? oldWidth : summarySubcolumns(format).length;
  const keys = groupRunKeys(data.columns, 1).slice(0, groups);
  for (let i = keys.length; keys.length < groups; i++) if (!keys.includes(columnLetter(i))) keys.push(columnLetter(i));
  const columns = ["Title", ...subColumns(keys, newWidth, format)];
  // Slot (group, position within the group) of a column, in the old width and
  // in the new one: a value stays in its group's slot when the format changes.
  const oldSlot = (c: number): [number, number] => [Math.floor((c - 1) / oldWidth), (c - 1) % oldWidth];
  const newSlot = (c: number): [number, number] => [Math.floor((c - 1) / newWidth), (c - 1) % newWidth];
  const at = (c: number): number | null => {
    const [g, s] = oldSlot(c);
    return s < newWidth ? 1 + g * newWidth + s : null;
  };
  return {
    ...data,
    columns,
    rows: data.rows.map((row) =>
      columns.map((_, c) => {
        if (c === 0) return row[0] ?? null;
        const [g, s] = newSlot(c);
        const from = 1 + g * oldWidth + s;
        // A new slot past the old width holds nothing — never the next
        // group's value (widening 2 → 3 must leave the N slot empty).
        return s < oldWidth && from < data.columns.length ? (row[from] ?? null) : null;
      }),
    ),
    replicates: newWidth,
    summaryFormat: format === "replicates" ? undefined : format,
    excluded: remapExcluded(data, (r, c) => {
      const to = c === 0 ? 0 : at(c);
      return to === null ? null : [r, to];
    }),
    cellBackgrounds: remapCellBackgrounds(data, (r, c) => {
      const to = c === 0 ? 0 : at(c);
      return to === null ? null : [r, to];
    }),
    cellFormulas: remapCellFormulas(data, (r, c) => {
      const to = c === 0 ? 0 : at(c);
      return to === null ? null : [r, to];
    }),
    widths: widthsOf(data.widths, columns),
    decimals: decimalsOf(data.decimals, columns),
    // A format switch rebuilds the sub-columns, but the link's anchor is a
    // position (seq 168): it stays where it was.
  };
}

/** Whether switching to `format` deletes a value: a sub-column past the new
 *  format's width holding one (same width, or widening, never does). */
export function applySummaryFormatLoses(data: TableData, format: SummaryFormat): boolean {
  const oldWidth = data.replicates!;
  const newWidth = format === "replicates" ? oldWidth : summarySubcolumns(format).length;
  if (newWidth >= oldWidth) return false;
  return data.columns.some(
    (_, c) => c >= 1 && (c - 1) % oldWidth >= newWidth && data.rows.some((row) => row[c]),
  );
}

/** Switches an XY table's Y sub-column format (raw replicates, or
 *  pre-calculated summaries) — the XY twin of `applySummaryFormat`.
 *  An XY table's Y data sets sit after its X column (lead 2), or right
 *  after Title when the X is itself grouped-shaped (lead 1, pre-1.0.9
 *  files). A table with one column per Y data set has no sets yet: each
 *  Y column becomes a set of its own (its name, sanitised the way
 *  `replicateXY` names sets), so picking a summary format on it widens
 *  each set to the format's width instead of failing. Positional, like
 *  the grouped version: every value stays in its data set's slot, and
 *  narrowing to a shorter format drops only the slots past its width. */
export function applySummaryFormatXY(data: TableData, format: SummaryFormat): TableData {
  const lead = data.columns[1]?.includes(":") ? 1 : 2;
  const oldWidth = data.replicates ?? 1;
  const newWidth = format === "replicates" ? oldWidth : summarySubcolumns(format).length;
  // The data sets' keys: the grouped runs when the table already has
  // sets, else one set per Y column (sanitised set names).
  let keys: string[];
  if (data.groups && data.replicates) {
    keys = groupRunKeys(data.columns, lead).slice(0, data.groups);
    for (let i = keys.length; keys.length < data.groups; i++)
      if (!keys.includes(columnLetter(i))) keys.push(columnLetter(i));
  } else {
    keys = [];
    const ys = data.columns.slice(lead);
    ys.forEach((n, i) => {
      let name = n === columnLabel("xy", i + 1) ? columnLetter(i) : n.replaceAll(":", "-");
      for (let k = i; keys.includes(name) || ys.slice(i + 1).includes(name); k++) name = columnLetter(k + 1);
      keys.push(name);
    });
  }
  const columns = [...data.columns.slice(0, lead), ...subColumns(keys, newWidth, format)];
  const at = (c: number): number | null => {
    const slot = c - lead;
    const g = Math.floor(slot / oldWidth);
    const s = slot % oldWidth;
    return s < newWidth ? lead + g * newWidth + s : null;
  };
  return {
    ...data,
    columns,
    rows: data.rows.map((row) =>
      columns.map((_, c) => {
        if (c < lead) return row[c] ?? null;
        const slot = c - lead;
        const g = Math.floor(slot / newWidth);
        const s = slot % newWidth;
        const from = lead + g * oldWidth + s;
        // A new slot past the old width holds nothing — never the next
        // data set's value (widening 2 → 3 must leave the N slot empty).
        return s < oldWidth && from < data.columns.length ? (row[from] ?? null) : null;
      }),
    ),
    groups: keys.length,
    replicates: newWidth,
    summaryFormat: format === "replicates" ? undefined : format,
    excluded: remapExcluded(data, (r, c) => {
      if (c < lead) return [r, c];
      const to = at(c);
      return to === null ? null : [r, to];
    }),
    cellBackgrounds: remapCellBackgrounds(data, (r, c) => {
      if (c < lead) return [r, c];
      const to = at(c);
      return to === null ? null : [r, to];
    }),
    cellFormulas: remapCellFormulas(data, (r, c) => {
      if (c < lead) return [r, c];
      const to = at(c);
      return to === null ? null : [r, to];
    }),
    widths: widthsOf(data.widths, columns),
    decimals: decimalsOf(data.decimals, columns),
  };
}

/** Whether switching an XY table to `format` deletes a value: a
 *  sub-column past the new format's width holding one. */
export function applySummaryFormatXYLoses(data: TableData, format: SummaryFormat): boolean {
  const lead = data.columns[1]?.includes(":") ? 1 : 2;
  const oldWidth = data.replicates ?? 1;
  const newWidth = format === "replicates" ? oldWidth : summarySubcolumns(format).length;
  if (newWidth >= oldWidth) return false;
  return data.columns.some(
    (_, c) => c >= lead && (c - lead) % oldWidth >= newWidth && data.rows.some((row) => row[c]),
  );
}

/** Switches a nested table's sub-column format (raw replicates, or
 *  pre-calculated summaries) — the nested twin of `applySummaryFormat`.
 *  Every subgroup of every group gets the format's sub-columns
 *  ("A:S1:Mean", "A:S1:SD", "A:S1:N"), positional like the others: a
 *  value stays in its (group, subgroup) slot, and narrowing drops only
 *  the slots past the new width. */
export function applySummaryFormatNested(data: TableData, format: SummaryFormat): TableData {
  const groups = data.groups!;
  const subgroups = data.subgroups!;
  const oldWidth = data.replicates!;
  const newWidth = format === "replicates" ? oldWidth : summarySubcolumns(format).length;
  const keys = [...new Set(data.columns.slice(1).map(seriesKeyOf))].slice(0, groups);
  for (let i = keys.length; keys.length < groups; i++) if (!keys.includes(columnLetter(i))) keys.push(columnLetter(i));
  const subsOf = (key: string): string[] => {
    const subs = [
      ...new Set(
        data.columns
          .slice(1)
          .filter((n) => seriesKeyOf(n) === key)
          .map((n) => n.split(":")[1] ?? ""),
      ),
    ].filter(Boolean);
    for (let i = subs.length; subs.length < subgroups; i++) if (!subs.includes(`S${i + 1}`)) subs.push(`S${i + 1}`);
    return subs.slice(0, subgroups);
  };
  const names = (key: string, sub: string): string[] =>
    format === "replicates"
      ? Array.from({ length: newWidth }, (_, r) => `${key}:${sub}:R${r + 1}`)
      : summarySubcolumns(format).map((s) => `${key}:${sub}:${s}`);
  const columns = ["Title", ...keys.flatMap((key) => subsOf(key).flatMap((sub) => names(key, sub)))];
  const perGroup = subgroups * oldWidth;
  const newPerGroup = subgroups * newWidth;
  const at = (c: number): number | null => {
    const slot = c - 1;
    const g = Math.floor(slot / perGroup);
    const rem = slot % perGroup;
    const s = Math.floor(rem / oldWidth);
    const r = rem % oldWidth;
    return r < newWidth ? 1 + g * newPerGroup + s * newWidth + r : null;
  };
  return {
    ...data,
    columns,
    rows: data.rows.map((row) =>
      columns.map((_, c) => {
        if (c === 0) return row[0] ?? null;
        const slot = c - 1;
        const g = Math.floor(slot / newPerGroup);
        const rem = slot % newPerGroup;
        const s = Math.floor(rem / newWidth);
        const r = rem % newWidth;
        const from = 1 + g * perGroup + s * oldWidth + r;
        // A new slot past the old width holds nothing — never the next
        // subgroup's value (widening 2 → 3 must leave the N slot empty).
        return r < oldWidth && from < data.columns.length ? (row[from] ?? null) : null;
      }),
    ),
    groups,
    subgroups,
    replicates: newWidth,
    summaryFormat: format === "replicates" ? undefined : format,
    excluded: remapExcluded(data, (r, c) => {
      const to = c === 0 ? 0 : at(c);
      return to === null ? null : [r, to];
    }),
    cellBackgrounds: remapCellBackgrounds(data, (r, c) => {
      const to = c === 0 ? 0 : at(c);
      return to === null ? null : [r, to];
    }),
    cellFormulas: remapCellFormulas(data, (r, c) => {
      const to = c === 0 ? 0 : at(c);
      return to === null ? null : [r, to];
    }),
    widths: widthsOf(data.widths, columns),
    decimals: decimalsOf(data.decimals, columns),
  };
}

/** Whether switching a nested table to `format` deletes a value. */
export function applySummaryFormatNestedLoses(data: TableData, format: SummaryFormat): boolean {
  const oldWidth = data.replicates!;
  const newWidth = format === "replicates" ? oldWidth : summarySubcolumns(format).length;
  if (newWidth >= oldWidth) return false;
  return data.columns.some(
    (_, c) => c >= 1 && (c - 1) % oldWidth >= newWidth && data.rows.some((row) => row[c]),
  );
}
export function replicateXY(data: TableData, replicates: number): { data: TableData; renamed: Record<string, string> } {
  const renamed: Record<string, string> = {};
  if (isGrouped(data)) {
    if (replicates > 1) return { data: regroupTable(data, data.groups!, replicates, "xy"), renamed };
    const one = regroupTable(data, data.groups!, 1, "xy");
    const columns = one.columns.map((n, c) => (c < 2 ? n : seriesKeyOf(n)));
    one.columns.forEach((n, c) => {
      if (c >= 2 && columns[c] !== n) renamed[n] = columns[c];
    });
    return {
      data: {
        ...one,
        columns,
        groups: undefined,
        replicates: undefined,
        // The collapse renames every series column ("A:Y1" → "A"), so the
        // name-keyed settings follow their column's new name — and a key
        // naming a replicate regrouping already dropped goes with it.
        widths: renamedMap(one.widths, renamed, columns),
        decimals: renamedMap(one.decimals, renamed, columns),
        variableTypes: renamedMap(one.variableTypes, renamed, columns),
        levelOrder: renamedMap(one.levelOrder, renamed, columns),
      },
      renamed,
    };
  }
  if (replicates < 2) return { data, renamed };
  const ys = data.columns.slice(2);
  const names: string[] = [];
  ys.forEach((n, i) => {
    let name = n === columnLabel("xy", i + 1) ? columnLetter(i) : n.replaceAll(":", "-");
    for (let k = i; names.includes(name) || ys.slice(i + 1).includes(name); k++) name = columnLetter(k + 1);
    if (name !== n) renamed[n] = name;
    names.push(name);
  });
  const single = {
    ...data,
    columns: [...data.columns.slice(0, 2), ...subColumns(names, 1)],
    groups: names.length,
    replicates: 1,
  };
  return { data: regroupTable(single, names.length, replicates, "xy"), renamed };
}

/** Whether regrouping to these counts deletes a value (a group or sub-column beyond them holding one). */
export function regroupLoses(
  data: TableData,
  groups: number,
  replicates: number,
  type: "grouped" | "xy" = "grouped",
): boolean {
  return regroupDropped(data, groups, replicates, type).length > 0;
}

/** Changes how many groups, subgroups and replicates a nested table has. Every
 *  value stays in its group and subgroup (with its exclusion); groups and
 *  subgroups keep their names; only groups, subgroups or replicates beyond the
 *  new counts are dropped. Mirrors `regroupTable`, one level deeper. */
export function renestTable(data: TableData, groups: number, subgroups: number, replicates: number): TableData {
  const keys = [...new Set(data.columns.slice(1).map(seriesKeyOf))].slice(0, groups);
  // A new group takes the letter of its place (C for the third), or the next free one.
  for (let i = keys.length; keys.length < groups; i++) if (!keys.includes(columnLetter(i))) keys.push(columnLetter(i));
  // Subgroups keep their names — per group, since a subgroup can be renamed in
  // one group only ("A:Mouse 1" while B keeps "S1"); sharing one global list
  // would look for "B:Mouse 1" and overwrite B's S1 values with null. A new
  // subgroup takes the next free "S<n>" in its group. The per-group lists are
  // built in one pass: filtering every column once per group made a wide
  // nested table's rebuild quadratic in its column count.
  const subsByGroup = new Map<string, { list: string[]; seen: Set<string> }>();
  for (const n of data.columns.slice(1)) {
    const key = seriesKeyOf(n);
    const sub = n.split(":")[1] ?? "";
    let entry = subsByGroup.get(key);
    if (!entry) subsByGroup.set(key, (entry = { list: [], seen: new Set() }));
    if (!entry.seen.has(sub)) {
      entry.seen.add(sub);
      entry.list.push(sub);
    }
  }
  const subsOf = (key: string): string[] => {
    const subs = (subsByGroup.get(key)?.list ?? []).filter(Boolean).slice(0, subgroups);
    for (let i = subs.length; subs.length < subgroups; i++) if (!subs.includes(`S${i + 1}`)) subs.push(`S${i + 1}`);
    return subs;
  };
  const rebuiltNested = [
    "Title",
    ...keys.flatMap((key) =>
      // A summary table's subgroups keep their summary names ("A:S1:Mean"…),
      // so a load-time rebuild or a group-count change never renames them
      // back to "A:S1:R1" (the name-based mapping then still finds them).
      subsOf(key).flatMap((sub) =>
        summaryFormatOf(data) === "replicates"
          ? Array.from({ length: replicates }, (_, r) => `${key}:${sub}:R${r + 1}`)
          : summarySubcolumns(summaryFormatOf(data)).map((s) => `${key}:${sub}:${s}`),
      ),
    ),
  ];
  // Renamed display suffixes survive the rebuild (Med #55), as in
  // regroupTable: the same (group, subgroup, slot) keeps its old name.
  // Slot identity counts within each (group, subgroup) pair in both the
  // old and rebuilt lists, so a count change cannot misname a slot.
  const slotKey = (name: string) =>
    `${seriesKeyOf(name)}|${name.split(":")[1] ?? ""}`;
  const oldBySlot = new Map<string, string>();
  {
    const seen = new Map<string, number>();
    for (const name of data.columns.slice(1)) {
      const k = slotKey(name);
      const slot = seen.get(k) ?? 0;
      seen.set(k, slot + 1);
      if (!oldBySlot.has(`${k}|${slot}`)) oldBySlot.set(`${k}|${slot}`, name);
    }
  }
  const columns = (() => {
    // Summary formats only, as in regroupTable: canonical R-names are
    // the slot identity on a replicates table (a gapped "R3" must drop
    // and warn, not ride into the R2 slot).
    if (summaryFormatOf(data) === "replicates") return rebuiltNested;
    const seen = new Map<string, number>();
    return rebuiltNested.map((name, c) => {
      if (c < 1) return name;
      const k = slotKey(name);
      const slot = seen.get(k) ?? 0;
      seen.set(k, slot + 1);
      return oldBySlot.get(`${k}|${slot}`) ?? name;
    });
  })();
  // First occurrence by name, indexed once: `indexOf` per column made a
  // wide table's rebuild quadratic in its column count.
  const firstIndex = (names: string[]): Map<string, number> => {
    const first = new Map<string, number>();
    names.forEach((n, i) => {
      if (!first.has(n)) first.set(n, i);
    });
    return first;
  };
  const oldFirst = firstIndex(data.columns);
  const newFirst = firstIndex(columns);
  const from = columns.map((name, c) => (c === 0 ? 0 : (oldFirst.get(name) ?? -1)));
  const to = (c: number) => (c === 0 ? 0 : (newFirst.get(data.columns[c]) ?? -1));
  return {
    ...data,
    columns,
    rows: data.rows.map((row) => from.map((c) => (c < 0 ? null : (row[c] ?? null)))),
    groups,
    subgroups,
    replicates,
    excluded: remapExcluded(data, (r, c) => (to(c) < 0 ? null : [r, to(c)])),
    cellBackgrounds: remapCellBackgrounds(data, (r, c) => (to(c) < 0 ? null : [r, to(c)])),
    cellFormulas: remapCellFormulas(data, (r, c) => (to(c) < 0 ? null : [r, to(c)])),
    widths: widthsOf(data.widths, columns),
    decimals: decimalsOf(data.decimals, columns),
    // Renesting rebuilds the columns, but the link's anchor is a position
    // (seq 168): it stays where it was.
  };
}

/** The valued columns renesting to these counts would drop (a group, subgroup
 *  or replicate beyond them holding a value) — the names, so a load can warn
 *  about them instead of losing them silently. */
export function renestDropped(data: TableData, groups: number, subgroups: number, replicates: number): string[] {
  const kept = new Set(renestTable(data, groups, subgroups, replicates).columns);
  return data.columns.filter((name, c) => !kept.has(name) && data.rows.some((row) => row[c]));
}

/** Whether renesting to these counts deletes a value (a group, subgroup or
 *  replicate beyond them holding one). */
export function renestLoses(data: TableData, groups: number, subgroups: number, replicates: number): boolean {
  return renestDropped(data, groups, subgroups, replicates).length > 0;
}

// ── Column → Nested conversion (seq 450) ──────────────────────────────────

/** How a Column table factorizes into a Nested one: each Column dataset
 *  becomes a group, and its rows split into `subgroups` equal subgroups of
 *  `replicates` replicates each, in row order. `subgroupLabels` names the
 *  subgroups (one label per subgroup, the same labels in every group);
 *  omitted, they are "S1", "S2"… as in `newNestedTable`. */
export interface ConvertToNestedSpec {
  subgroups: number;
  replicates: number;
  subgroupLabels?: string[];
}

/**
 * Rebuilds a Column table's data as Nested, values preserved: the value at
 * row r of dataset g lands in subgroup ⌊r / replicates⌋, replicate
 * r % replicates, of group g — so row r's values stay on row r, spread
 * across the group's new sub-columns. Row titles, exclusions, cell
 * backgrounds, column widths and decimal settings follow their values; a
 * source column's width/decimals carry to all of its new sub-columns.
 *
 * A Column table carries no subgroup boundaries, so the factorization
 * cannot be automatic: the caller supplies it, and a row count that
 * doesn't tile into subgroups × replicates is refused instead of
 * dropping or inventing values. Group names must not contain ":" — a
 * nested column name uses ":" to separate group, subgroup and replicate.
 * Throws a plain-language error naming the problem.
 */
export function convertColumnToNested(data: TableData, spec: ConvertToNestedSpec): TableData {
  const { subgroups, replicates } = spec;
  if (!Number.isInteger(subgroups) || subgroups < 1) {
    throw new Error(`needs at least 1 subgroup per group, not ${subgroups}.`);
  }
  if (!Number.isInteger(replicates) || replicates < 1) {
    throw new Error(`needs at least 1 replicate per subgroup, not ${replicates}.`);
  }
  const labels = spec.subgroupLabels ?? Array.from({ length: subgroups }, (_, s) => `S${s + 1}`);
  if (labels.length !== subgroups) {
    throw new Error(`needs ${subgroups} subgroup label${subgroups === 1 ? "" : "s"} (one per subgroup), not ${labels.length}.`);
  }
  const seen = new Set<string>();
  for (const label of labels) {
    const trimmed = label.trim();
    if (!trimmed) throw new Error("a subgroup label must not be empty.");
    if (trimmed.includes(":")) throw new Error(`subgroup label “${label}” must not contain “:” — a nested column name uses “:” to separate group, subgroup and replicate.`);
    if (seen.has(trimmed)) throw new Error(`subgroup label “${trimmed}” is used twice — the subgroups of a group need distinct labels.`);
    seen.add(trimmed);
  }
  const groups = data.columns.slice(1);
  if (groups.length === 0) throw new Error("has no datasets to convert — a Column table needs at least one data column.");
  for (const group of groups) {
    if (group.includes(":")) {
      throw new Error(`dataset “${group}” must not contain “:” — a nested column name uses “:” to separate group, subgroup and replicate. Rename it first.`);
    }
  }
  const rows = data.rows.length;
  if (rows === 0) throw new Error("has no rows to convert — a Column table needs at least one row.");
  if (rows !== subgroups * replicates) {
    throw new Error(
      `has ${rows} rows, which don't split into ${subgroups} subgroups of ${replicates} replicates each (${subgroups} × ${replicates} = ${subgroups * replicates}). Change the subgroup count so it divides the row count, or add or remove rows first.`,
    );
  }
  const perGroup = subgroups * replicates;
  const columns = ["Title", ...groups.flatMap((group) => labels.flatMap((sub) => Array.from({ length: replicates }, (_, r) => `${group}:${sub}:R${r + 1}`)))];
  // Source cell (r, c ≥ 1) → group c − 1, subgroup ⌊r / replicates⌋,
  // replicate r % replicates; the row title (c = 0) stays put.
  const to = (r: number, c: number): [number, number] => [r, c === 0 ? 0 : 1 + (c - 1) * perGroup + Math.floor(r / replicates) * replicates + (r % replicates)];
  // A source column's width / decimals carry to all of its new sub-columns.
  const carry = (record: Record<string, number> | undefined): Record<string, number> | undefined => {
    if (!record) return undefined;
    const out: Record<string, number> = {};
    for (const group of groups) {
      if (record[group] === undefined) continue;
      for (const sub of labels) for (let r = 0; r < replicates; r++) out[`${group}:${sub}:R${r + 1}`] = record[group];
    }
    return Object.keys(out).length ? out : undefined;
  };
  return {
    ...data,
    columns,
    // Output cell (r, c ≥ 1) holds source group 1 + ⌊(c − 1) / perGroup⌋'s
    // value exactly when row r falls in that column's subgroup and
    // replicate — every other slot of the row is empty.
    rows: data.rows.map((row, r) =>
      columns.map((_, c) => {
        if (c === 0) return row[0] ?? null;
        const slot = (c - 1) % perGroup;
        if (Math.floor(r / replicates) !== Math.floor(slot / replicates) || r % replicates !== slot % replicates) return null;
        return row[1 + Math.floor((c - 1) / perGroup)] ?? null;
      }),
    ),
    groups: groups.length,
    subgroups,
    replicates,
    excluded: remapExcluded(data, (r, c) => to(r, c)),
    cellBackgrounds: remapCellBackgrounds(data, (r, c) => to(r, c)),
    cellFormulas: remapCellFormulas(data, (r, c) => to(r, c)),
    widths: carry(data.widths),
    decimals: carry(data.decimals),
  };
}

// ── Imported-nested → Nested conversion (seq 305) ────────────────────────

/**
 * Whether `columns` look like a Prism nested table imported as Column:
 * the .prism importer's subcolumnNames flattens each dataset's subcolumns
 * into "Group_1", "Group_2"… — every data column must carry a numeric
 * "_N" suffix (split at the LAST "_", so a stem like "Dose_2" survives),
 * every stem must hold the same suffixes in the same order, each stem's
 * subcolumns must sit together in one block (the importer writes a
 * dataset's subcolumns contiguously — without that, the regrouping below
 * would silently put one group's values under another), and neither
 * stem nor suffix may hold ":" (a nested column name uses ":" to separate
 * group, subgroup and replicate). Returns the groups (stems) and
 * subgroups (suffixes), or the plain-language reason the columns are not
 * that shape. A single bare column, a ragged suffix set, a summary suffix
 * ("_MEAN", "_SD", "_N" — those are statistics, not subgroups) and a
 * colon in a stem all refuse: the table converts with seq 450's generic
 * factorization instead, or not at all.
 */
export function nestedImportShape(
  columns: string[],
): { groups: string[]; subgroups: string[] } | { error: string } {
  const dataCols = columns.slice(1);
  if (dataCols.length === 0) {
    return { error: "doesn't look like an imported nested table — it has no data columns." };
  }
  const parsed: { stem: string; suffix: string }[] = [];
  for (const name of dataCols) {
    const at = name.lastIndexOf("_");
    const stem = at > 0 ? name.slice(0, at) : "";
    const suffix = at > 0 ? name.slice(at + 1) : "";
    if (!stem || !/^\d+$/.test(suffix)) {
      return {
        error: `doesn't look like an imported nested table — column “${name}” isn't “Group_1” shaped (every data column must end in _1, _2… as the .prism importer names a nested table's subcolumns).`,
      };
    }
    if (stem.includes(":")) {
      return {
        error: `doesn't look like an imported nested table — group “${stem}” must not contain “:” — a nested column name uses “:” to separate group, subgroup and replicate. Rename it first.`,
      };
    }
    parsed.push({ stem, suffix });
  }
  const groups: string[] = [];
  const suffixesOf = new Map<string, string[]>();
  let lastStem = "";
  for (const { stem, suffix } of parsed) {
    if (!suffixesOf.has(stem)) {
      groups.push(stem);
      suffixesOf.set(stem, []);
    } else if (stem !== lastStem) {
      // A stem that reappears after another stem started: interleaved
      // subcolumns, not the importer's one-block-per-group flattening.
      // The regrouping below reads groups off column positions, so
      // accepting this would silently file one group's values under
      // another — refuse instead.
      return {
        error: `doesn't look like an imported nested table — group “${stem}”'s subcolumns must sit together in one block, as the .prism importer writes them.`,
      };
    }
    if (suffixesOf.get(stem)!.includes(suffix)) {
      return {
        error: `doesn't look like an imported nested table — group “${stem}” holds subgroup “${suffix}” twice.`,
      };
    }
    suffixesOf.get(stem)!.push(suffix);
    lastStem = stem;
  }
  const first = suffixesOf.get(groups[0])!;
  for (const group of groups.slice(1)) {
    const suffixes = suffixesOf.get(group)!;
    if (suffixes.length !== first.length || suffixes.some((s, i) => s !== first[i])) {
      return {
        error: `doesn't look like an imported nested table — every group must hold the same subgroups: group “${group}” holds ${suffixes.join(", ")}, but group “${groups[0]}” holds ${first.join(", ")}.`,
      };
    }
  }
  return { groups, subgroups: first };
}

/**
 * Rebuilds an imported Prism nested table (a Column table whose columns
 * are the importer's "Group_1" flattening) as a real Nested table, values
 * preserved: the value at row r of subcolumn (group g, subgroup j) lands
 * in subgroup j, replicate r + 1, of group g — so row j × replicates + r
 * of the nested table holds replicate r + 1 of subgroup j, across every
 * group. A source row's title repeats down its subgroup block, naming the
 * replicate it holds; exclusions, cell backgrounds, column widths and
 * decimal settings follow their values, a source column's width/decimals
 * carrying to all of its new sub-columns.
 *
 * A Column table carries no subgroup boundaries of its own — the
 * boundaries here come from the importer's naming, so a table that
 * doesn't match it is refused instead of guessed at. Throws a
 * plain-language error naming the problem.
 */
export function convertNestedImportToNested(data: TableData): TableData {
  const shape = nestedImportShape(data.columns);
  if ("error" in shape) {
    throw new Error(`needs a Column table shaped like an imported nested table — ${shape.error}`);
  }
  const { groups, subgroups } = shape;
  const replicates = data.rows.length;
  if (replicates === 0) throw new Error("has no rows to convert — a Column table needs at least one row.");
  const perStem = subgroups.length * replicates;
  const columns = [
    "Title",
    ...groups.flatMap((group) =>
      subgroups.flatMap((sub) => Array.from({ length: replicates }, (_, r) => `${group}:${sub}:R${r + 1}`)),
    ),
  ];
  // Source cell (r, c ≥ 1) → group ⌊(c − 1) / subgroups⌋, subgroup
  // (c − 1) % subgroups, replicate r + 1; a row-title mark (c = 0) has no
  // single home once the rows multiply into subgroup blocks, so it drops.
  const to = (r: number, c: number): [number, number] | null => {
    if (c === 0) return null;
    const g = Math.floor((c - 1) / subgroups.length);
    const j = (c - 1) % subgroups.length;
    return [j * replicates + r, 1 + g * perStem + j * replicates + r];
  };
  // A source column's width / decimals carry to all of its new sub-columns.
  const carry = (record: Record<string, number> | undefined): Record<string, number> | undefined => {
    if (!record) return undefined;
    const out: Record<string, number> = {};
    for (let c = 1; c < data.columns.length; c++) {
      const value = record[data.columns[c]];
      if (value === undefined) continue;
      const g = Math.floor((c - 1) / subgroups.length);
      const j = (c - 1) % subgroups.length;
      for (let r = 0; r < replicates; r++) out[`${groups[g]}:${subgroups[j]}:R${r + 1}`] = value;
    }
    return Object.keys(out).length ? out : undefined;
  };
  // Output row (j × replicates + r) holds replicate r + 1 of subgroup j;
  // its title repeats the source row r's title down the subgroup block.
  const rows: (string | null)[][] = Array.from({ length: subgroups.length * replicates }, (_, tr) =>
    columns.map((_, tc) => (tc === 0 ? (data.rows[tr % replicates]?.[0] ?? null) : null)),
  );
  data.rows.forEach((row, r) => {
    for (let c = 1; c < data.columns.length; c++) {
      const moved = to(r, c);
      if (moved) rows[moved[0]][moved[1]] = row[c] ?? null;
    }
  });
  return {
    ...data,
    columns,
    rows,
    groups: groups.length,
    subgroups: subgroups.length,
    replicates,
    excluded: remapExcluded(data, (r, c) => to(r, c)),
    cellBackgrounds: remapCellBackgrounds(data, (r, c) => to(r, c)),
    cellFormulas: remapCellFormulas(data, (r, c) => to(r, c)),
    widths: carry(data.widths),
    decimals: carry(data.decimals),
  };
}

// ── Row groups (a grouped table's third factor) ─────────────────────────

/** The bands a grouped table shows before the user edits them: one band
 *  covering every stored row (a single band disables the three-way ANOVA —
 *  it needs at least 2). */
export function defaultRowGroups(data: TableData): RowGroup[] {
  return [{ name: "All rows", count: data.rows.length }];
}

/** The rows the bands cover, in total. */
export const rowGroupTotal = (bands: RowGroup[]): number => bands.reduce((sum, b) => sum + b.count, 0);

/** Renames one band (the runner rejects empty or duplicate names). */
export function setRowGroupName(bands: RowGroup[], index: number, name: string): RowGroup[] {
  return bands.map((b, i) => (i === index ? { ...b, name } : b));
}

/** Sets one band's row count, taking the difference from the next band (or the
 *  previous one, for the last band) so the bands still tile the rows exactly.
 *  Every band keeps at least 1 row. */
export function setRowGroupCount(bands: RowGroup[], index: number, count: number): RowGroup[] {
  const total = rowGroupTotal(bands);
  const next = bands.map((b) => ({ ...b }));
  const neighbour = index + 1 < bands.length ? index + 1 : index - 1;
  // The neighbour absorbs the delta, so the edited band may take at most
  // the neighbour's rows minus the one it keeps — otherwise a band the
  // user did not touch drops to 0 rows (the Stepper's maximum allowed
  // exactly that).
  const cap = Math.min(
    total - (bands.length - 1),
    neighbour >= 0 ? bands[index].count + bands[neighbour].count - 1 : Infinity,
  );
  next[index].count = Math.min(Math.max(1, count), Math.max(1, cap));
  const delta = next[index].count - bands[index].count;
  if (neighbour >= 0) next[neighbour].count -= delta;
  return next;
}

/** Splits the last band holding more than 1 row, adding a 1-row band after it
 *  (unchanged when every band is already 1 row — there is nothing to split). */
export function addRowGroup(bands: RowGroup[]): RowGroup[] {
  const at = bands.findLastIndex((b) => b.count > 1);
  if (at < 0) return bands;
  let n = bands.length + 1;
  while (bands.some((b) => b.name === `Row group ${n}`)) n++;
  const next = bands.map((b) => ({ ...b }));
  next[at] = { ...next[at], count: next[at].count - 1 };
  next.splice(at + 1, 0, { name: `Row group ${n}`, count: 1 });
  return next;
}

/** Removes one band, giving its rows to the previous band (or the next one,
 *  for the first band). Returns [] for the last band — the table then has no
 *  third factor. */
export function removeRowGroup(bands: RowGroup[], index: number): RowGroup[] {
  if (bands.length <= 1) return [];
  const next = bands.map((b) => ({ ...b }));
  const [gone] = next.splice(index, 1);
  const into = index > 0 ? index - 1 : 0;
  next[into].count += gone.count;
  return next;
}

/** Grows the band holding row `at` (the last band, when `at` is past the end)
 *  by `count` inserted rows — so inserted rows keep the bands tiling. */
export function shiftRowGroupsForInsert(
  bands: RowGroup[] | undefined,
  at: number,
  count: number,
): RowGroup[] | undefined {
  if (!bands || bands.length === 0) return undefined;
  const next = bands.map((b) => ({ ...b }));
  let start = 0;
  for (const b of next) {
    if (at < start + b.count) {
      b.count += count;
      return next;
    }
    start += b.count;
  }
  next[next.length - 1].count += count;
  return next;
}

/** Takes `count` deleted rows (from row `at`) out of the bands they fall in,
 *  dropping bands left with no rows — so deleted rows keep the bands tiling.
 *  Returns undefined when no band is left. */
export function shiftRowGroupsForDelete(
  bands: RowGroup[] | undefined,
  at: number,
  count: number,
): RowGroup[] | undefined {
  if (!bands) return undefined;
  let start = 0;
  const next: RowGroup[] = [];
  for (const b of bands) {
    const overlap = Math.max(0, Math.min(start + b.count, at + count) - Math.max(start, at));
    if (b.count - overlap > 0) next.push({ ...b, count: b.count - overlap });
    start += b.count;
  }
  return next.length ? next : undefined;
}

/** Grows the last band by `extra` rows (a paste or type that extends the table). */
export function growRowGroups(bands: RowGroup[], extra: number): RowGroup[] {
  const next = bands.map((b) => ({ ...b }));
  next[next.length - 1].count += extra;
  return next;
}

/** The most matches one Find scan collects (grid ceiling): past it the scan
 *  stops and reports `truncated`, because a query like "1" over a million-row
 *  table matches millions of cells — retaining every one as an {r,c} object
 *  pinned hundreds of MB per keystroke in the find bar. The grid shows the
 *  cap with a "+", and steps past the collected prefix with findNextCell. */
export const FIND_MATCH_LIMIT = 10_000;

/** Stored cells whose text contains `query` (any case), row by row, stopping
 *  once `limit` matches are collected (`truncated` says more exist). */
export function findCells(
  data: TableData,
  query: string,
  limit: number = FIND_MATCH_LIMIT,
): { matches: { r: number; c: number }[]; truncated: boolean } {
  const q = query.toLowerCase();
  const matches: { r: number; c: number }[] = [];
  for (let r = 0; r < data.rows.length; r++) {
    const row = data.rows[r];
    for (let c = 0; c < row.length; c++) {
      const cell = row[c];
      if (cell != null && cell.toLowerCase().includes(q)) {
        if (matches.length >= limit) return { matches, truncated: true };
        matches.push({ r, c });
      }
    }
  }
  return { matches, truncated: false };
}

/** The first stored cell holding `query` (any case) after `from` in row-major
 *  order (dir 1) or before it (dir -1), wrapping around the table; null when
 *  nothing matches. One direct scan to the first hit — the step Find takes
 *  past the prefix findCells collected when the match count was capped. */
export function findNextCell(
  data: TableData,
  query: string,
  from: { r: number; c: number },
  dir: 1 | -1,
): { r: number; c: number } | null {
  const q = query.toLowerCase();
  const hit = (r: number, c: number) => {
    const cell = data.rows[r]?.[c];
    return cell != null && cell.toLowerCase().includes(q);
  };
  if (data.rows.length === 0) return null;
  // `from` may sit outside the stored rows (the grid's active cell can rest
  // in the empty rows it shows beyond the data): clamp the scan starts — a
  // start past the end reads as "after the last cell", one before row 0 as
  // "before the first", and the wrap halves then add nothing.
  if (dir === 1) {
    for (let r = Math.max(0, from.r); r < data.rows.length; r++)
      for (let c = r === from.r ? from.c + 1 : 0; c < data.rows[r].length; c++) if (hit(r, c)) return { r, c };
    for (let r = 0; r <= Math.min(from.r, data.rows.length - 1); r++)
      for (let c = 0; c < data.rows[r].length && !(r === from.r && c > from.c); c++) if (hit(r, c)) return { r, c };
  } else {
    for (let r = Math.min(from.r, data.rows.length - 1); r >= 0; r--)
      for (let c = (r === from.r ? from.c - 1 : data.rows[r].length - 1); c >= 0; c--) if (hit(r, c)) return { r, c };
    for (let r = data.rows.length - 1; r >= from.r; r--)
      for (let c = data.rows[r].length - 1; c >= 0 && !(r === from.r && c < from.c); c--) if (hit(r, c)) return { r, c };
  }
  return null;
}


/** Sets column `c`'s width, or (undefined) lets it fit its content again. */
export function setColumnWidth(data: TableData, c: number, width: number | undefined): TableData {
  return setColumnWidths(data, [c], width);
}

/** Seq 958: sets every listed column to the same width in one step
 *  (a multi-column selection resized together — one Undo). Columns
 *  outside the stored table are ignored. */
export function setColumnWidths(
  data: TableData,
  cols: readonly number[],
  width: number | ((c: number) => number | undefined) | undefined,
): TableData {
  const widths = { ...(data.widths ?? {}) };
  for (const c of cols) {
    const name = data.columns[c];
    if (name === undefined) continue;
    const w = typeof width === "function" ? width(c) : width;
    if (w === undefined) delete widths[name];
    else widths[name] = Math.round(w);
  }
  return { ...data, widths: Object.keys(widths).length ? widths : undefined };
}

/**
 * Where ⌘+arrow lands from (r, c), as in Excel: along the data, to the last filled
 * cell before a gap, or across a gap to the next filled cell — never past the
 * stored rows and columns.
 */
export function dataEdge(data: TableData, r: number, c: number, dr: number, dc: number): { r: number; c: number } {
  const filled = (r: number, c: number) => data.rows[r]?.[c] != null;
  const inside = (r: number, c: number) => r >= 0 && c >= 0 && r < data.rows.length && c < data.columns.length;
  if (!inside(r + dr, c + dc)) return { r, c };
  const alongData = filled(r, c) && filled(r + dr, c + dc);
  do {
    r += dr;
    c += dc;
  } while (inside(r + dr, c + dc) && (alongData ? filled(r + dr, c + dc) : !filled(r, c)));
  return { r, c };
}

// Decimal-comma cells ("1,23", "1,5e-3"): R only understands ".", so in
// point-separator mode they sit in the table as text until converted.
// Detection (seq 728, decimal-format.ts) carries the thousands-separator
// guard — a bare "1,234" is grouping, never a decimal comma — and skips
// row titles and calculated columns.
export const hasCommaDecimals = (data: TableData) => hasCommaDecimalCells(data);

export function convertCommaDecimals(data: TableData): TableData {
  const cells = commaDecimalCells(data);
  if (cells.length === 0) return data;
  // Only rows holding a converted cell are copied; the rest keep their
  // identity, so the next dataset read diffs against this version
  // instead of re-parsing the whole table (2.0.40 perf).
  const rows = [...data.rows];
  for (const { r, c, converted } of cells) {
    if (rows[r] === data.rows[r]) rows[r] = [...data.rows[r]];
    rows[r][c] = converted;
  }
  return { ...data, rows };
}

// Thousands-grouped and alternate-spelling cells ("10,000", "1,234.5",
// "1 234 567", "1'234", "−5.5"): the mirror of the decimal-comma cells
// above (seq 951, #12 remainder; seq 969). Detection
// (decimal-format.ts) is disjoint from the decimal-comma reading and
// carries the same skips — row titles, calculated columns and
// hand-typed categorical/label columns are never converted. The
// separator matters: in comma mode only the alternate spellings
// convert, never comma grouping.
export const hasThousandsGrouped = (data: TableData, separator: DecimalSeparator = ".") =>
  hasThousandsGroupedCells(data, separator);

export function convertThousandsGrouped(data: TableData, separator: DecimalSeparator = "."): TableData {
  const cells = thousandsGroupedCells(data, separator);
  if (cells.length === 0) return data;
  const rows = [...data.rows];
  for (const { r, c, converted } of cells) {
    if (rows[r] === data.rows[r]) rows[r] = [...data.rows[r]];
    rows[r][c] = converted;
  }
  return { ...data, rows };
}

// ── Clipboard ──────────────────────────────────────────────────────────

/** The internal clipboard flavour (bug 129): the copied cells exactly as
 *  stored — no title header, no row-title column, no decimal-separator
 *  conversion — so an in-app paste is loss-free whatever the Clipboard
 *  preferences say. The `text/plain` TSV and `text/html` table stay
 *  formatted per Preferences for external apps. Written by the grid's
 *  onCopy, read back by ⌘V / Paste Transposed / Paste Special; the native
 *  clipboard read (`read_clipboard_formats` in main.rs) fetches it with
 *  `pbpaste -Prefer` so menu-driven pastes see it too. */
export const TITER_CELLS_MIME = "application/x-titer-cells";

/** A copied block's annotations, in block-relative `[row, col]` positions:
 *  the cells excluded from analyses and the cells' background colors. An
 *  in-app paste carries them (fuzz/clipboard-roundtrip): without them the
 *  pasted values landed included and unpainted, silently changing what an
 *  analysis sees — the MCP-create excluded-loss class, through the grid. */
export interface PastedMarks {
  excluded: [number, number][];
  backgrounds: Record<string, CellBackgroundColor>;
}

/** The copied range as the internal payload: JSON of the stored cells.
 *  A range holding excluded cells or background colors rides as a v2 object
 *  (`{ v: 2, cells, excluded, backgrounds }`, positions block-relative);
 *  an unmarked range keeps the plain array form byte-for-byte, so a copy
 *  with nothing to carry is unchanged. A reader that predates v2 sees a
 *  non-array and falls back to the text form — values survive, marks don't. */
export function toTiterCells(data: TableData, range: Range): string {
  const r1 = Math.min(range.r1, data.rows.length - 1);
  const c1 = Math.min(range.c1, data.columns.length - 1);
  const block: Cell[][] = [];
  for (let r = range.r0; r <= r1; r++) {
    const row: Cell[] = [];
    for (let c = range.c0; c <= c1; c++) {
      row.push(data.rows[r]?.[c] ?? null);
    }
    block.push(row);
  }
  const excluded: [number, number][] = [];
  for (const key of data.excluded ?? []) {
    const [r, c] = key.split(",").map(Number);
    if (r >= range.r0 && r <= r1 && c >= range.c0 && c <= c1) excluded.push([r - range.r0, c - range.c0]);
  }
  const backgrounds: Record<string, CellBackgroundColor> = {};
  for (const [key, color] of Object.entries(data.cellBackgrounds ?? {})) {
    const [r, c] = key.split(",").map(Number);
    if (r >= range.r0 && r <= r1 && c >= range.c0 && c <= c1 && isCellBackgroundColor(color)) {
      backgrounds[`${r - range.r0},${c - range.c0}`] = color;
    }
  }
  if (!excluded.length && !Object.keys(backgrounds).length) return JSON.stringify(block);
  return JSON.stringify({ v: 2, cells: block, excluded, backgrounds });
}

/** An internal payload parsed whole: its cell block and its marks. */
export interface TiterCellsParsed {
  block: Cell[][];
  marks: PastedMarks;
}

/** Parses an internal payload back into a cell block and its marks; null
 *  when the text is not one (foreign clipboard, truncated write) — callers
 *  fall back to the text/HTML formats. Strict about shape: a block is rows
 *  of stored cells, strings or null, nothing else, and a v2 payload's
 *  marks must be in-block `[row, col]` pairs with named colors — a corrupt
 *  mark voids the payload rather than pasting values with wrong marks. The
 *  legacy array form parses to empty marks. */
export function parseTiterCellsFull(payload: string | null): TiterCellsParsed | null {
  if (payload === null || payload === "") return null;
  let parsed: unknown;
  try {
    parsed = JSON.parse(payload);
  } catch {
    return null;
  }
  const validateBlock = (raw: unknown): Cell[][] | null => {
    if (!Array.isArray(raw)) return null;
    const block: Cell[][] = [];
    for (const row of raw) {
      if (!Array.isArray(row)) return null;
      const cells: Cell[] = [];
      for (const cell of row) {
        if (cell !== null && typeof cell !== "string") return null;
        cells.push(cell);
      }
      block.push(cells);
    }
    return block.length ? block : null;
  };
  if (Array.isArray(parsed)) {
    const block = validateBlock(parsed);
    return block ? { block, marks: { excluded: [], backgrounds: {} } } : null;
  }
  if (typeof parsed !== "object" || parsed === null) return null;
  const o = parsed as { v?: unknown; cells?: unknown; excluded?: unknown; backgrounds?: unknown };
  if (o.v !== 2) return null;
  const block = validateBlock(o.cells);
  if (block === null) return null;
  const inBlock = (r: number, c: number) => r >= 0 && r < block.length && c >= 0 && c < (block[r]?.length ?? 0);
  const excluded: [number, number][] = [];
  if (o.excluded !== undefined) {
    if (!Array.isArray(o.excluded)) return null;
    for (const pair of o.excluded) {
      if (!Array.isArray(pair) || pair.length !== 2 || !Number.isInteger(pair[0]) || !Number.isInteger(pair[1]))
        return null;
      if (!inBlock(pair[0], pair[1])) return null;
      excluded.push([pair[0], pair[1]]);
    }
  }
  const backgrounds: Record<string, CellBackgroundColor> = {};
  if (o.backgrounds !== undefined) {
    if (typeof o.backgrounds !== "object" || o.backgrounds === null || Array.isArray(o.backgrounds)) return null;
    for (const [key, color] of Object.entries(o.backgrounds)) {
      const [r, c] = key.split(",").map(Number);
      if (!Number.isInteger(r) || !Number.isInteger(c) || !inBlock(r, c) || !isCellBackgroundColor(color)) return null;
      // The stored key must be the producer's exact `${r},${c}` form:
      // "0,0,1" or "00,0" destructure to the same numbers but never
      // match the `${r},${c}` keys readers look up, so the fill would
      // silently land nowhere. Refuse so the caller falls back to text.
      if (key !== `${r},${c}`) return null;
      backgrounds[key] = color;
    }
  }
  return { block, marks: { excluded, backgrounds } };
}

/** Parses an internal payload back into a cell block; null when the text
 *  is not one (foreign clipboard, truncated write) — callers fall back to
 *  the text/HTML formats. Strict about shape: a block is rows of stored
 *  cells, strings or null, nothing else. */
export function parseTiterCells(payload: string | null): Cell[][] | null {
  return parseTiterCellsFull(payload)?.block ?? null;
}

/** A block's marks turned over with it (Paste Transposed): `[r, c]` becomes
 *  `[c, r]`, so a mark stays on the cell it flagged. */
export function transposeMarks(marks: PastedMarks): PastedMarks {
  const backgrounds: Record<string, CellBackgroundColor> = {};
  for (const [key, color] of Object.entries(marks.backgrounds)) {
    const [r, c] = key.split(",").map(Number);
    backgrounds[`${c},${r}`] = color;
  }
  return { excluded: marks.excluded.map(([r, c]) => [c, r] as [number, number]), backgrounds };
}

/** The marks of a single cell pasted as a fill (one value over a selection,
 *  as in Excel): its mark replicates over the whole filled rectangle. */
export function fillMarks(marks: PastedMarks, rows: number, cols: number): PastedMarks {
  if (rows * cols <= 1) return marks;
  const excluded: [number, number][] = marks.excluded.some(([r, c]) => r === 0 && c === 0)
    ? Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => [r, c] as [number, number])).flat()
    : marks.excluded;
  const backgrounds: Record<string, CellBackgroundColor> = {};
  const sole = marks.backgrounds["0,0"];
  if (sole !== undefined) {
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) backgrounds[`${r},${c}`] = sole;
  } else {
    Object.assign(backgrounds, marks.backgrounds);
  }
  return { excluded, backgrounds };
}

/** Lands a copied block's marks on `data` at (`r0`, `c0`), after the block's
 *  values were written there: excluded marks attach only where a value now
 *  sits (an excluded blank is the phantom `*` writeBlock clears, #21), and
 *  background colors paint in-bounds cells, blanks included. Marks outside
 *  the table (a paste a grouped table had no room for) drop. */
export function applyPastedMarks(data: TableData, r0: number, c0: number, marks: PastedMarks): TableData {
  if (!marks.excluded.length && !Object.keys(marks.backgrounds).length) return data;
  const excluded = new Set(data.excluded);
  for (const [dr, dc] of marks.excluded) {
    const r = r0 + dr;
    const c = c0 + dc;
    if (c >= 1 && data.rows[r]?.[c] != null) excluded.add(`${r},${c}`);
  }
  let cellBackgrounds = data.cellBackgrounds;
  const painted = Object.entries(marks.backgrounds);
  if (painted.length) {
    cellBackgrounds = { ...data.cellBackgrounds };
    for (const [key, color] of painted) {
      const [dr, dc] = key.split(",").map(Number);
      const r = r0 + dr;
      const c = c0 + dc;
      if (r >= 0 && r < data.rows.length && c >= 0 && c < data.columns.length) cellBackgrounds[`${r},${c}`] = color;
    }
    if (!Object.keys(cellBackgrounds).length) cellBackgrounds = undefined;
  }
  return {
    ...data,
    excluded: excluded.size ? [...excluded] : undefined,
    ...(cellBackgrounds !== undefined ? { cellBackgrounds } : {}),
  };
}

// The last copy this window wrote, keyed by the exact text and HTML that
// went onto the clipboard with it (bug 129): a same-window fallback for
// menu-driven pastes when the pasteboard drops the internal flavour —
// `pbpaste -Prefer` can only fetch a flavour the pasteboard kept, and a
// webview-written custom flavour is not guaranteed to survive it. The
// match is byte-exact on both formats, so a foreign clipboard that merely
// looks similar can never claim another copy's cells.
let lastCopy: { text: string; html: string; cells: string } | null = null;

/** Remembers the copy the grid just wrote, for `copiedCellsFor`. */
export function rememberCopiedCells(text: string, html: string, cells: string): void {
  lastCopy = { text, html, cells };
}

/** The remembered internal payload, when the clipboard still holds exactly
 *  the copy it was remembered with — null otherwise (including when
 *  nothing was copied in this window, or the clipboard holds text only). */
export function copiedCellsFor(text: string, html: string | null): string | null {
  if (lastCopy === null || html === null) return null;
  return lastCopy.text === text && lastCopy.html === html ? lastCopy.cells : null;
}

/** The external clipboard representations share values and numeric formatting. */
function clipboardCell(data: TableData, row: number, col: number, separator: DecimalSeparator, options: ClipboardOptions): string {
  const value = data.rows[row]?.[col] ?? null;
  if (col > 0 && (value === null || value === "")) return options.missingValue ?? "";
  const places = options.shownDigits && col > 0 ? data.decimals?.[data.columns[col]] : undefined;
  return formatDecimalCell(value, places, separator);
}

/** Stored cells of `range` as TSV. Clipboard preferences can add titles,
 *  a missing-value marker and shown precision to the exported text. */
export function toTSV(
  data: TableData,
  range: Range,
  separator: DecimalSeparator = ".",
  options: ClipboardOptions = loadClipboardOptions(),
): string {
  const lines: string[] = [];
  // A cell padded with edge whitespace is quoted too: unquoted, parseTSV
  // trims it on the way back in and the padding — or a whitespace-only
  // cell, which trims to nothing — is silently lost
  // (fuzz/clipboard-roundtrip).
  const quote = (shown: string) =>
    /[\t\r\n"]/.test(shown) || shown.trim() !== shown ? `"${shown.replace(/"/g, '""')}"` : shown;
  if (options.includeColumnTitles) {
    const head: string[] = [];
    for (let c = range.c0; c <= Math.min(range.c1, data.columns.length - 1); c++) {
      const name = data.columns[c] ?? "";
      head.push(quote(columnTitleForCopy(data, c, name)));
    }
    if (options.includeRowTitles && range.c0 > 0) head.unshift("");
    lines.push(head.join("\t"));
  }
  for (let r = range.r0; r <= Math.min(range.r1, data.rows.length - 1); r++) {
    const cells: string[] = [];
    if (options.includeRowTitles && range.c0 > 0) cells.push(quote(clipboardCell(data, r, 0, separator, options)));
    for (let c = range.c0; c <= Math.min(range.c1, data.columns.length - 1); c++) {
      cells.push(quote(clipboardCell(data, r, c, separator, options)));
    }
    lines.push(cells.join("\t"));
  }
  // A final line that is one empty cell joins to "", so the text ends in a
  // row break and a reader strips the break with the row — the trailing
  // empty row vanishes. Quoting that one cell keeps the row
  // (fuzz/clipboard-roundtrip).
  if (lines.length && lines[lines.length - 1] === "") lines[lines.length - 1] = '""';
  return lines.join("\n");
}

/** The column name a copy header shows: a grouped sub-column shows only its
 *  part after the group prefix, as the grid shows it. */
function columnTitleForCopy(data: TableData, c: number, name: string): string {
  // Sweep 122: a copy header is a round trip too — show the imported
  // row-title heading, not the internal "Title" sentinel.
  if (c === 0 && name === "Title" && data.rowTitleHeader?.trim()) return data.rowTitleHeader;
  const grouped = isGrouped(data) || isNested(data);
  if (!grouped || c < leadOf(data)) return name;
  return name.slice((isNested(data) ? name.lastIndexOf(":") : name.indexOf(":")) + 1);
}

/** The copied cells as a real HTML table (seq 430, Prism E3.5): Word, Excel
 *  and other apps paste it as a table instead of unformatted text. With the
 *  column-titles option on, the header row carries the copied columns'
 *  names, exactly as the grid shows them (a grouped sub-column shows only
 *  its part after the group prefix); with it off there is no header row
 *  (bug 129). The cells match the TSV values and can also carry cell
 *  background colors. Names and values are HTML-escaped. */
export function toHTMLTable(
  data: TableData,
  range: Range,
  separator: DecimalSeparator = ".",
  options: ClipboardOptions = loadClipboardOptions(),
): string {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const cell = (r: number, c: number) => {
    const color = options.includeBackgroundColors ? data.cellBackgrounds?.[cellBackgroundKey(r, c)] : undefined;
    const style = isCellBackgroundColor(color) ? ` style="background-color: ${CELL_BACKGROUND_HEX[color]}"` : "";
    return `<td${style}>${esc(clipboardCell(data, r, c, separator, options))}</td>`;
  };
  const c1 = Math.min(range.c1, data.columns.length - 1);
  // The header row follows the column-titles option (bug 129): with it off
  // there is no <thead> at all, so an external paste gets no titles —
  // matching the TSV form, which omits the header line too. The row-titles
  // option (seq 225 remainder L10) adds the row titles as a leading cell
  // when the selection starts past column 0 — with an empty header cell
  // above them, when there is a header.
  const head: string[] = [];
  if (options.includeRowTitles && range.c0 > 0) head.push("<th></th>");
  for (let c = range.c0; c <= c1; c++) {
    const name = data.columns[c] ?? "";
    head.push(`<th>${esc(columnTitleForCopy(data, c, name))}</th>`);
  }
  const rows: string[] = [];
  for (let r = range.r0; r <= Math.min(range.r1, data.rows.length - 1); r++) {
    const cells: string[] = [];
    if (options.includeRowTitles && range.c0 > 0) cells.push(cell(r, 0));
    for (let c = range.c0; c <= c1; c++) cells.push(cell(r, c));
    rows.push(`<tr>${cells.join("")}</tr>`);
  }
  const thead = options.includeColumnTitles ? `<thead><tr>${head.join("")}</tr></thead>` : "";
  return `<table>${thead}<tbody>${rows.join("")}</tbody></table>`;
}

/** Parses tab-separated text, including Excel's quoted cells (with tabs or line breaks inside).
 *  Forgiving by default (the shared checks.ts clipboard-fuzz FINDING pins it:
 *  an unterminated quote swallows the rest into one cell, junk after a
 *  closing quote appends). Paste paths pass `strict` (fuzz/765): an
 *  unterminated quote or junk after a closing quote throws instead, so a
 *  malformed paste is refused loudly rather than merging rows silently. */
export function parseTSV(text: string, strict = false): Cell[][] {
  const rows: Cell[][] = [];
  let row: Cell[] = [];
  let cell = "";
  let quoted = false;
  let afterQuote = false;
  // Whether the cell being built opened quoted: a quoted cell's spaces are
  // intentional and survive, while an unquoted cell still trims.
  let cellQuoted = false;
  // Whether the last thing consumed was an unquoted row break. Text ending
  // at a break ends its last row there, with no extra empty row after it
  // (the old trailing-newline strip); a break inside a quoted cell is cell
  // content, kept verbatim — CR and CRLF included, where the old
  // whole-text normalization rewrote both to LF inside quotes
  // (fuzz/clipboard-roundtrip).
  let endedAtBreak = false;
  const endCell = () => {
    const value = cellQuoted ? cell : cell.trim();
    row.push(value === "" ? null : value);
    cell = "";
    cellQuoted = false;
    afterQuote = false;
  };
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      endedAtBreak = false;
      if (ch !== '"') cell += ch;
      else if (text[i + 1] === '"')
        cell += text[++i]; // "" is an escaped quote
      else {
        quoted = false;
        afterQuote = true;
      }
    } else if (ch === '"' && cell === "") {
      endedAtBreak = false;
      quoted = true;
      cellQuoted = true;
    } else if (ch === "\t") {
      endedAtBreak = false;
      endCell();
    } else if (ch === "\r" || ch === "\n") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      endCell();
      rows.push(row);
      row = [];
      endedAtBreak = true;
    } else if (strict && afterQuote && ch !== " " && ch !== "\t") {
      throw new Error(
        "The clipboard text has characters after a closing quote — a quoted cell must end at the tab or the line ending. Copy the cells again, then paste.",
      );
    } else {
      endedAtBreak = false;
      cell += ch;
    }
  }
  if (strict && quoted)
    throw new Error(
      "The clipboard text has an unterminated quoted cell — a quote opens and never closes, so the remaining rows would merge into one cell. Copy the cells again, then paste.",
    );
  if (!endedAtBreak) {
    endCell();
    rows.push(row);
  }
  return rows;
}

/** Rows become columns and columns rows (seq 230, Paste Special ▸ Transpose):
 *  a ragged block pads short rows with null, so the transpose never drops a
 *  value that sat past another row's end. Transposing twice returns the block. */
export function transposeBlock(block: Cell[][]): Cell[][] {
  const width = block.reduce((w, row) => Math.max(w, row.length), 0);
  return Array.from({ length: width }, (_, c) => block.map((row) => row[c] ?? null));
}

/** Prism's cap on a transposed table's columns (Prism 8/9 User Guide,
 *  "Transpose rows and columns"; the same cap the Transpose analysis
 *  enforces in stats/column/transpose.ts): a table with more rows than
 *  this would need more than 256 columns after the flip. */
const MAX_TRANSPOSE_ROWS = 256;

/** The new column title a row title becomes: itself, trimmed — or "Row N"
 *  when the row is untitled, as the Transpose analysis names it. */
const transposedTitle = (row: Cell[], r: number): string => {
  const title = row[0]?.trim();
  return title ? title : `Row ${r + 1}`;
};

/** Whether `data` (of table `type`) can flip in place: a plain uniform
 *  grid — a Column or XY table with no group structure, summary format,
 *  row bands, calculated variables or linked paste, and (for XY) a numeric
 *  X — holding at least one row and one data column, with row titles that
 *  would not duplicate the new column titles. Grouped and nested tables
 *  (replicate sub-columns), Multiple Variables tables (column-keyed
 *  variable types), and contingency, survival and parts-of-whole tables
 *  (column semantics the flip would silently rebind) are refused; the
 *  Transpose analysis still copies any of them to a results sheet except
 *  the grouped shapes it declines. */
export function canTransposeTable(data: TableData, type: TableType): boolean {
  if (type !== "column" && type !== "xy") return false;
  if (data.columns.length < 2 || data.rows.length === 0 || data.rows.length > MAX_TRANSPOSE_ROWS) return false;
  // The transposed rows are the data columns (the second-transpose
  // guarantee): a wider table would transpose into more rows than the
  // guard allows back, so refuse the first transpose instead.
  if (data.columns.length - 1 > MAX_TRANSPOSE_ROWS) return false;
  if (data.groups || data.replicates || data.subgroups || data.summaryFormat || data.summary) return false;
  if (data.rowGroups?.length || data.calculated?.length || data.linkedPaste) return false;
  if (type === "xy" && data.xFormat && data.xFormat !== "numbers") return false;
  // Column 0's header stays put, so it is part of the duplicate check: a
  // row titled like it (or an untitled row whose "Row N" fallback matches
  // it) would flip to two columns sharing that title.
  const titles = [data.columns[0], ...data.rows.map((row, r) => transposedTitle(row, r))];
  return new Set(titles).size === titles.length;
}

/** Transposes a table in place (the grid menu's Transpose Rows and
 *  Columns): each row becomes a column and each data column a row — the
 *  row titles become the column titles and the column names become the
 *  row titles — as a new TableData, so the caller's updateTable dispatch
 *  keeps the edit undoable and stales dependent analyses like any other.
 *  Excluded cells and cell backgrounds swap their row and column with
 *  their values (a background — or a phantom exclusion, which column 0
 *  never legitimately holds — on a row title itself drops: the title is
 *  a column header now, with nowhere to wear it). Everything keyed by
 *  the old column names — widths, decimal places, variable types, level
 *  orders, the row-label source, calculated variables — described the
 *  old columns and is dropped rather than carried onto a same-named new
 *  column; structural fields (groups, summary, X format, the linked
 *  paste, the simulation spec) go with them, as the flip leaves none of
 *  them meaningful. Column 0's own header stays put. A table
 *  `canTransposeTable` refuses comes back unchanged — the same object,
 *  so a caller can tell a refusal from an edit. Transposing twice
 *  restores the grid and its flags. */
export function transposeTable(data: TableData, type: TableType): TableData {
  if (!canTransposeTable(data, type)) return data;
  const columns = [data.columns[0], ...data.rows.map((row, r) => transposedTitle(row, r))];
  const rows = data.columns.slice(1).map((name, c) => [
    name,
    ...data.rows.map((row) => row[c + 1] ?? null),
  ]);
  return {
    ...data,
    columns,
    rows,
    excluded: remapExcluded(data, (r, c) => (c >= 1 ? [c - 1, r + 1] : null)),
    cellBackgrounds: remapCellBackgrounds(data, (r, c) => (c >= 1 ? [c - 1, r + 1] : null)),
    cellFormulas: remapCellFormulas(data, (r, c) => (c >= 1 ? [c - 1, r + 1] : null)),
    rowTitleHeader: undefined,
    widths: undefined,
    decimals: undefined,
    variableTypes: undefined,
    levelOrder: undefined,
    labelVariable: undefined,
    calculated: undefined,
    linkedPaste: undefined,
    rowGroups: undefined,
    groups: undefined,
    replicates: undefined,
    subgroups: undefined,
    summary: undefined,
    summaryFormat: undefined,
    xFormat: undefined,
    xConversion: undefined,
    errorFormat: undefined,
    simulation: undefined,
  };
}

/** The column-move a transpose carries: only column 0 survives as a
 *  column (`permuted: [0]`); every old data column is `deleted` — it
 *  becomes a row, so no new column is the old series, even one that
 *  lands in the same slot under the same title (a row titled like the
 *  old column). Without the move, a fit pinned by `yColumn` and name
 *  keeps its slot and silently recomputes on that transposed series;
 *  with it, the store funnel orphans the fit — frozen results,
 *  re-pointable — as for a deleted column (TITER-588 follow-up 3). */
export function transposeMove(data: TableData): TableMove {
  return {
    permuted: [0],
    deleted: data.columns.slice(1).map((name, c) => ({ index: c + 1, name })),
  };
}

// ── Paste Special options (seq 428) ─────────────────────────────────────
// Prism's Import and Paste Special Choices dialog, Source tab (walk2/07),
// offers two checkboxes Titer's Paste Special (seq 230: Values / Transpose
// only) never had. Per the Prism 11 guide ("Options when pasting data from
// Excel") and FAQ 1534: Excel copies in two formats, plain text and HTML.
// Prism pastes the HTML one by default — the values as shown in Excel —
// the older text one pastes the full values, and the HTML copy from older
// Excel carries each number twice: shown, and full-precision in the cell's
// x:num attribute, which the many-digits option selects. (The guide notes
// the dual copy is not written by Excel 2007 or later; x:num is still read
// whenever it is there.)
/** The two Source-tab checkboxes (seq 428), both off by default as in Prism. */
export interface PasteSpecialOptions {
  /** Prism: "Paste older text-based clipboard format. Not recommended." —
   *  parse the plain-text clipboard format instead of the HTML one. */
  olderTextFormat: boolean;
  /** Prism: "Paste as many digits as possible. If Excel rounds to 1.23
   *  paste 1.23456." — prefer the full-precision x:num values Excel's HTML
   *  clipboard carries over the displayed text. */
  manyDigits: boolean;
}

// An out-of-range code point (above U+10FFFF, or a lone surrogate) must not
// fail the whole paste: String.fromCodePoint throws on it, so it becomes the
// replacement character instead (same guard decodeEntities in src/lib/pzfx.ts
// uses, Issue 55).
const safeCodePoint = (code: number): string =>
  !Number.isFinite(code) || code < 0 || code > 0x10ffff || (code >= 0xd800 && code <= 0xdfff)
    ? "\uFFFD"
    : String.fromCodePoint(code);

/** The entities an HTML clipboard table can carry, decoded in an order that
 *  keeps `&amp;lt;` as the literal "&lt;" rather than "<". */
function decodeHtmlEntities(s: string): string {
  return s
    .replace(/&nbsp;/gi, " ")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => safeCodePoint(Number(n)))
    .replace(/&#x([0-9a-fA-F]+);/g, (_, n) => safeCodePoint(parseInt(n, 16)))
    .replace(/&amp;/gi, "&");
}

/** Strip tags by scanning: copy text spans, skip each `<...>` span whole
 *  (never copying its interior), so no tag — nested or reassembled across a
 *  removed span — can survive into the output. A `<` with no closing `>`
 *  is literal text and stays, matching the old regex's behaviour. */
function stripTags(s: string): string {
  let out = "";
  let i = 0;
  while (i < s.length) {
    const lt = s.indexOf("<", i);
    if (lt < 0) {
      out += s.slice(i);
      break;
    }
    const gt = s.indexOf(">", lt + 1);
    if (gt < 0) {
      out += s.slice(i);
      break;
    }
    out += s.slice(i, lt);
    i = gt + 1;
  }
  return out;
}

/** One HTML table cell as a stored cell: inner tags stripped (`<br>` keeps a
 *  line break, as parseTSV's quoted cells do), entities decoded, blank → null. */
function htmlCellText(inner: string): string | null {
  const text = decodeHtmlEntities(stripTags(inner.replace(/<br\s*\/?>/gi, "\n"))).trim();
  return text === "" ? null : text;
}

/** Parses an HTML `<table>` — Excel's HTML clipboard format — into a cell
 *  block, with no DOM (the suite runs in plain node). A cell's value is its
 *  shown text, unless `manyDigits` and the cell carries an `x:num` attribute,
 *  in which case the full-precision value wins. No `<table>` → no block.
 *  A `<thead>` section is the table's header, not data: its rows are skipped
 *  (bug-report 54 — a toHTMLTable round-trip otherwise pastes the column
 *  names as row 0, and a foreign Excel-style thead is likewise kept as
 *  data instead of being treated as a header). */
export function parseClipboardHTML(html: string, manyDigits: boolean): Cell[][] {
  return parseClipboardHTMLRefused(html, manyDigits) ?? [];
}

/** The HTML-table parse, refusing (null) past the expanded-cell budget
 *  instead of returning an empty block: an empty block says "no table
 *  here" and lets the caller fall back to the text format, but a refusal
 *  says the table was there and too big — the paste must not land in
 *  another shape (Med #56, seq805). */
function parseClipboardHTMLRefused(html: string, manyDigits: boolean): Cell[][] | null {
  const table = /<table\b[^>]*>([\s\S]*?)<\/table\s*>/i.exec(html);
  if (!table) return [];
  const rows: Cell[][] = [];
  // Drop every <thead> section first: the header row(s) it carries are
  // column names, not pasted data — whether the table came from Titer's own
  // toHTMLTable copy or from Excel / another app.
  const body = table[1].replace(/<thead\b[^>]*>[\s\S]*?<\/thead\s*>/gi, "");
  // Merged cells (seq 339): Excel's HTML clipboard writes a merged region
  // once, with colspan/rowspan on the master cell, and omits the covered
  // cells. Expand it back to a rectangle: the value lands in the master's
  // top-left cell and every covered cell is blank (values only — pasting
  // never repeats a merged value into the cells it spans). Styles are
  // ignored throughout, as before: only values paste. A producer that
  // instead emits the covered cells as empty <td>s would misalign by
  // their count; Excel and Sheets omit them, which is the format read here.
  const spanOf = (attrs: string, name: string): number => {
    const m = new RegExp(`${name}\\s*=\\s*(?:"(\\d+)"|'(\\d+)'|(\\d+))`, "i").exec(attrs);
    const n = Number(m?.[1] ?? m?.[2] ?? m?.[3] ?? 1);
    return Number.isInteger(n) && n >= 1 ? Math.min(n, 1000) : 1;
  };
  // Columns still covered by a rowspan from an earlier row: col → rows left.
  const covered = new Map<number, number>();
  // Cumulative expanded-cell budget (Med #56): the per-span cap (1000)
  // does not bound the total — 1000 cells at colspan=1000, rowspan=1000
  // would expand toward a billion slots from ~50 KB of HTML. Each master
  // cell is charged colspan×rowspan slots before anything is filled for
  // it, at the copy ceiling the grid already uses; past it the parse
  // refuses (no block) instead of allocating the expansion.
  const EXPANDED_CELL_LIMIT = COPY_CELL_LIMIT;
  let expanded = 0;
  const rowRe = /<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi;
  let rowMatch: RegExpExecArray | null;
  while ((rowMatch = rowRe.exec(body)) !== null) {
    const row: Cell[] = [];
    const fresh = new Set<number>();
    let col = 0;
    const cellRe = /<(?:td|th)\b([^>]*)>([\s\S]*?)<\/(?:td|th)\s*>/gi;
    let nextCell: RegExpExecArray | null = cellRe.exec(rowMatch[1]);
    for (;;) {
      const left = covered.get(col) ?? 0;
      if (left > 0) {
        row[col] = null;
        col++;
        continue;
      }
      if (!nextCell) {
        // Trailing covered columns past the last cell still belong to the row.
        let trailing = false;
        for (const c of covered.keys()) if (c >= col) trailing = true;
        if (!trailing) break;
        row[col] = null;
        col++;
        continue;
      }
      const cellMatch = nextCell;
      nextCell = cellRe.exec(rowMatch[1]);
      const attrs = cellMatch[1];
      const colspan = spanOf(attrs, "colspan");
      const rowspan = spanOf(attrs, "rowspan");
      const full = /x:num\s*=\s*(?:"([^"]*)"|'([^']*)')/i.exec(attrs);
      const shown = htmlCellText(cellMatch[2]);
      const raw = manyDigits && full ? (full[1] ?? full[2] ?? "") : shown;
      const value = raw === null ? null : raw.trim();
      expanded += colspan * rowspan;
      if (expanded > EXPANDED_CELL_LIMIT) return null;
      row[col] = value === null || value === "" ? null : value;
      for (let k = 1; k < colspan; k++) row[col + k] = null;
      if (rowspan > 1)
        for (let k = 0; k < colspan; k++) {
          covered.set(col + k, rowspan - 1);
          fresh.add(col + k);
        }
      col += colspan;
    }
    // This row consumed one covered row everywhere except where this row
    // itself started a span.
    for (const [c, left] of [...covered]) {
      if (fresh.has(c)) continue;
      if (left <= 1) covered.delete(c);
      else covered.set(c, left - 1);
    }
    if (row.length) rows.push(row);
  }
  return rows;
}

/** The pasted block from the clipboard's formats: the older text format
 *  parses the plain text (an explicit choice for it bypasses the internal
 *  payload); otherwise the internal payload wins when it is there (bug
 *  129 — it already carries the full-precision values many-digits wants,
 *  with no titles to strip); otherwise the HTML table wins when there is
 *  one, falling back to the text when the HTML carries no table. */
export function pasteSpecialBlock(
  html: string | null,
  text: string,
  opts: PasteSpecialOptions,
  cellsPayload: string | null = null,
): Cell[][] {
  if (opts.olderTextFormat) return parseTSV(text, true);
  const cells = parseTiterCells(cellsPayload);
  if (cells !== null) return cells;
  if (html === null) return parseTSV(text, true);
  const fromHtml = parseClipboardHTMLRefused(html, opts.manyDigits);
  // Past the expanded-cell budget the paste refuses outright (Med #56,
  // seq805) — falling back to the text would still change the table.
  if (fromHtml === null) return [];
  return fromHtml.length ? fromHtml : parseTSV(text, true);
}

/** Clears the decimal-places display setting on the `count` columns from
 *  `c0` (back to full precision) — the "paste as many digits as possible"
 *  half: the extra digits must be visible, not rounded away by a column's
 *  display setting. Column 0 (titles / X) never takes a setting, so it is
 *  skipped. Columns outside the range keep theirs. */
export function clearDecimalsForRange(data: TableData, c0: number, count: number): TableData {
  let next = data;
  for (let c = Math.max(c0, 1); c < Math.min(c0 + count, data.columns.length); c++) {
    const name = data.columns[c];
    if (name !== undefined && next.decimals?.[name] !== undefined) next = setDecimalPlaces(next, name, undefined);
  }
  return next;
}

// ── Paste Special remembered defaults (seq 428 remainder) ───────────────
// Prism's Import and Paste Special Choices dialog is ONE dialog for Import
// AND Paste Special (walk2/07 items 33–34): "Use these settings as the
// default for Import and Paste Special." + "Restore original defaults".
// Seq 428 put the two clipboard checkboxes in the Paste Special dialog but
// never remembered them — every open reset both to off, and a plain Ctrl+V
// never honoured them. The import dialog remembers its own choices
// (import-choices.ts); these two live here, next to the options, and the
// Paste Special dialog offers the same two default controls Prism does.
/** Prism's defaults, as captured (walk2/07 items 28–29, both unchecked). */
export function defaultPasteSpecialOptions(): PasteSpecialOptions {
  return { olderTextFormat: false, manyDigits: false };
}

const SAVED_PASTE_SPECIAL_OPTIONS_KEY = "titer.pasteSpecial.defaults";

/** The saved Paste Special defaults, or null when none were saved (or they
 *  no longer parse). Plain node has no localStorage, so the suite never
 *  sees one — the pin stubs it. */
export function loadSavedPasteSpecialOptions(): PasteSpecialOptions | null {
  try {
    if (typeof localStorage === "undefined") return null;
    const raw = localStorage.getItem(SAVED_PASTE_SPECIAL_OPTIONS_KEY);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== "object" || parsed === null) return null;
    const o = parsed as Partial<PasteSpecialOptions>;
    if (typeof o.olderTextFormat !== "boolean" || typeof o.manyDigits !== "boolean") return null;
    return { olderTextFormat: o.olderTextFormat, manyDigits: o.manyDigits };
  } catch {
    return null;
  }
}

/** Remember these Paste Special options as the defaults. */
export function savePasteSpecialOptions(opts: PasteSpecialOptions): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.setItem(
      SAVED_PASTE_SPECIAL_OPTIONS_KEY,
      JSON.stringify({ olderTextFormat: opts.olderTextFormat, manyDigits: opts.manyDigits }),
    );
  } catch {
    // A full or unavailable store just means the defaults don't stick.
  }
}

/** Forget the saved Paste Special defaults (the dialog's "Restore original
 *  defaults"). */
export function clearSavedPasteSpecialOptions(): void {
  try {
    if (typeof localStorage === "undefined") return;
    localStorage.removeItem(SAVED_PASTE_SPECIAL_OPTIONS_KEY);
  } catch {
    // Nothing to forget.
  }
}

/** The block a plain Ctrl+V pastes under the remembered Paste Special
 *  options: the internal payload wins when it is there (bug 129 — the
 *  copied cells exactly, no titles to mistake for data); otherwise, with
 *  many-digits on, the HTML clipboard's full-precision x:num values win
 *  (as the Paste Special dialog does); otherwise the plain text, exactly
 *  as before — a remembered older-text option changes nothing here,
 *  because plain text is what Ctrl+V always pasted. With both options off
 *  (Prism's defaults) and no payload, this is byte-identical to
 *  `parseTSV(text)`. */
export function plainPasteBlock(
  html: string | null,
  text: string,
  opts: PasteSpecialOptions,
  cellsPayload: string | null = null,
): Cell[][] {
  const cells = parseTiterCells(cellsPayload);
  if (cells !== null) return cells;
  if (!opts.manyDigits) return parseTSV(text, true);
  return pasteSpecialBlock(html, text, opts);
}

// ── Prism-compatibility preflight (seq 328) ──────────────────────────────
// A deterministic checker over the open project: every finding is a named
// code with a severity and a sentence a user can act on, in a fixed order
// (nodes in the order given, checks in the order written), so two runs on
// the same project always agree. It reads only — nothing is changed.

/** One compatibility finding: a stable `code`, how bad it is, the table it
 *  names (when it is about one), and the sentence shown for it. */
export interface CompatFinding {
  code: string;
  severity: "error" | "warn" | "info";
  table?: string;
  message: string;
}

/** Rows past which a .prism/.pzfx export is reported as a risk (seq 328):
 *  the writers build the whole file in memory, so very tall tables are
 *  slow and memory-hungry there long before they are wrong. */
export const COMPAT_LARGE_ROW_COUNT = 100_000;

/** The findings for one table (seq 328). `type` is the node's table type;
 *  `tableName` names it in messages when known. */
export function checkTableCompatibility(data: TableData, type: TableType, tableName?: string): CompatFinding[] {
  const out: CompatFinding[] = [];
  const say = (code: string, severity: CompatFinding["severity"], message: string) =>
    out.push({ code, severity, ...(tableName !== undefined && { table: tableName }), message });
  const where = tableName ? `Table “${tableName}”` : "This table";

  const seen = new Set<string>();
  const dupes = data.columns.filter((n) => (seen.has(n) ? true : (seen.add(n), false)));
  if (dupes.length) say("duplicate-column-names", "error", `${where} has duplicate column names (${dupes.join(", ")}); name-keyed settings and exports can't tell them apart.`);

  if (data.rowGroups?.length) {
    const tiled = data.rowGroups.reduce((n, g) => n + g.count, 0);
    if (tiled !== data.rows.length)
      say("row-groups-untiled", "error", `${where}'s row bands cover ${tiled} rows but the table holds ${data.rows.length}, so three-way analyses refuse it.`);
  }

  if (isGrouped(data) && data.groups !== undefined && data.groups! > GROUPED_LIMITS.groups.max)
    say("too-many-groups", "error", `${where} has ${data.groups} groups — past the ${GROUPED_LIMITS.groups.max} the Groups panel allows.`);
  if (isNested(data)) {
    const over = [
      data.groups !== undefined && data.groups > GROUPED_LIMITS.nested.groups.max,
      data.subgroups !== undefined && data.subgroups > GROUPED_LIMITS.nested.subgroups.max,
      data.replicates !== undefined && data.replicates > GROUPED_LIMITS.nested.replicates.max,
    ].some(Boolean);
    if (over) say("too-many-groups", "error", `${where}'s group/subgroup/replicate counts exceed the nested-table limits (max ${GROUPED_LIMITS.nested.groups.max} groups, ${GROUPED_LIMITS.nested.subgroups.max} subgroups, ${GROUPED_LIMITS.nested.replicates.max} replicates).`);
  }

  // Subcolumn titles (seq 335): a renamed suffix is fine in Titer, but a
  // .prism/.pzfx round-trip keys summary formats off the standard names.
  if (isGrouped(data) || isNested(data)) {
    const format = summaryFormatOf(data);
    const standard = summarySubcolumns(format);
    const odd = data.columns.filter((name) => {
      if (!name.includes(":")) return false;
      const suffix = name.slice(name.lastIndexOf(":") + 1);
      // A nested summary table's suffixes are the format's own
      // (Mean/SD/N…); the R pattern is only for nested raw replicates.
      if (isNested(data)) return standard.length ? !standard.includes(suffix) : !/^R\d+$/.test(suffix);
      return standard.length ? !standard.includes(suffix) : !/^Y\d+$/.test(suffix);
    });
    if (odd.length)
      say("nonstandard-subcolumn-title", "warn", `${where} has ${odd.length} subcolumn title${odd.length === 1 ? "" : "s"} Titer does not write by default (${odd.slice(0, 3).join(", ")}${odd.length > 3 ? "…" : ""}); a Prism round-trip may relabel them.`);
  }

  if (data.calculated?.length)
    say("calculated-variables-values-only", "info", `${where} has ${data.calculated.length} calculated variable${data.calculated.length === 1 ? "" : "s"}: .prism/.pzfx carry their values, not their formulas.`);
  if (data.linkedPaste)
    say("linked-paste-values-only", "info", `${where} holds a linked paste from “${data.linkedPaste.sourceName}”: .prism/.pzfx carry the values, not the link.`);
  if (data.rows.length > COMPAT_LARGE_ROW_COUNT)
    say("large-table", "warn", `${where} holds ${data.rows.length.toLocaleString()} rows; a .prism/.pzfx export builds the whole file in memory and may be slow.`);
  if (data.columns.some((n) => n.includes("**") || /(^|[^*])\*[^*]/.test(n.replace(/\*\*/g, ""))))
    say("rich-title-markers", "info", `${where} has a column title with bold/italic markers (** or *): plain-text exports show the markers as typed.`);
  if (!data.rows.length)
    say("empty-table", "warn", `${where} holds no data rows yet.`);
  void type;
  return out;
}

/** The findings for every table node in `nodes`, in node order (seq 328),
 *  plus one info finding per sheet carrying floating notes (screen-only,
 *  never exported — the semantics the notes themselves promise). */
export function checkPrismCompatibility(nodes: ProjectNode[]): CompatFinding[] {
  const out: CompatFinding[] = [];
  for (const node of nodes) {
    if (node.type === "table" && node.data && node.tableType)
      out.push(...checkTableCompatibility(node.data, node.tableType, node.name));
    if (node.floatingNotes?.length)
      out.push({
        code: "floating-notes-not-exported",
        severity: "info",
        table: node.name,
        message: `“${node.name}” carries ${node.floatingNotes.length} floating note${node.floatingNotes.length === 1 ? "" : "s"}: shown on screen, never printed or exported.`,
      });
  }
  return out;
}
