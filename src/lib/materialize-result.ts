// Materialize a data-operation analysis's result values as a real table
// (seq 343): the Transform/Normalize picker already makes live computed
// tables, and extract-rearrange / prune-rows already offered "Create table"
// for their outputs — the remaining data ops (transform-data,
// transform-concentrations, normalize, remove-baseline, fraction-of-total,
// transpose) kept their values in the results sheet only, so the next
// analysis or graph could not use them. Each builder here turns one such
// result section into the TableData the results view hands to
// `onCreateTable`, at the source's row positions: a value the operation
// could not produce stays blank, exactly as the results sheet shows it.
// Rows carrying an X (XY sources) materialize as XY tables
// (Title | X | value); the rest as Column tables (row title | value).
import { formatCellNumber } from "./numeric";
import type { TableData, TableType } from "../store/types";
import type {
  BaselineRemovedColumn,
  ColumnMathResult,
  ConvertedColumn,
  FractionOfTotalColumn,
  NormalizedColumn,
  TransformedColumn,
  TransposedTable,
} from "../stats/types";

/** A materialized result: the new table's type and its data. */
export interface MaterializedTable {
  tableType: TableType;
  table: TableData;
}

/** A result value as a cell holds it: the exact double, or blank when the
 *  operation produced none (null, or a non-finite overflow). */
const cell = (v: number | null | undefined): string | null =>
  v == null || !Number.isFinite(v) ? null : formatCellNumber(v);

/** One result row with its row title (and X on XY sources), as a table row. */
interface TitledRow {
  row: string;
  x?: number | null;
  /** 0-based source row; absent on results saved before it existed. */
  sourceIndex?: number;
}

/** `base`, numbered (`base 2`, `base 3`…) until no header already taken
 *  has it — column names are treated as unique everywhere downstream. */
const uniqueHeader = (base: string, taken: readonly string[]): string => {
  let name = base;
  for (let i = 2; taken.includes(name); i++) name = `${base} ${i}`;
  return name;
};

/** Sweep 131: a saved result's source positions are untrusted input —
 *  a huge/negative/fractional sourceIndex or sourceRows must not size
 *  the created table (one crafted result allocated unbounded rows).
 *  Positions are integers in [0, MAX); anything else falls back to the
 *  listed order, and the table caps at MAX rows. */
const MAX_MATERIALIZED_ROWS = 1_000_000;
const validSourceIndex = (v: unknown, fallback: number): number =>
  typeof v === "number" && Number.isInteger(v) && v >= 0 && v < MAX_MATERIALIZED_ROWS ? v : fallback;
const validSourceRows = (v: unknown): number =>
  typeof v === "number" && Number.isInteger(v) && v > 0 ? Math.min(v, MAX_MATERIALIZED_ROWS) : 0;

/** Each row's materialized position (sweep 132/133): a valid
 *  sourceIndex stands; an invalid one falls back to its listed
 *  position — or the next free position when that is another row's
 *  valid index, so the fallback cannot overwrite (and silently
 *  drop) that row. A DUPLICATE valid sourceIndex (crafted/corrupt
 *  saved result) likewise relocates to the next free position
 *  instead of overwriting the first row at that index. Relocation
 *  scans from a monotonic pointer, so a crafted block of taken
 *  positions is crossed once, not once per relocated row (the
 *  per-row rescan was O(n²)). */
function sourcePositions(rows: readonly { sourceIndex?: unknown }[]): number[] {
  const taken = new Set<number>();
  for (const r of rows) {
    const v = validSourceIndex(r.sourceIndex, -1);
    if (v >= 0) taken.add(v);
  }
  const claimed = new Set<number>();
  let scan = 0;
  let wrapScan = 0;
  const relocate = (start: number): number => {
    let p = Math.max(start, scan);
    while (p < MAX_MATERIALIZED_ROWS && taken.has(p)) p++;
    if (p >= MAX_MATERIALIZED_ROWS) {
      // Sweep 134: relocation past the row cap landed outside the
      // created table, silently dropping the row (two duplicates at
      // index MAX-1 lost the second). Wrap to the first free slot
      // below the cap instead; its own monotonic pointer keeps a
      // crafted block from being rescanned per wrapped row. (More
      // rows than the cap cannot all fit; the wrap then reuses the
      // first slot past the taken set, as the table truncates anyway.)
      p = wrapScan;
      while (taken.has(p)) p++;
      wrapScan = p + 1;
    } else {
      scan = p + 1;
    }
    taken.add(p);
    return p;
  };
  return rows.map((r, i) => {
    const v = validSourceIndex(r.sourceIndex, -1);
    if (v >= 0 && !claimed.has(v)) {
      claimed.add(v);
      return v;
    }
    return relocate(v >= 0 ? v + 1 : i);
  });
}

/** Title | value for Column sources, Title | X | value for XY ones — the
 *  shape an extracted XY table already uses (see extract-rearrange). The
 *  value column's name is uniquified against the fixed headers (Low
 *  #257): a Y result literally named "X" (or "Title") must not produce
 *  two headers with the same name. */
function titled<R extends TitledRow>(
  columnName: string,
  rows: readonly R[],
  values: (r: R) => (number | null | undefined)[],
  sourceRows?: number,
): MaterializedTable {
  const hasX = rows.some((r) => r.x !== undefined);
  const fixed = hasX ? ["Title", "X"] : [""];
  // Sparse runners list only rows holding values; the created table keeps
  // every source position (blank where the runner produced no row), so a
  // row-indexed read lines up with the source. Results saved before
  // sourceIndex existed keep their listed order (enumerate positions).
  const positions = sourcePositions(rows);
  const present = new Map<number, R>(rows.map((r, i) => [positions[i]!, r]));
  let lastPresent = -1;
  for (const i of present.keys()) if (i > lastPresent) lastPresent = i;
  const total = rows.length ? Math.min(MAX_MATERIALIZED_ROWS, Math.max(validSourceRows(sourceRows), lastPresent + 1)) : 0;
  const width = rows.length ? values(rows[0]).length : 0;
  const out: (string | null)[][] = [];
  for (let i = 0; i < total; i++) {
    const r = present.get(i);
    out.push(
      r
        ? [r.row, ...(hasX ? [cell(r.x)] : []), ...values(r).map(cell)]
        : [null, ...(hasX ? [null] : []), ...Array<string | null>(width).fill(null)],
    );
  }
  return {
    tableType: hasX ? "xy" : "column",
    table: {
      columns: [...fixed, uniqueHeader(columnName, fixed)],
      rows: out,
    },
  };
}

/** "transform-data": one Column table of the transformed values, row-aligned
 *  with the source column (blank source rows and untransformable values
 *  blank). The result carries no row titles, so the title column is empty. */
export function materializeTransformed(t: TransformedColumn): MaterializedTable {
  return {
    tableType: "column",
    table: {
      columns: ["", t.label],
      rows: t.original.map((_, i) => [null, cell(t.values[i])]),
    },
  };
}

/** "transform-concentrations": the converted values at their source rows —
 *  rows holding no numeric concentration stay blank, so positions line up
 *  with the source table (and a log transform can follow for a dose fit). */
export function materializeConverted(c: ConvertedColumn): MaterializedTable {
  // Size to the source table, not the last converted row (sweep
  // 129): trailing non-numeric source rows stay as blanks, so row
  // positions line up with the source as claimed.
  const validRow = (v: { row: number }) =>
    typeof v.row === "number" && Number.isInteger(v.row) && v.row >= 1 && v.row <= MAX_MATERIALIZED_ROWS;
  const length = Math.min(
    MAX_MATERIALIZED_ROWS,
    c.values.reduce((m, v) => (validRow(v) ? Math.max(m, v.row) : m), validSourceRows(c.sourceRows)),
  );
  const rows: (string | null)[][] = Array.from({ length }, () => [null, null]);
  for (const v of c.values) if (validRow(v) && v.row <= length) rows[v.row - 1] = [null, cell(v.converted)];
  return {
    tableType: "column",
    table: { columns: ["", `${c.column} (${c.toUnit})`], rows },
  };
}

/** "normalize": the rescaled values of one column. */
export function materializeNormalized(n: NormalizedColumn): MaterializedTable {
  return titled(n.column, n.rows, (r) => [r.normalized], n.sourceRows);
}

/** "remove-baseline": the baseline-subtracted values of one column. */
export function materializeBaselineRemoved(b: BaselineRemovedColumn): MaterializedTable {
  return titled(b.column, b.rows, (r) => [r.subtracted], b.sourceRows);
}

/** "fraction-of-total": the divided values of one column — plus, in "all"
 *  mode, the row-total and grand-total fractions the result also carries. */
export function materializeFractionsOfTotal(f: FractionOfTotalColumn): MaterializedTable {
  const withExtras = f.rows.some((r) => r.rowValue !== undefined || r.grandValue !== undefined);
  const base = titled(f.column, f.rows, (r) => [r.value], f.sourceRows);
  if (!withExtras) return base;
  // Extras follow the same source positions as the padded base rows.
  const positions = sourcePositions(f.rows);
  const extra = (key: "rowValue" | "grandValue") =>
    new Map(f.rows.map((r, i) => [positions[i]!, cell(r[key])]));
  const perRow = extra("rowValue");
  const perGrand = extra("grandValue");
  // Sweep 131: extras uniquify against the base headers (and each
  // other) — a base column already named "X (row)" must not duplicate.
  const rowHeader = uniqueHeader(`${f.column} (row)`, base.table.columns);
  const grandHeader = uniqueHeader(`${f.column} (grand)`, [...base.table.columns, rowHeader]);
  return {
    ...base,
    table: {
      ...base.table,
      columns: [...base.table.columns, rowHeader, grandHeader],
      rows: base.table.rows.map((row, i) => [...row, perRow.get(i) ?? null, perGrand.get(i) ?? null]),
    },
  };
}

/** "remove-baseline" column-math mode: the combined column, named as the
 *  results sheet names it ("Y − C"). */
export function materializeColumnMath(m: ColumnMathResult): MaterializedTable {
  const symbol = { subtract: "−", divide: "/", multiply: "×", add: "+" }[m.operation];
  return titled(`${m.a} ${symbol} ${m.b}`, m.rows, (r) => [r.result], m.sourceRows);
}

/** `base`, or `base 2`, `base 3`… when a name already in the table has it
 *  (the wand/batch-analysis rule). */
function uniqueColumnName(base: string, taken: string[]): string {
  let name = base;
  for (let i = 2; taken.includes(name); i++) name = `${base} ${i}`;
  return name;
}

/** "transpose": the swapped table as-is — numbers as numbers, source text
 *  kept as text, blanks blank. Column names are made unique first (two
 *  source rows titled alike transpose to two alike columns, and a row
 *  titled `Title` collides with the row-title header): analyses pick
 *  columns by name, so a duplicate would make the second dataset
 *  unselectable. Already-unique names pass through unchanged. */
export function materializeTransposed(t: TransposedTable): MaterializedTable {
  const taken: string[] = [];
  const columns = t.columns.map((c) => {
    const name = uniqueColumnName(c, taken);
    taken.push(name);
    return name;
  });
  return {
    tableType: "column",
    table: {
      columns,
      rows: t.rows.map((row) => row.map((c) => (typeof c === "string" ? c : cell(c)))),
    },
  };
}
