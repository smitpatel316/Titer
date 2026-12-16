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
  const present = new Map<number, R>(rows.map((r, i) => [r.sourceIndex ?? i, r]));
  let lastPresent = -1;
  for (const i of present.keys()) if (i > lastPresent) lastPresent = i;
  const total = rows.length ? Math.max(sourceRows ?? 0, lastPresent + 1) : 0;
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
  const length = c.values.reduce((m, v) => Math.max(m, v.row), c.sourceRows ?? 0);
  const rows: (string | null)[][] = Array.from({ length }, () => [null, null]);
  for (const v of c.values) rows[v.row - 1] = [null, cell(v.converted)];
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
  const extra = (key: "rowValue" | "grandValue") =>
    new Map(f.rows.map((r, i) => [r.sourceIndex ?? i, cell(r[key])]));
  const perRow = extra("rowValue");
  const perGrand = extra("grandValue");
  return {
    ...base,
    table: {
      ...base.table,
      columns: [...base.table.columns, `${f.column} (row)`, `${f.column} (grand)`],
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
