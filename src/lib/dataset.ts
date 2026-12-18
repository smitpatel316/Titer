// The one reading of a table that the stats, the graphs and the analysis wizards
// share, so they always agree on the data: excluded cells read as blank, each cell
// is parsed once (numeric.ts decides what a number is), and the reading is cached
// per table version. An edit makes a new TableData, so the cache is never stale.
import { hasXColumn, type TableData, type TableType, type VariableType, type VariableTypeInfo } from "../store/types";
import { summaryFormatOf, type SummaryFormat } from "./summary-format";
import { convertXCell, sameConversion, xZeroMs, type XConversion } from "./date-time";
import { excludedKey, seriesKeyOf } from "./columns";
import { parseCell } from "./numeric";
import { forgetTableVersion, rememberTableVersion, tableDiffFromRecent, type TableDiff } from "./table-diff";
import { detectColumnType, entryLevelKeys, levelKey, orderedLevelKeys, rowLabelsOf, variableTypesOf } from "./variable-types";

/** One data column, as every engine sees it. */
export interface Column {
  name: string;
  /** Raw text, one per table row (excluded cells read as blank). */
  cells: (string | null)[];
  /** The same rows as numbers (null: blank or text). */
  byRow: (number | null)[];
  /** Just the numbers, in row order… */
  values: number[];
  /** …and the row each one came from. */
  rows: number[];
  /** The data set it belongs to: a grouped table's group or an XY table's data set of
   *  replicates ("A" for "A:Y1"), else (absent) the column itself. */
  set?: string;
  /** The column's resolved MV variable type (seq 331): categorical,
   *  continuous or label, as the Variable Types panel shows it. Absent on
   *  tables nobody typed yet (non-MV tables, or an MV table before its
   *  first edit) — consumers fall back to the cells, as before. */
  variableType?: VariableType;
  /** The column's categorical levels in their stored order (seq 340), as
   *  normalized keys — present only when the table stores an order for
   *  this column. Absent = Entry order (first appearance in the table),
   *  which is what `levelsOf` reads anyway. */
  levelOrder?: string[];
  /** The column's formula when it is a calculated variable (seq 358
   *  remainder): read off `TableData.calculated` in both readings, so a
   *  graph or picker reading the Dataset sees calculated-ness without
   *  reaching back into the table. Absent on every typed column. */
  calculated?: string;
  /** A table of summaries' data set (its means in `byRow`): the SD and N typed on each row,
   *  an SD taken from a SEM (× √N) where N is typed. */
  spread?: { sd: (number | null)[]; n: (number | null)[]; sem?: (number | null)[] };
}

export interface Dataset {
  /** The row titles (column 0), one per row. */
  titles: (string | null)[];
  /** Every data column, in table order. */
  columns: Column[];
  /** The data columns holding at least one number. */
  numeric: Column[];
  /** What an analysis runs on, in table order: each column, or a grouped table's groups
   *  (holding numbers or not). A nested table's sets are its groups, each holding
   *  every column of every subgroup — so `params.sets` scopes a nested test to
   *  the groups named, as it does for grouped tables. */
  sets: DataSet[];
  /** A nested table's groups with their subgroups (empty for other tables) —
   *  the structure the nested tests read, alongside `sets`. */
  nested: NestedGroup[];
  /** The resolved MV variable types, keyed by column name — the pickers'
   *  reading, so a label variable is never offered to an analysis. Empty
   *  on tables nobody typed yet. */
  variableTypes?: Record<string, VariableTypeInfo>;
  /** The values the graphs show beside their points: the chosen label
   *  variable's cells, or the row titles when none is chosen. */
  rowLabels?: (string | null)[];
  /** A grouped table's sub-column format: "replicates", or the summaries its
   *  sub-columns hold (see src/lib/summary-format.ts) — the graphs' and the
   *  stats' shared reading, so a summary table is never mistaken for replicates. */
  summary: SummaryFormat;
}

/** A column, or a grouped table's group with its sub-columns. */
export interface DataSet {
  name: string;
  columns: Column[];
}

/** A nested table's group, with its subgroups (animals/subjects) in table order. */
export interface NestedGroup {
  name: string;
  subgroups: NestedSubgroup[];
}

/** One subgroup of a nested table's group, with its replicate columns. */
export interface NestedSubgroup {
  name: string;
  columns: Column[];
}

/** Whether a table is a grouped one (groups × sub-columns) — not a nested one,
 *  which carries `subgroups` too and reads through `nestedGroupsOf`. */
export const isGrouped = (data: TableData) => Boolean(data.groups && data.replicates && !data.subgroups);

/** Whether a table is a nested one (groups × subgroups × replicates). A table
 *  is nested iff all three counts are set — a grouped table never sets `subgroups`. */
export const isNested = (data: TableData) => Boolean(data.groups && data.subgroups && data.replicates);

/** How many columns come before a grouped table's groups (Title included): 1, or 2 when
 *  an X column comes first (an XY table with replicates). */
export const leadOf = (data: TableData) =>
  isNested(data) ? 1 : isGrouped(data) ? data.columns.length - data.groups! * data.replicates! : data.columns.length;

const cache = new WeakMap<TableData, Dataset>();

/** Drop a version's cached dataset (undo-window eviction, 2.0.40 perf):
 *  undo snapshots retain old table versions, and without this their
 *  parsed datasets (four arrays per column) stay pinned with them —
 *  hundreds of MB over 100 edits of a large table. Eviction only drops
 *  the derived reading; the version itself stays in history, and the
 *  next read recomputes it (incrementally, when a recent version
 *  diffs). Undo/redo semantics are untouched. */
export function evictTableDataset(data: TableData): void {
  cache.delete(data);
  forgetTableVersion(data);
}

/** Whether a version's dataset is currently cached (tests/diagnostics). */
export const hasCachedTableDataset = (data: TableData) => cache.has(data);

export function readTable(data: TableData): Dataset {
  let dataset = cache.get(data);
  if (!dataset) {
    dataset = readTableIncremental(data) ?? readTableFull(data);
    cache.set(data, dataset);
  }
  rememberTableVersion(data);
  return dataset;
}

/** The full reading: every column parsed from its cells. The incremental
 *  path below must return exactly this, column for column. */
function readTableFull(data: TableData): Dataset {
  const excluded = new Set(data.excluded);
  // The resolved variable types, when the table has any — an MV table
  // refreshed by the store funnel, never a non-MV table (whose columns
  // stay typeless and read exactly as before).
  const types = data.variableTypes ? variableTypesOf(data) : {};
  // Calculated variables by name (first entry wins, as the store keeps at
  // most one per column): built only on tables that have any.
  const formulas = new Map<string, string>();
  for (const v of data.calculated ?? []) if (!formulas.has(v.name)) formulas.set(v.name, v.formula);
  // The columns from `lead` on are a grouped table's: each in its group.
  const lead = leadOf(data);
  // A date/elapsed X column (seq 332): the first data column converts to
  // numbers with the table's units + start date, so every analysis and
  // graph sees numbers while the cells keep their typed text. The zero is
  // computed once for the whole column, not per cell.
  let xByRow: (number | null)[] | null = null;
  if (data.xFormat === "date" || data.xFormat === "elapsed") {
    const format = data.xFormat;
    const xCells = data.rows.map((row, r) => (excluded.has(excludedKey(r, 1)) ? null : (row[1] ?? null)));
    const conversion: XConversion = data.xConversion ?? { units: "days" };
    const zero = format === "date" ? xZeroMs(xCells, conversion) : null;
    xByRow = xCells.map((cell) => convertXCell(cell, format, conversion, zero));
  }
  const read = data.columns.slice(1).map((name, i): Column => {
    const cells = data.rows.map((row, r) => (excluded.has(excludedKey(r, i + 1)) ? null : (row[i + 1] ?? null)));
    const byRow = i === 0 && xByRow !== null ? xByRow : cells.map(parseCell);
    const rows = byRow.flatMap((v, r) => (v == null ? [] : [r]));
    const set = i + 1 >= lead ? seriesKeyOf(name) : undefined;
    const variableType = types[name]?.type;
    // The stored level order, when the table holds one for this column —
    // the level functions below read their levels in this order. Absent
    // = Entry order, which is what the discovery order already is.
    const levelOrder = data.levelOrder?.[name] ? orderedLevelKeys(data, name) : undefined;
    const calculated = formulas.get(name);
    return {
      name,
      cells,
      byRow,
      values: rows.map((r) => byRow[r]!),
      rows,
      ...(set === undefined ? {} : { set }),
      ...(variableType === undefined ? {} : { variableType }),
      ...(levelOrder === undefined ? {} : { levelOrder }),
      ...(calculated === undefined ? {} : { calculated }),
    };
  });
  const columns = data.summary ? summarized(read, lead - 1, data.summary === "sem") : read;
  return {
    titles: data.rows.map((row) => row[0] ?? null),
    columns,
    numeric: columns.filter((c) => c.values.length > 0),
    sets: isNested(data)
      ? nestedGroupsOf(columns).map((g) => ({ name: g.name, columns: g.subgroups.flatMap((s) => s.columns) }))
      : isGrouped(data)
        ? byGroup(columns)
        : columns.map((c) => ({ name: c.name, columns: [c] })),
    nested: isNested(data) ? nestedGroupsOf(columns) : [],
    variableTypes: types,
    rowLabels: rowLabelsOf(data),
    summary: summaryFormatOf(data),
  };
}

// ── Incremental reading (2.0.40 perf) ────────────────────────────────────
//
// A one-cell edit used to re-parse every column of the table into four
// fresh arrays. Now the diff against the recent version (table-diff.ts)
// proves which cells changed: unchanged columns carry over by reference,
// a changed column is patched at its changed rows (only those cells are
// re-parsed), and a column changed in most rows is re-parsed alone.
// Anything the diff cannot prove — a reshaped table, a format/structure
// change — falls back to the full reading above. Summary tables read
// through their Mean/SD/N triples instead (below): an untouched triple
// carries its summarized column over by reference. The result is
// identical to the full reading; the parity checks pin that over edit
// sequences.

/** Whether `prev`'s dataset columns line up with `data`'s one for one:
 *  same structure and formats, so only cell values (and the metadata
 *  resolved per column below) can differ. Two summary tables of the
 *  same kind line up triple for triple — but only with no resolved
 *  variable types or level orders in play, which the summary branch
 *  below does not resolve per column. */
function sameDatasetShape(prev: TableData, data: TableData): boolean {
  const summaryOk = data.summary
    ? prev.summary === data.summary &&
      !data.variableTypes &&
      !prev.variableTypes &&
      !data.levelOrder &&
      !prev.levelOrder
    : !prev.summary;
  return (
    summaryOk &&
    prev.groups === data.groups &&
    prev.replicates === data.replicates &&
    prev.subgroups === data.subgroups &&
    summaryFormatOf(prev) === summaryFormatOf(data) &&
    prev.xFormat === data.xFormat &&
    sameConversion(prev.xConversion, data.xConversion)
  );
}

/** How many columns a summary table's dataset holds: its lead columns
 *  plus one summarized column per Mean/SD/N triple — the count the
 *  incremental gate checks `prev` against. */
const summarizedCount = (data: TableData): number => {
  const prefix = leadOf(data) - 1;
  const span = data.columns.length - 1 - prefix;
  return prefix + (span >= 3 ? Math.floor(span / 3) : 0);
};

/** Rows whose exclusion toggled, by column: an excluded cell reads as
 *  blank, so toggling one changes the dataset without changing the
 *  stored cell. Malformed or out-of-range keys never match a cell in
 *  the full reading either, so they change nothing here. */
function excludedChanges(prev: TableData, data: TableData): Map<number, number[]> {
  const before = new Set(prev.excluded);
  const after = new Set(data.excluded);
  const out = new Map<number, number[]>();
  const add = (key: string) => {
    const [r, c] = key.split(",").map(Number);
    if (!Number.isInteger(r) || !Number.isInteger(c)) return;
    if (r < 0 || r >= data.rows.length || c < 1 || c >= data.columns.length) return;
    const rows = out.get(c);
    if (rows) {
      if (!rows.includes(r)) rows.push(r);
    } else out.set(c, [r]);
  };
  for (const key of before) if (!after.has(key)) add(key);
  for (const key of after) if (!before.has(key)) add(key);
  for (const rows of out.values()) rows.sort((a, b) => a - b);
  return out;
}

/** Two ascending row lists merged, duplicates dropped. */
function mergeRows(a: number[] | undefined, b: number[] | undefined): number[] {
  if (!a?.length) return b ?? [];
  if (!b?.length) return a;
  const out: number[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length || j < b.length) {
    const next = j >= b.length || (i < a.length && a[i] < b[j]) ? a[i++] : b[j++];
    if (out[out.length - 1] !== next) out.push(next);
  }
  return out;
}

type ColumnMeta = {
  variableType: VariableType | undefined;
  levelOrder: string[] | undefined;
  calculated: string | undefined;
};

/** `column` with its resolved type/level-order fields brought up to
 *  date — the same object back when they already match, so an unchanged
 *  column keeps its identity across versions. */
function withMeta(column: Column, meta: ColumnMeta): Column {
  if (
    column.variableType === meta.variableType &&
    column.levelOrder === meta.levelOrder &&
    column.calculated === meta.calculated
  )
    return column;
  const next = { ...column };
  if (meta.variableType === undefined) delete next.variableType;
  else next.variableType = meta.variableType;
  if (meta.levelOrder === undefined) delete next.levelOrder;
  else next.levelOrder = meta.levelOrder;
  if (meta.calculated === undefined) delete next.calculated;
  else next.calculated = meta.calculated;
  return next;
}

/** One column parsed in full (a column changed in most rows, or a
 *  date/elapsed X whose zero may have moved with the edit). */
function rebuildColumn(
  data: TableData,
  i: number,
  name: string,
  excluded: Set<string>,
  meta: ColumnMeta,
  lead: number,
): Column {
  const cells = data.rows.map((row, r) => (excluded.has(excludedKey(r, i + 1)) ? null : (row[i + 1] ?? null)));
  let byRow: (number | null)[];
  if (i === 0 && (data.xFormat === "date" || data.xFormat === "elapsed")) {
    const conversion: XConversion = data.xConversion ?? { units: "days" };
    const zero = data.xFormat === "date" ? xZeroMs(cells, conversion) : null;
    byRow = cells.map((cell) => convertXCell(cell, data.xFormat as "date" | "elapsed", conversion, zero));
  } else {
    byRow = cells.map(parseCell);
  }
  const rows: number[] = [];
  const values: number[] = [];
  byRow.forEach((v, r) => {
    if (v != null) {
      rows.push(r);
      values.push(v);
    }
  });
  const set = i + 1 >= lead ? seriesKeyOf(name) : undefined;
  return withMeta(
    {
      name,
      cells,
      byRow,
      values,
      rows,
      ...(set === undefined ? {} : { set }),
    },
    meta,
  );
}

/** A changed column patched at its changed rows: only those cells are
 *  re-parsed; the four arrays are copied only where a value actually
 *  moves (editing an excluded cell, or "1.0" → "1", leaves the reading
 *  — and the column object — exactly as it was). */
function patchColumn(
  data: TableData,
  i: number,
  prevColumn: Column,
  changedRows: number[],
  excluded: Set<string>,
  meta: ColumnMeta,
): Column {
  const c = i + 1;
  let cellsCopy: (string | null)[] | null = null;
  let byRowCopy: (number | null)[] | null = null;
  let statusFlip = false;
  let numericChanged = false;
  for (const r of changedRows) {
    const cell = excluded.has(excludedKey(r, c)) ? null : (data.rows[r][c] ?? null);
    if (cell !== prevColumn.cells[r]) {
      cellsCopy ??= [...prevColumn.cells];
      cellsCopy[r] = cell;
    }
    const value = parseCell(cell);
    if (value !== prevColumn.byRow[r]) {
      byRowCopy ??= [...prevColumn.byRow];
      byRowCopy[r] = value;
      if ((value === null) !== (prevColumn.byRow[r] === null)) statusFlip = true;
      else if (value !== null) numericChanged = true;
    }
  }
  const cells = cellsCopy ?? prevColumn.cells;
  const byRow = byRowCopy ?? prevColumn.byRow;
  let values = prevColumn.values;
  let rows = prevColumn.rows;
  if (statusFlip) {
    rows = [];
    values = [];
    byRow.forEach((v, r) => {
      if (v != null) {
        rows.push(r);
        values.push(v);
      }
    });
  } else if (numericChanged) {
    values = [...prevColumn.values];
    for (const r of changedRows) {
      const value = byRow[r];
      if (value == null) continue;
      // The row's slot in the (unchanged) numeric-row index.
      let lo = 0;
      let hi = rows.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (rows[mid] < r) lo = mid + 1;
        else hi = mid;
      }
      values[lo] = value;
    }
  }
  if (
    cells === prevColumn.cells &&
    byRow === prevColumn.byRow &&
    values === prevColumn.values &&
    rows === prevColumn.rows
  )
    return withMeta(prevColumn, meta);
  return withMeta({ ...prevColumn, cells, byRow, values, rows }, meta);
}

/** The resolved variable types, incrementally: a stored entry as stored
 *  (variableTypesOf semantics), else the previous detection for a
 *  column proven unchanged — but only when that detection was itself
 *  detected, never a stored entry the new version dropped. */
function resolveTypes(
  data: TableData,
  prev: TableData,
  prevDataset: Dataset,
  changed: Map<number, number[]>,
): Record<string, VariableTypeInfo> {
  if (!data.variableTypes) return {};
  const names = data.columns.slice(1);
  const out: Record<string, VariableTypeInfo> = {};
  names.forEach((name, i) => {
    const stored = data.variableTypes![name];
    if (stored) {
      out[name] = stored;
      return;
    }
    const kept =
      !changed.has(i + 1) && prev.variableTypes?.[name] === undefined && names.indexOf(name) === names.lastIndexOf(name)
        ? prevDataset.variableTypes?.[name]
        : undefined;
    out[name] = kept ?? { type: detectColumnType(data, i + 1), manual: false };
  });
  return out;
}

/** A column's resolved level order, incrementally: carried over when
 *  the stored order, the column it is read from (the first column of
 *  that name, as entryLevelKeys reads it) and the categorical verdict
 *  are all unchanged; else resolved exactly as orderedLevelKeys does,
 *  with the type already in hand instead of re-resolving every type. */
function resolveLevelOrder(
  data: TableData,
  prev: TableData,
  prevDataset: Dataset,
  name: string,
  firstChanged: boolean,
  types: Record<string, VariableTypeInfo>,
): string[] | undefined {
  const stored = data.levelOrder?.[name];
  if (!stored) return undefined;
  // An untyped table (no variableTypes record): the full reading still
  // resolves the order through orderedLevelKeys, which detects the
  // column type itself — `types` here is empty for such tables, so
  // reading the verdict from it would call every column non-categorical
  // and drop the stored order (seq 340 regression, 2.0.40 gate).
  if (!types[name]) return orderedLevelKeys(data, name);
  const prevStored = prev.levelOrder?.[name];
  const prevColumn = prevDataset.columns[data.columns.indexOf(name) - 1];
  if (
    !firstChanged &&
    prevStored &&
    prevColumn?.levelOrder !== undefined &&
    prevStored.length === stored.length &&
    prevStored.every((k, i) => k === stored[i]) &&
    (prevDataset.variableTypes?.[name]?.type === "categorical") === (types[name]?.type === "categorical")
  )
    return prevColumn.levelOrder;
  if (types[name]?.type !== "categorical") return [];
  const entry = entryLevelKeys(data, name);
  const resolved = stored.filter((k) => entry.includes(k));
  for (const k of entry) if (!resolved.includes(k)) resolved.push(k);
  return resolved;
}

/** The row-label source column (rowLabelsOf's reading), or null for the
 *  row titles. */
function labelSource(data: TableData, types: Record<string, VariableTypeInfo> | undefined): number | null {
  if (data.variableTypes === undefined || data.labelVariable === undefined) return null;
  if (types?.[data.labelVariable]?.type !== "label") return null;
  const c = data.columns.indexOf(data.labelVariable);
  return c < 0 ? null : c;
}

/** A raw-text column (titles, row labels) patched at its changed rows,
 *  the same array back when nothing in it moved. */
function patchRawColumn(
  prev: (string | null)[],
  data: TableData,
  c: number,
  changedRows: number[] | undefined,
): (string | null)[] {
  if (!changedRows?.length) return prev;
  let copy: (string | null)[] | null = null;
  for (const r of changedRows) {
    const cell = data.rows[r][c] ?? null;
    if (cell !== prev[r]) {
      copy ??= [...prev];
      copy[r] = cell;
    }
  }
  return copy ?? prev;
}

/** A summary table's columns, incrementally. Lead columns patch or
 *  rebuild exactly as raw columns do (no variable types or level orders
 *  are in play — sameDatasetShape gated those out, so the metadata is
 *  empty). A Mean/SD/N triple with no changed cell carries its previous
 *  summarized column over by reference; a changed triple re-reads its
 *  three raw columns in full and re-summarizes — still one triple's
 *  parse instead of the table's. */
function summaryColumnsIncremental(
  data: TableData,
  prevDataset: Dataset,
  changed: Map<number, number[]>,
  excluded: Set<string>,
): Column[] {
  const lead = leadOf(data);
  const prefix = lead - 1;
  const names = data.columns.slice(1);
  const raw = names.length;
  const sets = raw - prefix >= 3 ? Math.floor((raw - prefix) / 3) : 0;
  const meta: ColumnMeta = { variableType: undefined, levelOrder: undefined, calculated: undefined };
  const columns: Column[] = [];
  for (let i = 0; i < prefix; i++) {
    const prevColumn = prevDataset.columns[i];
    const changedRows = changed.get(i + 1);
    if (!changedRows?.length) {
      columns.push(prevColumn);
      continue;
    }
    const xConverted = i === 0 && (data.xFormat === "date" || data.xFormat === "elapsed");
    if (xConverted || changedRows.length > Math.max(8192, data.rows.length / 2))
      columns.push(rebuildColumn(data, i, names[i], excluded, meta, lead));
    else columns.push(patchColumn(data, i, prevColumn, changedRows, excluded, meta));
  }
  for (let k = 0; k < sets; k++) {
    const base = prefix + 3 * k;
    if (!changed.has(base + 1) && !changed.has(base + 2) && !changed.has(base + 3)) {
      columns.push(prevDataset.columns[prefix + k]);
      continue;
    }
    const triple = [0, 1, 2].map((j) => rebuildColumn(data, base + j, names[base + j], excluded, meta, lead));
    columns.push(summarized(triple, 0, data.summary === "sem")[0]);
  }
  return columns;
}

function readTableIncremental(data: TableData): Dataset | null {
  const diff: TableDiff | null = tableDiffFromRecent(
    data,
    (prev) =>
      cache.has(prev) &&
      sameDatasetShape(prev, data) &&
      cache.get(prev)!.columns.length === (data.summary ? summarizedCount(data) : data.columns.length - 1),
  );
  if (!diff) return null;
  const prev = diff.prev;
  const prevDataset = cache.get(prev)!;
  const excluded = new Set(data.excluded);
  // Changed cells: stored values that moved, plus exclusion toggles.
  const toggled = prev.excluded === data.excluded ? new Map<number, number[]>() : excludedChanges(prev, data);
  const changed = new Map<number, number[]>();
  for (const c of new Set([...diff.changedByColumn.keys(), ...toggled.keys()]))
    changed.set(c, mergeRows(diff.changedByColumn.get(c), toggled.get(c)));
  const types: Record<string, VariableTypeInfo> = data.summary ? {} : resolveTypes(data, prev, prevDataset, changed);
  const lead = leadOf(data);
  const names = data.columns.slice(1);
  const columns: Column[] = data.summary
    ? summaryColumnsIncremental(data, prevDataset, changed, excluded)
    : names.map((name, i): Column => {
    const prevColumn = prevDataset.columns[i];
    const meta: ColumnMeta = {
      variableType: types[name]?.type,
      levelOrder: resolveLevelOrder(data, prev, prevDataset, name, changed.has(names.indexOf(name) + 1), types),
      calculated: data.calculated?.find((v) => v.name === name)?.formula,
    };
    const changedRows = changed.get(i + 1);
    if (!changedRows?.length) return withMeta(prevColumn, meta);
    const xConverted = i === 0 && (data.xFormat === "date" || data.xFormat === "elapsed");
    if (xConverted || changedRows.length > Math.max(8192, data.rows.length / 2))
      return rebuildColumn(data, i, name, excluded, meta, lead);
    return patchColumn(data, i, prevColumn, changedRows, excluded, meta);
    });
  const titles = patchRawColumn(prevDataset.titles, data, 0, diff.changedByColumn.get(0));
  const source = labelSource(data, types);
  const prevSource = labelSource(prev, prevDataset.variableTypes);
  const rowLabels =
    source === prevSource && prevDataset.rowLabels
      ? patchRawColumn(prevDataset.rowLabels, data, source ?? 0, diff.changedByColumn.get(source ?? 0))
      : rowLabelsOf(data);
  return {
    titles,
    columns,
    numeric: columns.filter((c) => c.values.length > 0),
    sets: isNested(data)
      ? nestedGroupsOf(columns).map((g) => ({ name: g.name, columns: g.subgroups.flatMap((s) => s.columns) }))
      : isGrouped(data)
        ? byGroup(columns)
        : columns.map((c) => ({ name: c.name, columns: [c] })),
    nested: isNested(data) ? nestedGroupsOf(columns) : [],
    variableTypes: types,
    rowLabels,
    summary: summaryFormatOf(data),
  };
}

/** A table of summaries' columns: those before its data sets (`lead`), then each data set's
 *  Mean, SD (or SEM) and N as one column of means named for it, its SD and N beside. */
function summarized(columns: Column[], lead: number, sem: boolean): Column[] {
  const sets: Column[] = [];
  for (let i = lead; i + 2 < columns.length; i += 3) {
    const [mean, spread, n] = columns.slice(i, i + 3);
    const sd = spread.byRow.map((v, r) =>
      !sem || v == null ? v : n.byRow[r] == null ? null : v * Math.sqrt(n.byRow[r]!),
    );
    const { set, ...means } = mean;
    // A stored SEM whose N is blank cannot become an SD, but the SEM
    // itself is still the row's error for a sem display (Low#80 twin):
    // keep it beside the (null) SD instead of discarding it.
    sets.push({ ...means, name: set!, spread: { sd, n: n.byRow, ...(sem ? { sem: spread.byRow } : {}) } });
  }
  return [...columns.slice(0, lead), ...sets];
}

/** An XY table's X (its first data column, whatever its name; undefined while it
 *  holds no number) and its Y data sets holding numbers: a column, or its replicates. */
export function splitXY(columns: Column[]): { x?: Column; ys: DataSet[] } {
  const [x, ...ys] = columns;
  return {
    x: x?.values.length ? x : undefined,
    ys: byGroup(ys).filter((s) => s.columns.some((c) => c.values.length > 0)),
  };
}

/** Resolve a pinned Y dataset, including Prism's contiguous Name_1, Name_2 replicates. */
export function xyDataSetAt(
  columns: Column[],
  index: number,
  name?: string,
  /** Recorded replicate extent of this pin (Prism import, Low#45): > 1
   *  proves the bare-name coexistence was present at import, so the
   *  family resolves despite it. Absent on every user-created pin. */
  extent?: number,
): DataSet | undefined {
  const first = columns[index];
  if (index <= 0 || !first) return undefined;
  // The replicates branch only when no column is named exactly `name`:
  // with a bare `name` column still present, a pin onto `name_1` means the
  // table shifted under the fit — fall through to the fallback, which
  // names the set "name_1" and fails the name check, so the fit reports
  // the move instead of silently running on the replicates family.
  // `extent` is the one explicit exception (Low#45): the Prism importer
  // records the replicate count it emitted for this pin when a bare
  // same-titled dataset coexists by construction, and that recorded
  // identity — not the bare column's later arrival — resolves the family.
  // A pin without the recorded extent keeps the stale-column guard above.
  // Sweep 132: a recorded extent is a cap, not just proof of coexistence
  // — a later-added contiguous replicate beyond it must not pool in, and
  // a fractional/huge-from-file extent is no proof at all.
  // Sweep 133: an extent larger than the columns actually present
  // from `index` on is no proof at all — a crafted extent of 1e9
  // bypassed the bare-name stale-column guard for a family that
  // could not possibly hold that many replicates.
  const validExtent =
    extent !== undefined && Number.isInteger(extent) && extent >= 2 && extent <= columns.length - index
      ? extent
      : undefined;
  if (
    name !== undefined &&
    first.set === undefined &&
    first.name === `${name}_1` &&
    (validExtent !== undefined || !columns.some((c) => c.name === name))
  ) {
    const replicates = [first];
    while (
      (validExtent === undefined || replicates.length < validExtent) &&
      columns[index + replicates.length]?.name === `${name}_${replicates.length + 1}`
    ) {
      replicates.push(columns[index + replicates.length]);
    }
    return { name, columns: replicates };
  }
  const dataset = byGroup(columns.slice(1)).find((set) => set.columns.includes(first));
  return name === undefined || first.name === name || dataset?.name === name ? dataset : undefined;
}

/** A data set's points against X: every replicate's value where X has one, row by row
 *  (each replicate a point, as regressions take them), with the column it is in. */
export function xyPoints(x: Column, set: DataSet): { x: number[]; y: number[]; rows: number[]; columns: string[] } {
  const points = set.columns
    .flatMap((c) => pairUp(x, c).rows.map((r) => ({ r, y: c.byRow[r]!, column: c.name })))
    .sort((a, b) => a.r - b.r);
  return {
    x: points.map((p) => x.byRow[p.r]!),
    y: points.map((p) => p.y),
    rows: points.map((p) => p.r),
    columns: points.map((p) => p.column),
  };
}

/** The numbers `columns` hold at row `r` (a data set's replicates there). */
export const valuesAt = (columns: Column[], r: number) =>
  columns.flatMap((c) => (c.byRow[r] == null ? [] : [c.byRow[r]!]));

/** A data set's values at each X (the rows where X and a replicate hold a number). */
export function xyRows(x: Column, set: DataSet): { x: number[]; values: number[][]; rows: number[] } {
  const rows = x.rows.filter((r) => set.columns.some((c) => c.byRow[r] != null));
  return {
    x: rows.map((r) => x.byRow[r]!),
    values: rows.map((r) => valuesAt(set.columns, r)),
    rows,
  };
}

/** Reorders discovered level names by a stored level order (seq 340): a
 *  level whose normalized key sits in the order takes that position; a
 *  level the order doesn't name stays after them, in discovery order. Two
 *  spellings of one level ("Female" / "female") share a key and keep their
 *  discovery order — the sort is stable. Without an order, the list is
 *  returned as discovered. */
export function orderLevels(levels: string[], levelOrder?: readonly string[]): string[] {
  if (!levelOrder || levelOrder.length === 0) return levels;
  const pos = new Map(levelOrder.map((k, i) => [k, i]));
  return [...levels].sort((a, b) => {
    const pa = pos.get(a.trim().toLowerCase());
    const pb = pos.get(b.trim().toLowerCase());
    if (pa === undefined && pb === undefined) return 0;
    if (pa === undefined) return 1;
    if (pb === undefined) return -1;
    return pa - pb;
  });
}

/** Distinct non-blank cell texts of a column, in first-appearance order — a
 *  grouping variable's levels (integer codes or text, e.g. "Female"/"Male").
 *  The Multiple Variables analyses split their rows by these (a t test's two
 *  groups, a survival analysis's groups), as Extract and rearrange does.
 *  When the column carries a stored level order (seq 340), the levels come
 *  back in that order instead.
 *
 *  Levels group case-insensitively (seq 359), as the variable-types panel
 *  reads them ("Male" and "male" are one level, keyed by `levelKey`): the
 *  display name is the first-seen spelling. `canonicalLevelOf` resolves a
 *  row's cell to that display name, so analyses pool case-variant rows into
 *  the level the panel shows instead of splitting or dropping them. */
export function levelsOf(column: Column): string[] {
  const seen = new Set<string>();
  const levels: string[] = [];
  for (const cell of column.cells) {
    const t = cell?.trim();
    if (t) {
      const k = levelKey(t);
      if (!seen.has(k)) {
        seen.add(k);
        levels.push(t);
      }
    }
  }
  return orderLevels(levels, column.levelOrder);
}

/** One Multiple Variables column as a variable object (seq 358): the
 *  single reading of a table's variables the pickers and graph defaults
 *  share — its resolved type (seq 331; absent on untyped tables, whose
 *  consumers fall back to the cells as before), whether the user set
 *  that type by hand, and, for a categorical variable, its levels in
 *  display order (seq 340; empty otherwise). Analyses already refuse
 *  label variables (wizards/shared isLabel, predictors.ts); graph
 *  variable pickers and defaults read the same rule from here, so a
 *  label column is never offered as a graph's X, Y or size variable
 *  either. Calculated variables are ordinary columns in this reading —
 *  their formulas live on TableData, not on the Dataset. */
export interface VariableObject {
  name: string;
  type?: VariableType;
  manual: boolean;
  levels: string[];
  column: Column;
}

/** A column excluded from variable pickers and graph defaults by its
 *  resolved type: a label variable (seq 331 half B). Untyped columns
 *  (no variableType) are never excluded — they read exactly as before. */
export const isLabelVariable = (column: { variableType?: VariableType }): boolean =>
  column.variableType === "label";

/** Every data column of a reading as variable objects, in table order
 *  (seq 358). Pure over the cached Dataset — the levels scan runs only
 *  for categorical columns, and only when asked (`withLevels: false`
 *  on hot paths like the graph view's picker names, which need types
 *  and values only). */
export function variableObjectsOf(table: Dataset, opts: { withLevels?: boolean } = {}): VariableObject[] {
  return table.columns.map((column) => ({
    name: column.name,
    type: column.variableType,
    manual: table.variableTypes?.[column.name]?.manual ?? false,
    levels: opts.withLevels === false || column.variableType !== "categorical" ? [] : levelsOf(column),
    column,
  }));
}

/** The level in `levels` a cell belongs to (its canonical display name), or
 *  undefined for a blank cell or one matching no level — the row-side of
 *  `levelsOf`'s case-insensitive grouping (seq 359). */
export function canonicalLevelOf(levels: readonly string[], text: string | null | undefined): string | undefined {
  const t = text?.trim();
  if (!t) return undefined;
  const k = levelKey(t);
  return levels.find((l) => levelKey(l) === k);
}

/** One grouping relation of a table (seq 359): a column whose rows split
 *  into two or more levels, with those levels in display order. A
 *  label-typed column never groups (seq 331); a numeric-coded column does
 *  (its codes are its levels), matching what the analysis wizards offer as
 *  grouping variables and factors. */
export interface Grouping {
  name: string;
  levels: string[];
  /** The column's resolved variable type, when the table carries types. */
  variableType?: VariableType;
  /** Whether the type was set by hand (vs auto-detected). */
  manual: boolean;
}

/** Every grouping relation of `table`, in column order — the one reading
 *  the wizards' grouping candidates mirror, so a variable the panel shows
 *  as one level is one group in every analysis that splits by it. */
export function groupingsOf(table: Dataset): Grouping[] {
  const out: Grouping[] = [];
  for (const c of table.columns) {
    if (c.variableType === "label") continue;
    const levels = levelsOf(c);
    if (levels.length < 2) continue;
    out.push({
      name: c.name,
      levels,
      ...(c.variableType === undefined ? {} : { variableType: c.variableType }),
      manual: table.variableTypes?.[c.name]?.manual ?? false,
    });
  }
  return out;
}

/** The columns of one Y data set: the column itself, its replicate columns —
 *  "Control" → "Control_1", "Control_2", … (Prism's import) or "Control:Y1",
 *  "Control:Y2", … (a Titer table's sub-columns, grouped under the set) —
 *  so a Titer fit that names the data set fits every replicate point, as
 *  Prism does. A plain column name is unchanged. */
export function datasetColumns(columns: Column[], name: string): Column[] {
  const exact = columns.find((c) => c.name === name);
  if (exact) return [exact];
  const pooled = columns.filter((c) => c.set === name);
  if (pooled.length) return pooled;
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const replicate = new RegExp(`^${escaped}_\\d+$`);
  return columns.filter((c) => replicate.test(c.name));
}

/** Why an XY table can't be analyzed or drawn yet, if it can't: X (its first data column)
 *  needs numbers, and so does a Y column — `y`, when one is chosen. */
export function xyProblem(
  columns: Column[],
  y?: string,
  yColumn?: number,
  /** Recorded replicate extent of the pin (see xyDataSetAt, Low#45). */
  extent?: number,
): string | undefined {
  const [x, ...ys] = columns;
  if (!x?.values.length) {
    const name = x?.name ?? "X";
    const text = x?.cells.find((c) => c?.trim());
    return text
      ? `“${name}”, the X column, holds text (“${text}”). X values must be numbers.`
      : `“${name}”, the X column, is empty. Type the X values (times, doses…) in it.`;
  }
  // TITER-588 follow-up: when the fit pins its Y by column index, the
  // indexed column IS the source — a moved or missing column is an
  // error, never a silent re-fit on another same-named column.
  if (yColumn !== undefined) {
    const col = columns[yColumn];
    if (!col)
      return `The source column for this fit is gone — the table no longer has a column ${yColumn + 1}. Re-point the analysis.`;
    if (col === x) return `“${col.name}” is the X column, not a Y column — re-point the analysis.`;
    const dataset = xyDataSetAt(columns, yColumn, y, extent);
    if (!dataset)
      return `The source column for this fit moved — column ${yColumn + 1} is now “${col.name}”, not “${y}”. Re-point the analysis.`;
    if (!dataset.columns.some((c) => c.values.length)) return `“${dataset.name}” holds no numbers yet.`;
    return undefined;
  }
  const chosen = y === undefined ? ys : ys.filter((c) => (c.set ?? c.name) === y);
  if (!chosen.some((c) => c.values.length))
    return y === undefined ? "No Y column holds numbers yet." : `“${y}” holds no numbers yet.`;
}

/** The rows where both columns hold a number: how X and Y pair up. */
export function pairUp(a: Column, b: Column): { x: number[]; y: number[]; rows: number[] } {
  const rows = a.rows.filter((r) => b.byRow[r] != null);
  return { x: rows.map((r) => a.byRow[r]!), y: rows.map((r) => b.byRow[r]!), rows };
}

/** A grouped table's groups ("A" for "A:Y1", "A:Y2"…), in table order, each with
 *  its replicate columns. Groups without a single number are left out: `groups`
 *  on the table says how many exist, not how many hold data. */
export function groupsOf(columns: Column[]): DataSet[] {
  const named = columns.map((c) => ({ ...c, set: c.set ?? seriesKeyOf(c.name) }));
  return byGroup(named).filter((g) => g.columns.some((c) => c.values.length > 0));
}

/** Columns gathered by data set (a column alone, or a group: "A" for "A:Y1", "A:Y2"…),
 *  in table order. */
function byGroup(columns: Column[]): DataSet[] {
  const sets: DataSet[] = [];
  const groups = new Map<string, DataSet>();
  for (const c of columns) {
    const group = c.set === undefined ? undefined : groups.get(c.set);
    if (group) group.columns.push(c);
    else {
      const set = { name: c.set ?? c.name, columns: [c] };
      if (c.set !== undefined) groups.set(c.set, set);
      sets.push(set);
    }
  }
  return sets;
}

/** A nested table's groups ("A" for "A:S1:R1"…), each with its subgroups
 *  ("S1" for "A:S1:R1"…), in table order. The split is from the right:
 *  the last two segments are subgroup:replicate and everything before
 *  them is the group — a merged multi-table dataset qualifies an extra
 *  table's columns as "<table> — <group>:<subgroup>:<replicate>", so a
 *  table name holding ":" ("Dose:Response — G1:S1:R1") still parses, with
 *  the qualified group name kept whole, instead of the whole extra table
 *  being silently dropped. A column with fewer than three ":"-separated
 *  segments belongs to no subgroup and is left out — a nested table's
 *  columns are all "group:subgroup:replicate" by construction, so this
 *  only bites on a hand-edited name. Subgroups without a single number
 *  are kept here (the nested runners must see them to name the ones
 *  they drop); callers that only want data pass the numeric columns. */
export function nestedGroupsOf(columns: Column[]): NestedGroup[] {
  const groups = new Map<string, Map<string, Column[]>>();
  for (const c of columns) {
    const parts = c.name.split(":");
    if (parts.length < 3) continue;
    const group = parts.slice(0, parts.length - 2).join(":");
    const subgroup = parts[parts.length - 2];
    let subs = groups.get(group);
    if (!subs) groups.set(group, (subs = new Map()));
    subs.set(subgroup, [...(subs.get(subgroup) ?? []), c]);
  }
  return [...groups].map(([name, subs]) => ({
    name,
    subgroups: [...subs].map(([sub, cols]) => ({ name: sub, columns: cols })),
  }));
}

/** The columns of the data sets named, in their order. */
export function setColumns(table: Dataset, names: string[]): Column[] {
  return names.flatMap((name) => table.sets.find((s) => s.name === name)?.columns ?? []);
}

/** The series a table's graphs draw, in order: the Y series of a table with an X, a grouped
 *  table's groups, else its columns holding numbers. A series' default color is
 *  the palette color at its position here, in the table and in every graph. */
export function seriesOf(data: TableData, type: TableType): string[] {
  return seriesOfDataset(readTable(data), type);
}

/** `seriesOf`, over an already-read dataset — the merged dataset of a
 *  multi-table graph (#48) has no single `TableData` to read from. */
export function seriesOfDataset(dataset: Dataset, type: TableType): string[] {
  const { columns, numeric } = dataset;
  if (hasXColumn(type)) return splitXY(columns).ys.map((c) => c.name);
  if (type === "grouped") return groupsOf(numeric).map((g) => g.name);
  if (type === "nested") return nestedGroupsOf(numeric).map((g) => g.name);
  return numeric.map((c) => c.name);
}
