/// <reference types="node" />
// L6 — Export equivalence: artifact content after normalization.
//
// Routes compared (same logical project state: the ELISA fixture table
// with the Std-3 exclusion mark applied, built identically per route):
//
//   (a) MCP dispatch — executeJob("export-table-data") with stub IO
//       (src/store/mcp-export.ts `executeExportTableData`); bytes are
//       captured at the injected `exportIo.writeFile`, never a real file.
//   (b) Workflow host — a WorkflowHost backed by the headless reducer:
//       runWorkflow(import → graph → export svg) creates the table the
//       same way the UI does (full TableData incl. `excluded`), and the
//       host's `exportFile` captures the ExportRequest (the workflow
//       engine's export artifact; rendering the graph image is the
//       host's, DOM-bound — see unresolved note in the PR). The table
//       the workflow created is then exported through the shared
//       serializer, so table-data bytes compare across all three routes.
//   (c) UI store — `serializeTableData` (src/views/tables/table-data-export.ts),
//       the File ▸ Export Table Data serializer, over a table created
//       through the store's createTableWithData semantics.
//
// Artifacts: CSV and TXT text, Prism XML text, and the XLSX worksheet
// entry. Each artifact is normalized (only the XML DateTime stamp is
// stripped — CreatedByVersion is deterministic and compared), hashed
// (sha256), and compared byte-for-byte; on mismatch the first
// differing line is shown.
//
// Run: node --import tsx tests/equiv/l6-export.ts

import { createHash } from "node:crypto";
import JSZip from "jszip";
import { buildElisaFixture, EXCLUDED_POINT } from "./fixture";
import { assertRoutesEquivalent, captureRoute, compareRoutes, deepEqual, equal, main, ok, test } from "./harness";
import { collectGeneratedIds } from "./normalize";
import { executeJob, type JobDeps } from "../../src/store/mcp-dispatch";
import { makeInitialState, reducer } from "../../src/store/use-project-store";
import type { ProjectNode, TableData, TableType } from "../../src/store/types";
import { DEFAULT_GRAPH_OPTIONS } from "../../src/store/types";
import { serializeTableData } from "../../src/views/tables/table-data-export";
import { runWorkflow, type Workflow, type WorkflowHost } from "../../src/workflows";
import type { ExportRequest } from "../../src/workflows/types";

// ── Headless store (same twin as l0-smoke.ts) ─────────────────────────

type State = ReturnType<typeof makeInitialState>;

function headlessStore() {
  let s: State = makeInitialState();
  let n = 0;
  const gen = (t: string) => `${t}_h${++n}`;
  const dispatch = (action: Parameters<typeof reducer>[1]) => {
    s = reducer(s, action);
  };
  const neverUnused = (): never => {
    throw new Error("unused in this check");
  };
  const createTableWithData = (tableType: TableType, data: TableData, name: string) => {
    const id = gen("table");
    dispatch({ type: "createTable", id, tableType, data, name });
    return id;
  };
  const actions: NonNullable<JobDeps["actions"]> = {
    createTable: (tableType) =>
      dispatch({
        type: "create",
        node: { id: gen("table"), type: "table", name: "Table", parentId: null, tableType },
      }),
    createTableWithData: (tableType, data, name) => {
      createTableWithData(tableType, data, name);
    },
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
  const written: { path: string; bytes: string | Uint8Array }[] = [];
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
    exportIo: {
      writeFile: async (path: string, bytes: string | Uint8Array) => {
        written.push({ path, bytes });
      },
    },
  };
  const tableNodeOf = (id: string): ProjectNode => {
    const node = s.nodes[id]!;
    if (!node) throw new Error(`no node ${id}`);
    return node;
  };
  return { state: () => s, dispatch, createTableWithData, deps, written, tableNodeOf, gen };
}

// ── Artifact normalization + hashing ──────────────────────────────────

/** Strip the one nondeterministic stamp a text artifact carries: the
 *  Prism XML writer's `DateTime="…"` attribute
 *  (src/lib/pzfx-write.ts). `CreatedByVersion` is the app version —
 *  deterministic within a build — so it is compared, not stripped:
 *  a route stamping a stale/wrong version must diverge. */
function normalizeArtifactText(text: string): string {
  return text.replace(/DateTime="[^"]*"/g, 'DateTime="<stamp>"');
}

function sha256(text: string): string {
  return createHash("sha256").update(text, "utf8").digest("hex");
}

function firstDiffLine(a: string, b: string): { line: number; a: string; b: string } | null {
  const al = a.split("\n");
  const bl = b.split("\n");
  const len = Math.max(al.length, bl.length);
  for (let i = 0; i < len; i++) {
    if (al[i] !== bl[i]) return { line: i, a: al[i] ?? "<missing>", b: bl[i] ?? "<missing>" };
  }
  return null;
}

function assertArtifactEqual(label: string, actual: string, expected: string): void {
  const na = normalizeArtifactText(actual);
  const nb = normalizeArtifactText(expected);
  if (na !== nb) {
    const d = firstDiffLine(na, nb);
    throw new Error(
      `${label}: normalized artifacts differ (sha256 ${sha256(na)} vs ${sha256(nb)}); ` +
        `first differing line ${d?.line}: actual ${JSON.stringify(d?.a)} vs expected ${JSON.stringify(d?.b)}`,
    );
  }
  console.log(`  ${label}: sha256 ${sha256(na)}`);
}

const asText = (bytes: string | Uint8Array): string =>
  typeof bytes === "string" ? bytes : new TextDecoder().decode(bytes);

// ── Route builders: identical state, three ways ───────────────────────

type ExportOptions = { excludedValues?: "blank" | "value" | "asterisk" };

async function exportViaMcp(
  store: ReturnType<typeof headlessStore>,
  tableId: string,
  format: "csv" | "txt" | "xml" | "xlsx",
  options: ExportOptions = {},
): Promise<string | Uint8Array> {
  const before = store.written.length;
  await executeJob(
    {
      job_id: `l6-export-${format}`,
      project_id: "project-1",
      action: "export-table-data",
      args: {
        table_id: tableId,
        format,
        path: `/exports/elisa.${format}`,
        decimal_separator: ".",
        ...(options.excludedValues ? { excluded_values: options.excludedValues } : {}),
      },
      status: "queued",
    },
    store.deps,
  );
  equal(store.written.length, before + 1);
  return store.written[before]!.bytes;
}

async function buildViaUi(): Promise<{ store: ReturnType<typeof headlessStore>; tableId: string }> {
  const fx = buildElisaFixture();
  const store = headlessStore();
  const tableId = store.createTableWithData("xy", fx.tableData, fx.name);
  return { store, tableId };
}

/** MCP route to the SAME state: create-table (which drops `excluded`,
 *  the L0 divergence) followed by write-table carrying the mark. */
async function buildViaMcpIdentical(): Promise<{ store: ReturnType<typeof headlessStore>; tableId: string }> {
  const fx = buildElisaFixture();
  const store = headlessStore();
  const created = await executeJob(
    { job_id: "l6-create", project_id: "project-1", action: "create-table", args: fx.mcpCreateTableArgs, status: "queued" },
    store.deps,
  );
  const tableId = (created.result as { table_id: string }).table_id;
  await executeJob(
    {
      job_id: "l6-write-excluded",
      project_id: "project-1",
      action: "write-table",
      args: {
        table_id: tableId,
        columns: fx.tableData.columns,
        rows: fx.tableData.rows,
        excluded: fx.tableData.excluded,
      },
      status: "queued",
    },
    store.deps,
  );
  return { store, tableId };
}

/** MCP route with ONLY create-table (the L0 divergence left in place). */
async function buildViaMcpCreateOnly(): Promise<{ store: ReturnType<typeof headlessStore>; tableId: string }> {
  const fx = buildElisaFixture();
  const store = headlessStore();
  const created = await executeJob(
    { job_id: "l6-create-only", project_id: "project-1", action: "create-table", args: fx.mcpCreateTableArgs, status: "queued" },
    store.deps,
  );
  return { store, tableId: (created.result as { table_id: string }).table_id };
}

async function buildViaWorkflow(): Promise<{
  store: ReturnType<typeof headlessStore>;
  tableId: string;
  requests: ExportRequest[];
  report: Awaited<ReturnType<typeof runWorkflow>>;
}> {
  const fx = buildElisaFixture();
  const store = headlessStore();
  const requests: ExportRequest[] = [];
  let createdTableId = "";
  const host: WorkflowHost = {
    createTable: async (tableType, data, name) => {
      const id = store.createTableWithData(tableType, data, name ?? fx.name);
      createdTableId = id;
      return { nodeId: id, name: name ?? fx.name };
    },
    updateTable: async (nodeId, data) => {
      store.dispatch({ type: "updateTable", id: nodeId, data, label: "Clean" });
    },
    createAnalysis: async () => {
      throw new Error("unused in this check");
    },
    createGraph: async (tableNodeId, graphType, options) => {
      const id = store.gen("graph");
      const node: ProjectNode = {
        id,
        type: "graph",
        name: options.title ?? graphType,
        parentId: tableNodeId,
        graphType,
        graphOptions: options,
      };
      store.dispatch({ type: "create", node });
      return { nodeId: id, name: node.name };
    },
    createFigure: async () => {
      throw new Error("unused in this check");
    },
    exportFile: async (req) => {
      requests.push({ ...req });
      return { path: `/exports/${req.fileName}` };
    },
  };
  const workflow: Workflow = {
    id: "l6-elisa",
    name: "L6 ELISA",
    steps: [
      // sourceName becomes the created node's name (the host receives
      // it as createTable's name), so it carries the fixture name to
      // keep the created state identical to the other routes'.
      { kind: "import", id: "s1", tableType: "xy", sourceName: fx.name },
      {
        kind: "graph",
        id: "s2",
        table: { source: "import-step", stepId: "s1" },
        graphType: "logistic-curve",
        options: { ...DEFAULT_GRAPH_OPTIONS, title: "ELISA curve" },
      },
      { kind: "export", id: "s3", targetStep: "s2", format: "svg", dpi: "300" },
    ],
  };
  const report = await runWorkflow(workflow, host, { inputs: [fx.tableData] });
  equal(report.status, "succeeded", `workflow run failed: ${report.flags.join("; ")}`);
  return { store, tableId: createdTableId, requests, report };
}

async function exportViaUi(
  store: ReturnType<typeof headlessStore>,
  tableId: string,
  format: "csv" | "txt" | "xml" | "xlsx",
  options: ExportOptions = {},
): Promise<string | Uint8Array> {
  const node = store.tableNodeOf(tableId);
  return serializeTableData(node.data!, node.name, format, node.tableType ?? "column", {
    decimalSeparator: ".",
    excludedValues: options.excludedValues ?? "blank",
  });
}

// ── Tests ─────────────────────────────────────────────────────────────

test("export csv/txt: MCP dispatch = UI serializer = workflow-built state (identical state)", async () => {
  const ui = await buildViaUi();
  const mcp = await buildViaMcpIdentical();
  const wf = await buildViaWorkflow();
  // The UI and MCP(+write) states really are identical before export.
  assertRoutesEquivalent("table state ui vs mcp(+write)", {
    ui: await captureRoute("ui", async () => ui.store.tableNodeOf(ui.tableId).data),
    mcp: await captureRoute("mcp", async () => mcp.store.tableNodeOf(mcp.tableId).data),
  });
  for (const format of ["csv", "txt"] as const) {
    const uiBytes = asText(await exportViaUi(ui.store, ui.tableId, format));
    const mcpBytes = asText(await exportViaMcp(mcp.store, mcp.tableId, format));
    const wfBytes = asText(await exportViaUi(wf.store, wf.tableId, format));
    assertArtifactEqual(`${format} mcp vs ui`, mcpBytes, uiBytes);
    assertArtifactEqual(`${format} workflow-state vs ui`, wfBytes, uiBytes);
    // Default excluded handling is "blank": the Std-3 cell is empty on
    // every route, so line 5 (header + Std 0/0.1/0.3/1 …) — the Std 3
    // row is line index 5 — reads with an empty Y1 field.
    const std3 = uiBytes.split("\n")[5]!;
    const prefix = format === "csv" ? "Std 3,3,," : "Std 3\t3\t\t";
    ok(std3.startsWith(prefix), `${format}: Std 3 row blanks Y1 by default, got ${std3}`);
  }
});

test("export xml: MCP = UI after DateTime normalization (hashes equal)", async () => {
  const ui = await buildViaUi();
  const mcp = await buildViaMcpIdentical();
  const wf = await buildViaWorkflow();
  const uiXml = asText(await exportViaUi(ui.store, ui.tableId, "xml"));
  const mcpXml = asText(await exportViaMcp(mcp.store, mcp.tableId, "xml"));
  const wfXml = asText(await exportViaUi(wf.store, wf.tableId, "xml"));
  // Raw bytes DO differ — only in the writer's stamp line (DateTime and
  // CreatedByVersion). Pin that: exactly the lines carrying a stamp,
  // and nothing else, differ before normalization.
  const rawUi = uiXml.split("\n");
  const rawMcp = mcpXml.split("\n");
  equal(rawUi.length, rawMcp.length, "xml line counts match");
  const differing = rawUi.map((l, i) => (l === rawMcp[i] ? -1 : i)).filter((i) => i >= 0);
  // The stamp is written to millisecond precision, so back-to-back
  // exports usually differ on that one line and occasionally agree
  // byte-for-byte; either way no non-stamp line may differ.
  console.log(`  xml raw differing lines: ${differing.length} (stamp line only)`);
  for (const i of differing) {
    ok(/DateTime=|CreatedByVersion=/.test(rawUi[i]!), `xml diff line ${i} is only a stamp: ${rawUi[i]}`);
  }
  assertArtifactEqual("xml mcp vs ui (normalized)", mcpXml, uiXml);
  assertArtifactEqual("xml workflow-state vs ui (normalized)", wfXml, uiXml);
  // No generated ids survive in either artifact.
  ok(collectGeneratedIds(uiXml).length === 0, "ui xml carries no generated ids");
  ok(collectGeneratedIds(mcpXml).length === 0, "mcp xml carries no generated ids");
});

test("export xlsx: worksheet entry identical MCP = UI (zip container bytes excluded)", async () => {
  const ui = await buildViaUi();
  const mcp = await buildViaMcpIdentical();
  const sheetOf = async (bytes: string | Uint8Array): Promise<string> => {
    const zip = await JSZip.loadAsync(bytes);
    const entry = zip.file("xl/worksheets/sheet1.xml");
    if (!entry) throw new Error("xlsx has no sheet1.xml");
    return entry.async("string");
  };
  const uiSheet = await sheetOf(await exportViaUi(ui.store, ui.tableId, "xlsx"));
  const mcpSheet = await sheetOf(await exportViaMcp(mcp.store, mcp.tableId, "xlsx"));
  assertArtifactEqual("xlsx sheet mcp vs ui", mcpSheet, uiSheet);
});

test("DIVERGENCE: MCP-create-only state exports differ at the Std 3 row (blank csv, asterisk csv, xml)", async () => {
  // Exact current values, pinned (not fixed here — tests only). The
  // cause is the L0 divergence: MCP create-table drops the excluded
  // mark (ui-store data.excluded === ["4,2"] vs mcp-dispatch
  // data.excluded === undefined), so an export of the MCP-created
  // table writes the Std-3 Y1 value where the UI export blanks it,
  // asterisks it, or carries Excluded="1".
  const fx = buildElisaFixture();
  const ui = await buildViaUi();
  const mcpOnly = await buildViaMcpCreateOnly();
  const std3Row = fx.tableData.rows[EXCLUDED_POINT.row]!;
  const y1 = String(std3Row[EXCLUDED_POINT.col]);

  // Default (blank): the divergence is NOT masked — the UI blanks the
  // excluded cell, the MCP-create-only export writes its value. Exact
  // lines (line 5 = Std 3 row): ui "Std 3,3,,1.2513" vs
  // mcp-create-only "Std 3,3,1.2683,1.2513" (Y1 = 1.2683 in the fixture).
  const uiBlank = asText(await exportViaUi(ui.store, ui.tableId, "csv"));
  const mcpBlank = asText(await exportViaMcp(mcpOnly.store, mcpOnly.tableId, "csv"));
  const blankDiff = firstDiffLine(normalizeArtifactText(mcpBlank), normalizeArtifactText(uiBlank));
  equal(blankDiff?.line, 5);
  equal(blankDiff?.a, `Std 3,3,${y1},${String(std3Row[3])}`);
  equal(blankDiff?.b, `Std 3,3,,${String(std3Row[3])}`);

  // Asterisk: first differing line is the Std 3 row (line 5 with header).
  const uiAst = asText(await exportViaUi(ui.store, ui.tableId, "csv", { excludedValues: "asterisk" }));
  const mcpAst = asText(await exportViaMcp(mcpOnly.store, mcpOnly.tableId, "csv", { excludedValues: "asterisk" }));
  const uiLine = uiAst.split("\n")[5]!;
  const mcpLine = mcpAst.split("\n")[5]!;
  equal(uiLine, `Std 3,3,${y1}*,${String(std3Row[3])}`);
  equal(mcpLine, `Std 3,3,${y1},${String(std3Row[3])}`);
  const diff = firstDiffLine(normalizeArtifactText(mcpAst), normalizeArtifactText(uiAst));
  equal(diff?.line, 5);
  equal(diff?.a, mcpLine);
  equal(diff?.b, uiLine);

  // Prism XML always keeps the marker: UI carries Excluded="1" once,
  // the MCP-create-only export carries it zero times; the normalized
  // hashes therefore differ, at exactly that cell's line.
  const uiXml = asText(await exportViaUi(ui.store, ui.tableId, "xml"));
  const mcpXml = asText(await exportViaMcp(mcpOnly.store, mcpOnly.tableId, "xml"));
  const count = (s: string, needle: string) => s.split(needle).length - 1;
  equal(count(uiXml, 'Excluded="1"'), 1);
  equal(count(mcpXml, 'Excluded="1"'), 0);
  const xmlDiff = firstDiffLine(normalizeArtifactText(mcpXml), normalizeArtifactText(uiXml));
  ok(xmlDiff !== null, "normalized xml artifacts differ");
  console.log(`  xml first differing line ${xmlDiff!.line}:`);
  console.log(`    mcp-create-only: ${xmlDiff!.a.trim()}`);
  console.log(`    ui:              ${xmlDiff!.b.trim()}`);
  ok(
    `${xmlDiff!.a} ${xmlDiff!.b}`.includes("Excluded"),
    "xml first diff is the Excluded marker line",
  );
  ok(sha256(normalizeArtifactText(mcpXml)) !== sha256(normalizeArtifactText(uiXml)), "xml hashes differ");

  const comparison = compareRoutes("export csv asterisk: mcp-create-only vs ui", {
    ui: await captureRoute("ui", async () => uiAst),
    mcp: await captureRoute("mcp", async () => mcpAst),
  });
  equal(comparison.equivalent, false);
});

test("workflow host: export step emits the exact ExportRequest; reruns normalize equal", async () => {
  const first = await buildViaWorkflow();
  const second = await buildViaWorkflow();
  equal(first.requests.length, 1);
  equal(second.requests.length, 1);
  const req = first.requests[0]!;
  // Exact current values (the engine's request, src/workflows/run.ts):
  equal(req.nodeName, "ELISA curve");
  equal(req.format, "svg");
  equal(req.dpi, "300");
  equal(req.fileName, "L6 ELISA — ELISA curve.svg");
  // The report carries the same request with the host's path filled in.
  equal(first.report.exports.length, 1);
  equal(first.report.exports[0]!.fileName, req.fileName);
  equal(first.report.exports[0]!.path, `/exports/${req.fileName}`);
  // The request names the graph node the workflow actually created,
  // and that node exists in the store as a graph.
  const graphNode = first.store.state().nodes[req.nodeId];
  ok(graphNode, "export request nodeId exists in the store");
  equal(graphNode!.type, "graph", "export request targets the created graph node");
  // Two independent runs emit identical requests (headless ids are a
  // deterministic counter, so this is exact, not normalized).
  deepEqual(second.requests, first.requests);
  // The workflow-created table state serializes identically to the UI's
  // (the table-data side of the workflow route; graph pixels are the
  // host's DOM render and are out of headless scope — see file header).
  const wfCsv = asText(await exportViaUi(first.store, first.tableId, "csv", { excludedValues: "asterisk" }));
  const ui = await buildViaUi();
  const uiCsv = asText(await exportViaUi(ui.store, ui.tableId, "csv", { excludedValues: "asterisk" }));
  assertArtifactEqual("csv asterisk workflow-state vs ui", wfCsv, uiCsv);
});

main();
