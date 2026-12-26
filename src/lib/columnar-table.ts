// Columnar typed-array table cache with structural-sharing edits (Roadmap Q6-4).
//
// Keeps `.hlx` JSON `TableData` unchanged on disk while eliminating O(rows*cols)
// string clones during single-cell edits and enabling fast Welford aggregations
// directly over `Float64Array`. Zero external dependencies.
import type { TableData } from "../store/types";

export interface ColumnarColumn {
  name: string;
  numeric: Float64Array;
  hasNumeric: Uint8Array;
  textOverrides: ReadonlyMap<number, string>;
}

export interface ColumnarTableCache {
  rowCount: number;
  columns: readonly ColumnarColumn[];
  version: number;
  /** Everything else on the source TableData (groups, excluded,
   *  formulas, summary, widths…), carried so the round-trip is
   *  lossless instead of dropping it (sweep 175 D8). */
  meta?: Omit<TableData, "columns" | "rows">;
  /** The source column names (cache columns may extend past them for
   *  ragged rows wider than the header). */
  tableColumns?: readonly string[];
  /** Each source row's exact length, so ragged rows round-trip. */
  rowLengths?: readonly number[];
}

export interface ColumnarSummary {
  n: number;
  min: number | null;
  max: number | null;
  mean: number | null;
  sd: number | null;
  sum: number;
}

function parseNumericFast(raw: string | null | undefined): number {
  if (raw == null) return NaN;
  const trimmed = raw.trim();
  if (!trimmed) return NaN;
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : NaN;
}

/** Parse a `TableData` snapshot into a columnar `Float64Array` cache in one pass. */
export function buildColumnarTable(data: TableData, version = 1): ColumnarTableCache {
  const rowCount = data.rows.length;
  // Ragged rows wider than the header keep their extra cells (D8).
  const colCount = data.rows.reduce((m, r) => Math.max(m, r.length), data.columns.length);
  const columns: ColumnarColumn[] = new Array(colCount);

  for (let c = 0; c < colCount; c++) {
    const numeric = new Float64Array(rowCount);
    const hasNumeric = new Uint8Array(rowCount);
    const textOverrides = new Map<number, string>();
    for (let r = 0; r < rowCount; r++) {
      const raw = data.rows[r]?.[c] ?? null;
      if (raw == null) {
        numeric[r] = NaN;
        hasNumeric[r] = 0;
        continue;
      }
      if (raw === "") {
        // "" is a value distinct from null; keep it as an override so
        // it does not round-trip to null (D8).
        numeric[r] = NaN;
        hasNumeric[r] = 0;
        textOverrides.set(r, "");
        continue;
      }
      const n = parseNumericFast(raw);
      if (Number.isFinite(n)) {
        numeric[r] = n;
        hasNumeric[r] = 1;
        // Preserve exact string formatting when it differs from canonical String(n)
        // (e.g., "01", "1.00", leading/trailing spaces).
        if (String(n) !== raw) textOverrides.set(r, raw);
      } else {
        numeric[r] = NaN;
        hasNumeric[r] = 0;
        textOverrides.set(r, raw);
      }
    }
    columns[c] = { name: data.columns[c] ?? "", numeric, hasNumeric, textOverrides };
  }

  const { columns: _cols, rows: _rows, ...meta } = data;
  return {
    rowCount,
    columns,
    version,
    meta: structuredClone(meta),
    tableColumns: data.columns.slice(),
    rowLengths: data.rows.map((r) => r.length),
  };
}

/** Immutable single-cell edit cloning ONLY the modified column (structural sharing). */
export function editColumnarCell(
  cache: ColumnarTableCache,
  row: number,
  col: number,
  rawValue: string | null,
  rowLength?: number,
): ColumnarTableCache {
  if (!Number.isInteger(row) || row < 0 || row >= cache.rowCount) {
    throw new RangeError(`Row index ${row} out of bounds [0, ${cache.rowCount}).`);
  }
  if (!Number.isInteger(col) || col < 0 || col >= cache.columns.length) {
    throw new RangeError(`Column index ${col} out of bounds [0, ${cache.columns.length}).`);
  }

  const target = cache.columns[col]!;
  const numeric = new Float64Array(target.numeric);
  const hasNumeric = new Uint8Array(target.hasNumeric);
  const textOverrides = new Map(target.textOverrides);

  if (rawValue == null) {
    numeric[row] = NaN;
    hasNumeric[row] = 0;
    textOverrides.delete(row);
  } else if (rawValue === "") {
    numeric[row] = NaN;
    hasNumeric[row] = 0;
    textOverrides.set(row, "");
  } else {
    const n = parseNumericFast(rawValue);
    if (Number.isFinite(n)) {
      numeric[row] = n;
      hasNumeric[row] = 1;
      if (String(n) !== rawValue) textOverrides.set(row, rawValue);
      else textOverrides.delete(row);
    } else {
      numeric[row] = NaN;
      hasNumeric[row] = 0;
      textOverrides.set(row, rawValue);
    }
  }

  const nextColumns = cache.columns.slice();
  nextColumns[col] = { name: target.name, numeric, hasNumeric, textOverrides };
  // Sweep 176 D5: editing past a ragged short row's end extends its
  // recorded length (copy-on-write), or columnarToTableData would
  // drop the edited cell. An explicit rowLength (undo restoring
  // the original ragged length) wins over the extension.
  let rowLengths = cache.rowLengths;
  const wanted = rowLength ?? Math.max(cache.rowLengths?.[row] ?? cache.columns.length, col + 1);
  if (cache.rowLengths && cache.rowLengths[row] !== wanted) {
    const next = cache.rowLengths.slice();
    next[row] = wanted;
    rowLengths = next;
  }
  return {
    ...cache,
    rowCount: cache.rowCount,
    columns: nextColumns,
    version: cache.version + 1,
    ...(rowLengths ? { rowLengths } : {}),
  };
}

/** Read a single cell back as its exact string (or null when empty). */
export function columnarCellText(cache: ColumnarTableCache, row: number, col: number): string | null {
  const column = cache.columns[col];
  if (!column || row < 0 || row >= cache.rowCount) return null;
  const override = column.textOverrides.get(row);
  if (override !== undefined) return override;
  if (column.hasNumeric[row] === 1) return String(column.numeric[row]!);
  return null;
}

/** Lossless round-trip back to canonical `.hlx` JSON `TableData`. */
export function columnarToTableData(cache: ColumnarTableCache): TableData {
  const columns = cache.tableColumns ? cache.tableColumns.slice() : cache.columns.map((c) => c.name);
  const rows: (string | null)[][] = new Array(cache.rowCount);
  for (let r = 0; r < cache.rowCount; r++) {
    const len = cache.rowLengths?.[r] ?? cache.columns.length;
    const row: (string | null)[] = new Array(len);
    for (let c = 0; c < len; c++) {
      row[c] = columnarCellText(cache, r, c);
    }
    rows[r] = row;
  }
  return { ...(cache.meta ? structuredClone(cache.meta) : {}), columns, rows };
}

/** Single-pass Welford summary directly over a column's `Float64Array`. */
export function columnarSummary(cache: ColumnarTableCache, col: number): ColumnarSummary {
  const column = cache.columns[col];
  if (!column) return { n: 0, min: null, max: null, mean: null, sd: null, sum: 0 };

  let n = 0;
  let mean = 0;
  let m2 = 0;
  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  const vals = column.numeric;
  const flags = column.hasNumeric;

  for (let r = 0; r < cache.rowCount; r++) {
    if (flags[r] !== 1) continue;
    const x = vals[r]!;
    n++;
    sum += x;
    if (x < min) min = x;
    if (x > max) max = x;
    const delta = x - mean;
    mean += delta / n;
    m2 += delta * (x - mean);
  }

  if (n === 0) return { n: 0, min: null, max: null, mean: null, sd: null, sum: 0 };
  return {
    n,
    min,
    max,
    mean,
    sd: n > 1 ? Math.sqrt(m2 / (n - 1)) : 0,
    sum,
  };
}
