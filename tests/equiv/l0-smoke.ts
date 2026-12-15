/// <reference types="node" />
// L0 smoke: proves the shared fixture, normalization, and harness, and
// compares ONE real operation across the UI store route and the MCP
// dispatch route — creating the fixture XY table.
//
//   UI route:  the store's createTableWithData semantics — a fresh
//              genId plus a `createTable` reducer dispatch
//              (src/store/use-project-store.tsx).
//   MCP route: executeJob("create-table") with the fixture's MCP args
//              (src/store/mcp-dispatch.ts → mcp-dispatch-tables.ts),
//              whose store actions dispatch the same reducer action.
//
// Run: node --import tsx tests/equiv/l0-smoke.ts

import { buildElisaFixture, EXPECTED_4PL, EXCLUDED_POINT, STANDARD_CONCENTRATIONS, UNKNOWN_TRUTH } from "./fixture";
import {
  assertRoutesEquivalent,
  captureRoute,
  compareRoutes,
  deepClose,
  deepEqual,
  equal,
  firstDiff,
  main,
  ok,
  test,
} from "./harness";
import { collectGeneratedIds, normalizeForCompare } from "./normalize";
import { executeJob, type JobDeps } from "../../src/store/mcp-dispatch";
import { makeInitialState, reducer } from "../../src/store/use-project-store";
import type { TableData, TableType } from "../../src/store/types";

// ── Headless store (synchronous twin of the checks.ts harness) ────────

function headlessStore() {
  let s = makeInitialState();
  let n = 0;
  const gen = (t: string) => `${t}_h${++n}`;
  const dispatch = (action: Parameters<typeof reducer>[1]) => {
    s = reducer(s, action);
  };
  const neverUnused = (): never => {
    throw new Error("unused in this check");
  };
  // The UI store action, exactly as use-project-store builds it:
  // a generated id, then one createTable dispatch.
  const createTableWithData = (tableType: TableType, data: TableData, name: string) => {
    dispatch({ type: "createTable", id: gen("table"), tableType, data, name });
  };
  const actions: NonNullable<JobDeps["actions"]> = {
    createTable: (tableType) =>
      dispatch({
        type: "create",
        node: { id: gen("table"), type: "table", name: "Table", parentId: null, tableType },
      }),
    createTableWithData,
    createSimulatedTable: neverUnused,
    updateTable: (id, data, label, move) => dispatch({ type: "updateTable", id, data, label, move }),
    removeDataSet: neverUnused,
    convertTableToNested: neverUnused,
    convertNestedImportToNested: neverUnused,
    duplicateFamily: (id) => dispatch({ type: "duplicateFamily", id }),
    duplicateNode: (id) => dispatch({ type: "duplicateNode", id }),
    renameNode: (id, name) => dispatch({ type: "rename", id, name }),
    removeNode: (id) => dispatch({ type: "remove", id }),
    reorderTables: (order) => dispatch({ type: "reorderRoot", order }),
    reorderChildren: (parentId, order) => dispatch({ type: "reorderChildren", parentId, order }),
    undo: () => dispatch({ type: "undo" }),
    redo: () => dispatch({ type: "redo" }),
    createGraph: neverUnused,
    updateGraph: neverUnused,
    setGraphSources: neverUnused,
    repointAnalysis: neverUnused,
    changeGraphType: neverUnused,
    cloneGraph: neverUnused,
    unifyGraphs: neverUnused,
    createFigure: neverUnused,
    updateFigure: neverUnused,
    createInfoSheet: neverUnused,
    updateInfoSheet: neverUnused,
    mergeProject: neverUnused,
    setGraphFrozen: neverUnused,
    addDrawingObject: neverUnused,
    updateDrawingObject: neverUnused,
    deleteDrawingObject: neverUnused,
    arrangeDrawingObjects: neverUnused,
    saveLayout: neverUnused,
    applyLayout: neverUnused,
    renameLayout: neverUnused,
    updateLayout: neverUnused,
    deleteLayout: neverUnused,
    getTabEntries: () => [],
    openTab: neverUnused,
    closeTab: neverUnused,
    activateTab: neverUnused,
  };
  const deps: JobDeps = {
    getState: () => ({
      nodes: s.nodes,
      rootOrder: s.rootOrder,
      childOrder: s.childOrder,
      activeNodeId: s.activeNodeId,
      filePath: s.filePath,
      isDirty: s.isDirty,
      revision: s.revision,
      past: s.past,
      future: s.future,
    }),
    cacheAnalysisResult: () => {},
    actions,
  };
  const createdTable = (before: Set<string>) => {
    const id = s.rootOrder.find((candidate) => !before.has(candidate));
    if (!id) throw new Error("no table was created");
    const node = s.nodes[id]!;
    return { name: node.name, tableType: node.tableType, data: node.data };
  };
  return { state: () => s, dispatch, createTableWithData, deps, createdTable };
}

// ── Fixture ────────────────────────────────────────────────────────────

test("fixture: two builds are deeply equal and share no arrays", () => {
  const a = buildElisaFixture();
  const b = buildElisaFixture();
  deepEqual(a.tableData, b.tableData);
  deepEqual(a.mcpCreateTableArgs, b.mcpCreateTableArgs);
  ok(a.tableData.rows !== b.tableData.rows, "rows arrays must be fresh copies");
  ok(a.tableData.rows[0] !== b.tableData.rows[0], "row arrays must be fresh copies");
  ok(a.workflowHostArgs.data !== a.tableData, "workflow payload must be its own copy");
  deepEqual(a.workflowHostArgs.data, a.tableData);
});

test("fixture: standards, unknowns, 4PL truth, and the excluded point", () => {
  const fx = buildElisaFixture();
  equal(STANDARD_CONCENTRATIONS.length, 10);
  equal(UNKNOWN_TRUTH.length, 4);
  equal(fx.tableData.rows.length, 14);
  deepEqual(fx.tableData.columns, ["Title", "X", "Y1", "Y2"]);
  deepEqual(fx.tableData.excluded, [EXCLUDED_POINT.key]);
  equal(EXCLUDED_POINT.key, `${EXCLUDED_POINT.row},${EXCLUDED_POINT.col}`);
  equal(fx.tableData.rows[EXCLUDED_POINT.row]![0], `Std ${EXCLUDED_POINT.concentration}`);
  ok(fx.tableData.rows[EXCLUDED_POINT.row]![EXCLUDED_POINT.col] != null, "excluded cell holds a value");
  equal(EXPECTED_4PL.bottom, 0.05);
  equal(EXPECTED_4PL.top, 2.5);
  equal(EXPECTED_4PL.ec50, 3.0);
  equal(EXPECTED_4PL.hillSlope, 1.1);
  deepEqual(
    fx.tableData.rows.slice(10).map((r) => r[0]),
    UNKNOWN_TRUTH.map((u) => u.name),
  );
  deepEqual(
    fx.tableData.rows.slice(10).map((r) => r[1]),
    UNKNOWN_TRUTH.map(() => null),
  );
});

// Fixture-shape only: this records what the fixture hands a host; it
// runs no production workflow code (L1 runs the real runWorkflow).
test("fixture shape: workflow host args carry the full TableData incl. exclusion", async () => {
  const fx = buildElisaFixture();
  const recorded: { tableType: string; data: TableData; name?: string }[] = [];
  const host = {
    createTable: async (tableType: TableType, data: TableData, name?: string) => {
      recorded.push({ tableType, data, name });
      return { nodeId: "table_h1", name: name ?? tableType };
    },
  };
  await host.createTable(fx.workflowHostArgs.tableType, fx.workflowHostArgs.data, fx.workflowHostArgs.name);
  equal(recorded.length, 1);
  deepEqual(recorded[0]!.data, fx.tableData);
  deepEqual(recorded[0]!.data.excluded, ["4,2"]);
});

// ── Normalization ──────────────────────────────────────────────────────

test("normalize: generated ids, timestamps, and key order wash out; fitted values stay exact", () => {
  const a = {
    table_id: "table_a1b2c3d4",
    name: "ELISA fixture",
    parentId: null,
    createdAt: "2026-01-01T00:00:00.000Z",
    elapsedMs: 42,
    fit: { ec50: 2.999999999811, top: 2.5000000001 },
    data: { columns: ["Title", "X"], rows: [["s", "1.5"]] },
  };
  const b = {
    data: { rows: [["s", "1.5"]], columns: ["Title", "X"] },
    fit: { top: 2.5000000001, ec50: 2.999999999811 },
    elapsedMs: 87,
    createdAt: "2026-02-02T00:00:00.000Z",
    parentId: null,
    name: "ELISA fixture",
    table_id: "table_z9y8x7w6",
  };
  const na = normalizeForCompare(a);
  const nb = normalizeForCompare(b);
  deepEqual(na, nb);
  const fitA = (na as { fit: { ec50: number } }).fit;
  equal(fitA.ec50, 2.999999999811);
  deepEqual(collectGeneratedIds(na), []);
  ok(collectGeneratedIds(a).includes("table_a1b2c3d4"), "collector sees the raw id");
});

test("normalize: the same table created twice in two stores (fresh genIds) compares equal", () => {
  const fx = buildElisaFixture({ includeExclusion: false });
  const make = (id: string) => {
    const store = headlessStore();
    store.dispatch({ type: "createTable", id, tableType: "xy", data: fx.tableData, name: fx.name });
    const node = store.state().nodes[id]!;
    return { id: node.id, parentId: node.parentId, name: node.name, tableType: node.tableType, data: node.data };
  };
  const first = make("table_aaaaaaaa");
  const second = make("table_bbbbbbbb");
  ok(first.id !== second.id, "genIds differ across creations");
  deepEqual(normalizeForCompare(first), normalizeForCompare(second));
});

// ── Harness self-check ─────────────────────────────────────────────────

test("harness: captureRoute records ok and error shapes; deepClose names the first diff path", async () => {
  const good = await captureRoute("ui", async () => ({ fit: { ec50: 3 } }));
  equal(good.status, "ok");
  const bad = await captureRoute("mcp", async () => {
    throw new Error("boom");
  });
  equal(bad.status, "error");
  if (bad.status === "error") {
    equal(bad.name, "Error");
    equal(bad.message, "boom");
  }
  let path = "";
  try {
    deepClose({ fit: { ec50: 3 } }, { fit: { ec50: 3.1 } });
  } catch (err) {
    path = err instanceof Error ? err.message : String(err);
  }
  ok(path.includes("$.fit.ec50"), `first-diff path reported, got: ${path}`);
});

// ── Cross-route smoke: UI store action vs MCP dispatch create-table ───

test("smoke: UI store createTableWithData vs MCP create-table produce equivalent normalized tables", async () => {
  const fx = buildElisaFixture({ includeExclusion: false });

  const ui = await captureRoute("ui-store", async () => {
    const store = headlessStore();
    const before = new Set(store.state().rootOrder);
    store.createTableWithData("xy", fx.tableData, fx.name);
    return store.createdTable(before);
  });

  const mcp = await captureRoute("mcp-dispatch", async () => {
    const store = headlessStore();
    const done = await executeJob(
      { job_id: "l0-smoke-create", project_id: "project-1", action: "create-table", args: fx.mcpCreateTableArgs, status: "queued" },
      store.deps,
    );
    const result = done.result as { table_id: string; rows: number; data_columns: number; table_type: string };
    equal(result.rows, 14);
    equal(result.data_columns, 3);
    equal(result.table_type, "XY");
    const node = store.state().nodes[result.table_id]!;
    return { name: node.name, tableType: node.tableType, data: node.data };
  });

  assertRoutesEquivalent("create ELISA XY table", { "ui-store": ui, "mcp-dispatch": mcp });
});

test("MCP create-table carries the excluded mark the UI store route keeps (seq 757)", async () => {
  // Was the L0 DIVERGENCE: MCP create yielded data.excluded ===
  // undefined while the UI kept ["4,2"], so fits silently included the
  // excluded point. Create now carries `excluded` end to end (Rust
  // CreateTableArgs, executeCreateTable, buildTableData with no base).
  const fx = buildElisaFixture();

  const ui = await captureRoute("ui-store", async () => {
    const store = headlessStore();
    const before = new Set(store.state().rootOrder);
    store.createTableWithData("xy", fx.tableData, fx.name);
    return store.createdTable(before);
  });
  const mcp = await captureRoute("mcp-dispatch", async () => {
    const store = headlessStore();
    const done = await executeJob(
      { job_id: "l0-smoke-excluded", project_id: "project-1", action: "create-table", args: fx.mcpCreateTableArgs, status: "queued" },
      store.deps,
    );
    const result = done.result as { table_id: string };
    const node = store.state().nodes[result.table_id]!;
    return { name: node.name, tableType: node.tableType, data: node.data };
  });

  if (ui.status !== "ok" || mcp.status !== "ok") throw new Error("both routes must succeed");
  deepEqual((ui.value as { data: TableData }).data.excluded, ["4,2"]);
  deepEqual((mcp.value as { data: TableData }).data.excluded, ["4,2"]);
  assertRoutesEquivalent("create ELISA XY table with exclusion", {
    "ui-store": ui,
    "mcp-dispatch": mcp,
  });
  // Sweep-int resolution: seq 757 (on main) fixed MCP create-table to
  // carry `excluded`, so the pre-757 DIVERGENCE this sweep-125 branch
  // pinned no longer exists — main's equivalence assertion above stands,
  // and the sweep's $.value.data.excluded diff pin is dropped as obsolete.
});

test("MCP create-table: cell_backgrounds carry, bad marks refuse instead of dropping (seq 757)", async () => {
  const fx = buildElisaFixture();
  const create = (jobId: string, args: unknown) => {
    const store = headlessStore();
    return executeJob({ job_id: jobId, project_id: "project-1", action: "create-table", args, status: "queued" }, store.deps).then(
      (done) => store.state().nodes[(done.result as { table_id: string }).table_id]!.data!,
    );
  };
  const colored = await create("l0-create-colors", { ...fx.mcpCreateTableArgs, cell_backgrounds: { "4,2": "yellow" } });
  deepEqual(colored.excluded, ["4,2"]);
  deepEqual(colored.cellBackgrounds, { "4,2": "yellow" });

  const refuses = async (jobId: string, args: unknown, needle: string) => {
    let message = "";
    try {
      await create(jobId, args);
    } catch (err) {
      message = err instanceof Error ? err.message : String(err);
    }
    ok(message.includes(needle), `${jobId} refuses with "${needle}", got: ${message || "(no error)"}`);
  };
  // Out of bounds, empty cell (U1 X is null), and marks with no data.
  await refuses("l0-create-oob", { ...fx.mcpCreateTableArgs, excluded: ["99,2"] }, "outside the new table");
  await refuses("l0-create-empty", { ...fx.mcpCreateTableArgs, excluded: ["10,1"] }, "holding no value");
  await refuses("l0-create-nodata", { table_type: "xy", excluded: ["4,2"] }, "needs columns and rows");
  await refuses("l0-create-badcolor", { ...fx.mcpCreateTableArgs, cell_backgrounds: { "4,2": "mauve" } }, "naming");
});

test("harness/normalize pins: placeholders follow structure, real fields survive, vacuous comparisons fail", async () => {
  // Placeholder assignment is structural, not sorted by random suffix:
  // the first table slot gets <generated-id:1> on both payloads even
  // though the suffix order flips.
  const a = { first: "table_zzzzzzzz", second: "table_aaaaaaaa" };
  const b = { first: "table_bbbbbbbb", second: "table_cccccccc" };
  deepEqual(normalizeForCompare(a), normalizeForCompare(b));
  // Identity relationships survive: a reference to the first id must
  // not normalize equal to a reference to the second.
  const refFirst = { ...a, ref: "table_zzzzzzzz" };
  const refSecond = { ...a, ref: "table_aaaaaaaa" };
  ok(firstDiff(normalizeForCompare(refFirst), normalizeForCompare(refSecond)) !== null, "id identity still differs");
  // Generated ids used as object keys normalize too.
  deepEqual(
    normalizeForCompare({ nodes: { table_zzzzzzzz: { name: "T" } } }),
    normalizeForCompare({ nodes: { table_aaaaaaaa: { name: "T" } } }),
  );
  // Real fields that merely contain elapsed/duration survive; revision
  // is compared; snake_case timestamps drop like camelCase ones.
  const kept = normalizeForCompare({
    xElapsedFormat: "h:mm:ss",
    revision: 7,
    created_at: "2026-01-01",
    updatedAt: "2026-01-02",
    elapsedMs: 12,
  }) as Record<string, unknown>;
  deepEqual(kept, { revision: 7, xElapsedFormat: "h:mm:ss" });
  // Infinity equals only itself, never a finite value or -Infinity.
  ok(firstDiff({ v: Infinity }, { v: 1 }) !== null, "Infinity vs finite differs");
  ok(firstDiff({ v: Infinity }, { v: -Infinity }) !== null, "Infinity vs -Infinity differs");
  equal(firstDiff({ v: Infinity }, { v: Infinity }), null);
  // Comparing fewer than two routes throws instead of passing.
  let threw = false;
  try {
    compareRoutes("single route", { only: await captureRoute("only", async () => 1) });
  } catch {
    threw = true;
  }
  ok(threw, "compareRoutes with one route throws");
  // A returned error-shaped value never equals a thrown error, and
  // error messages embedding generated ids compare after normalization.
  const returned = await captureRoute("ui", async () => ({ status: "error", name: "Error", message: "boom" }));
  const thrown = await captureRoute("mcp", async () => {
    throw new Error("boom");
  });
  equal(compareRoutes("returned vs thrown", { ui: returned, mcp: thrown }).equivalent, false);
  const errA = await captureRoute("ui", async () => {
    throw new Error('No table with id "table_aaaaaaaa" in this project.');
  });
  const errB = await captureRoute("mcp", async () => {
    throw new Error('No table with id "table_bbbbbbbb" in this project.');
  });
  equal(compareRoutes("same failure, different ids", { ui: errA, mcp: errB }).equivalent, true);
});

main();
