/// <reference types="node" />
// Shared synthetic ELISA fixture for the cross-route equivalence lanes
// (L0). One logical XY plate — a 4PL standard curve plus four unknowns —
// expressed in the exact shapes each route consumes:
//
//   - store / UI:    `TableData` (src/store/types.ts) handed to the
//                    store's `createTableWithData(tableType, data, name)`.
//   - MCP dispatch:  `titer_create_table` args ({ table_type, name,
//                    columns, rows }) as `executeJob` receives them
//                    (src/store/mcp-dispatch-tables.ts builds the
//                    TableData from these via `buildTableData`).
//   - Workflow host: `WorkflowHost.createTable(tableType, data, name)`
//                    args (src/workflows/run.ts).
//
// The store's exclusion representation is `TableData.excluded`: a list
// of "row,col" keys in full-grid coordinates (column 0 holds the row
// titles and is never excluded). The fixture marks one standard point
// excluded in every route's payload (MCP create-table carries
// `excluded` since seq 757) and also exports the coordinates
// (`EXCLUDED_POINT`) for lanes that assert on the mark directly.
//
// Deterministic: Y values come from the known 4PL truth plus a seeded
// LCG jitter. No Math.random, no dates. Two calls return deeply equal
// payloads built from fresh arrays (mutating one never affects another):
// the exported truth constants are frozen and each build returns copies
// of the unknown-truth objects and the excluded point (Low #72 — the
// shared references previously let one lane's mutation rewrite another
// lane's generated cells).
//
// Y1/Y2 are deliberately two separate series datasets, NOT `Y:1`/`Y:2`
// replicates (Low #71, dispositioned invalid-by-design): every equiv
// lane pins single-series fits selected on Y1 (l1/l2 PARAMS), the graph
// lanes plot both series, and l0/l2 pin the [Title, X, Y1, Y2] column
// shape. Encoding replicates would silently change every lane's fit
// (the default fit would average both replicates instead of selecting
// Y1) — re-pin all lanes deliberately if that ever changes.

import type { TableData } from "../../src/store/types";

/** The known 4PL truth the fixture data is generated from. Frozen:
 *  `as const` is type-level only, and a lane mutating the shared truth
 *  would silently rewrite every other lane's generated cells. */
export const EXPECTED_4PL = Object.freeze({
  bottom: 0.05,
  top: 2.5,
  ec50: 3.0,
  hillSlope: 1.1,
});

/** Standard concentrations (ng/mL), 2 replicates each. */
export const STANDARD_CONCENTRATIONS: readonly number[] = Object.freeze(
  [0, 0.1, 0.3, 1, 3, 10, 30, 100, 300, 1000],
);

/** The four unknowns and the true concentrations (ng/mL) behind them.
 *  Frozen array of frozen objects; builds return per-call copies. */
export const UNKNOWN_TRUTH: readonly { name: string; concentration: number }[] = Object.freeze([
  Object.freeze({ name: "U1", concentration: 0.6 }),
  Object.freeze({ name: "U2", concentration: 2.5 }),
  Object.freeze({ name: "U3", concentration: 9 }),
  Object.freeze({ name: "U4", concentration: 45 }),
]);

/** The one excluded point: the Y1 replicate of the 3 ng/mL standard.
 *  Row 4 is the 3 ng/mL standard in `tableData`; column 2 is Y1 in
 *  full-grid coordinates (0 = Title, 1 = X, 2 = Y1, 3 = Y2). */
export const EXCLUDED_POINT = Object.freeze({
  row: 4,
  col: 2,
  key: "4,2",
  column: "Y1",
  concentration: 3,
});

/** Fixed LCG seed (Numerical Recipes constants). Never Math.random. */
export const FIXTURE_SEED = 123456789;

export const FIXTURE_TABLE_NAME = "ELISA fixture";
export const FIXTURE_COLUMNS: readonly string[] = Object.freeze(["Title", "X", "Y1", "Y2"]);

/** The pure 4PL response (no jitter): logistic in log10(concentration).
 *  x = 0 maps to Bottom, matching a sigmoidal-4pl-logx curve's floor. */
export function expectedResponse(x: number): number {
  const { bottom, top, ec50, hillSlope } = EXPECTED_4PL;
  if (x <= 0) return bottom;
  return bottom + (top - bottom) / (1 + Math.pow(10, (Math.log10(ec50) - Math.log10(x)) * hillSlope));
}

function lcg(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

/** Round to 4 decimals, then take the grid's text form (the store
 *  keeps cell text; MCP numbers arrive here as their String() form). */
function cellText(value: number): string {
  return String(Math.round(value * 10000) / 10000);
}

function jittered(next: () => number, truth: number): string {
  // ±2.5% deterministic multiplicative jitter around the 4PL truth.
  return cellText(truth * (1 + (next() - 0.5) * 0.05));
}

export interface ElisaFixture {
  tableType: "xy";
  name: string;
  /** Store payload: TableData with string cells and (by default) the
   *  excluded-point mark. */
  tableData: TableData;
  /** MCP `create-table` job args: numeric cells as numbers, as a real
   *  MCP client sends them, plus the excluded mark (seq 757). */
  mcpCreateTableArgs: {
    table_type: "xy";
    name: string;
    columns: string[];
    rows: (string | number | null)[][];
    excluded?: string[];
  };
  /** WorkflowHost.createTable args: the full TableData, exclusion included. */
  workflowHostArgs: { tableType: "xy"; data: TableData; name: string };
  excludedPoint: typeof EXCLUDED_POINT;
  unknownTruth: readonly { name: string; concentration: number }[];
}

export interface BuildElisaFixtureOptions {
  /** Mark EXCLUDED_POINT in the store/workflow payloads (default true). */
  includeExclusion?: boolean;
}

export function buildElisaFixture(options: BuildElisaFixtureOptions = {}): ElisaFixture {
  const includeExclusion = options.includeExclusion ?? true;
  const next = lcg(FIXTURE_SEED);

  const standardRows = STANDARD_CONCENTRATIONS.map((conc) => {
    const truth = expectedResponse(conc);
    return { title: `Std ${conc}`, x: conc, y1: jittered(next, truth), y2: jittered(next, truth) };
  });
  const unknownRows = UNKNOWN_TRUTH.map((u) => {
    const truth = expectedResponse(u.concentration);
    return { title: u.name, x: null as number | null, y1: jittered(next, truth), y2: jittered(next, truth) };
  });
  const allRows = [...standardRows, ...unknownRows];

  const buildTableData = (): TableData => {
    const data: TableData = {
      columns: [...FIXTURE_COLUMNS],
      rows: allRows.map((r) => [r.title, r.x === null ? null : String(r.x), r.y1, r.y2]),
    };
    if (includeExclusion) data.excluded = [EXCLUDED_POINT.key];
    return data;
  };

  const mcpRows: (string | number | null)[][] = allRows.map((r) => [
    r.title,
    r.x === null ? null : r.x,
    Number(r.y1),
    Number(r.y2),
  ]);

  return {
    tableType: "xy",
    name: FIXTURE_TABLE_NAME,
    tableData: buildTableData(),
    mcpCreateTableArgs: {
      table_type: "xy",
      name: FIXTURE_TABLE_NAME,
      columns: [...FIXTURE_COLUMNS],
      rows: mcpRows,
      ...(includeExclusion ? { excluded: [EXCLUDED_POINT.key] } : {}),
    },
    workflowHostArgs: { tableType: "xy", data: buildTableData(), name: FIXTURE_TABLE_NAME },
    // Per-call copies (Low #72): handing out the shared constants let a
    // lane's mutation (`fx.unknownTruth[0].concentration = 99`)
    // contaminate the next build's generated unknown cells.
    excludedPoint: { ...EXCLUDED_POINT },
    unknownTruth: UNKNOWN_TRUTH.map((u) => ({ ...u })),
  };
}
