// Lane A (plane2/guidance-workflows) pins — seq 181 Auto DF completion,
// batch-analyze planner, MCP create-with-name (762 remainder), production
// workflow host (94 Phase 3 core).
//
// Run standalone: node --import tsx tests/plane2/guidance-workflows.ts
// Engine checks boot webR from the bundled webr-repo/ (same pattern as
// tests/checks.ts); without it they fail loudly, never silently skip.

import { createServer } from "node:http";
import { existsSync, readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

import { runAnalysis } from "../../src/stats";
import { setPackageRepo, startR } from "../../src/stats/webr";
import { WIZARDS } from "../../src/views/analyses/wizards";
import { dfMethodOf } from "../../src/views/analyses/wizards/shared";
import { readTable } from "../../src/lib/dataset";
import { validateAnalysisParams } from "../../src/lib/project-file";
import { DEFAULT_GRAPH_OPTIONS, type ProjectNode, type TableData } from "../../src/store/types";
import { batchResultsTableData, planBatchAnalysis } from "../../src/lib/batch-analysis";
import { createProductionWorkflowHost, runWorkflowsOnImport, type WorkflowHostDeps } from "../../src/store/workflow-host";
import { executeBuildGraph, type GraphJobDeps } from "../../src/store/mcp-graphs";
import { GRAPH_OPTIONS_BY_TABLE } from "../../src/views/graphs";
import type { AnalysisOutcome } from "../../src/stats/types";
import type { Workflow } from "../../src/workflows/types";
import type { McpJob } from "../../src/native";

let failures = 0;
let total = 0;
function check(name: string, cond: boolean, detail = ""): void {
  total++;
  if (cond) {
    console.log(`ok   ${name}`);
  } else {
    failures++;
    console.log(`FAIL ${name}${detail ? ` — ${detail}` : ""}`);
  }
}
const eq = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

// --- webR boot (bundled repo on localhost, CDN fallback off) ---
const REPO_DIR = fileURLToPath(new URL("../../webr-repo/", import.meta.url));
let repoServer: ReturnType<typeof createServer> | undefined;
if (existsSync(`${REPO_DIR}MANIFEST.json`)) {
  const server = (repoServer = createServer((req, res) => {
    const path = decodeURIComponent(req.url!.split("?")[0]).replace(/^\/+/, "");
    const file = resolve(REPO_DIR, path);
    if (!path || !file.startsWith(REPO_DIR) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404);
      res.end();
      return;
    }
    res.writeHead(200, { "Content-Type": "text/plain" });
    res.end(readFileSync(file));
  }));
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  setPackageRepo(`http://127.0.0.1:${(server.address() as { port: number }).port}`, {
    allowCdnFallback: false,
  });
} else {
  setPackageRepo(REPO_DIR, { allowCdnFallback: false });
}
await startR(fileURLToPath(new URL("../../node_modules/webr/dist/", import.meta.url)));

// --- seq 181: Auto denominator DF ---
const prismOneWayMixed: TableData = {
  columns: ["Title", "A", "B", "C"],
  rows: [
    [10, 12, 15], [13, 14, 16], [9, 13, 14], [15, 16, 21],
    [12, null, 15], [14, 18, 19], [11, 14, 16],
  ].map((row) => [null, ...row.map((value) => value === null ? null : String(value))]),
} as TableData;

{
  const wizard = WIZARDS["mixed-effects"]!;
  const dfQ = wizard.questions({ matched: "matched" }, readTable(prismOneWayMixed))
    .find((q) => q && q.id === "dfMethod");
  check("181: mixed-effects wizard offers auto first",
    !!dfQ && dfQ.kind === "choice" && eq(dfQ.options.map((o) => o.value),
      ["auto", "kenward-roger", "satterthwaite", "legacy"]));

  const rmWizard = WIZARDS["compare-many-groups"]!;
  const rmQ = rmWizard.questions(
    { paired: "paired", gaussian: "yes", posthoc: "none", dfMethod: "auto" },
    readTable(prismOneWayMixed),
  ).find((q) => q && q.id === "dfMethod");
  check("181: compare-many-groups wizard offers auto first",
    !!rmQ && rmQ.kind === "choice" && eq(rmQ.options.map((o) => o.value),
      ["auto", "kenward-roger", "satterthwaite", "legacy"]));

  check("181: dfMethodOf preserves auto", dfMethodOf({ dfMethod: "auto" }) === "auto");
  check("181: dfMethodOf still defaults predating answers to kenward-roger",
    dfMethodOf({}) === "kenward-roger");

  const fin = wizard.finish(
    { sets: ["A", "B", "C"], matched: "matched", dfMethod: "auto" },
    readTable(prismOneWayMixed),
  );
  check("181: mixed-effects finish keeps auto",
    (fin.params as { dfMethod?: string }).dfMethod === "auto");

  for (const type of ["mixed-effects", "rm-anova"] as const) {
    check(`181: validation accepts auto for ${type}`,
      validateAnalysisParams(type, { dfMethod: "auto" }).errors.length === 0);
    check(`181: validation still rejects bogus for ${type}`,
      validateAnalysisParams(type, { dfMethod: "bogus" }).errors.length === 1);
  }

  const schema = JSON.parse(readFileSync(
    fileURLToPath(new URL("../../src-tauri/src/analysis-params-schema.json", import.meta.url)), "utf8"));
  for (const type of ["mixed-effects", "rm-anova"]) {
    check(`181: schema lists auto for ${type}`,
      eq(schema[type].params.find((p: { name: string }) => p.name === "dfMethod").enum,
        ["legacy", "satterthwaite", "kenward-roger", "auto"]));
  }
}

// Engine: auto is bit-identical to explicit kenward-roger when KR computes
// (reference values from the checks.ts audit: F 40.37, KR DFd 11.05,
// Satterthwaite DFd 11.10, Legacy DFd 11 — Prism's published audit table).
{
  const stat = (out: Awaited<ReturnType<typeof runAnalysis>>, label: string) =>
    "stats" in out ? out.stats.find((s) => s.label === label)?.value : undefined;
  const kr = await runAnalysis("rm-anova", prismOneWayMixed,
    { mixed: true, posthoc: "none", dfMethod: "kenward-roger" });
  const auto = await runAnalysis("rm-anova", prismOneWayMixed,
    { mixed: true, posthoc: "none", dfMethod: "auto" });
  check("181: rm-anova auto runs", !("error" in auto), "error" in auto ? auto.error : "");
  check("181: rm-anova auto ≡ kenward-roger bit-identical (F, DFd, P)",
    !("error" in auto) && !("error" in kr) && stat(auto, "F") === stat(kr, "F")
      && stat(auto, "DFd (Kenward-Roger)") === stat(kr, "DFd (Kenward-Roger)")
      && stat(auto, "P value") === stat(kr, "P value"),
    `auto DFd=${stat(auto, "DFd (Kenward-Roger)")} kr DFd=${stat(kr, "DFd (Kenward-Roger)")}`);
  check("181: rm-anova auto notes name Kenward-Roger",
    !("error" in auto) && /Auto used Kenward-Roger/.test(auto.notes ?? ""));

  // Complete rows only: the lme4 runner needs ≥3 measures per subject on
  // average, and the audit table's one missing cell brings it to 2.857.
  const complete = { ...prismOneWayMixed, rows: prismOneWayMixed.rows.filter((row) => row[2] !== null) } as TableData;
  const lmeParams = { sets: ["A", "B", "C"] as string[], subjectId: "row", randomStructure: "intercept",
    fixedFactors: ["Condition"] as string[] };
  const lmeKr = await runAnalysis("mixed-effects", complete,
    { ...lmeParams, dfMethod: "kenward-roger" });
  const lmeAuto = await runAnalysis("mixed-effects", complete,
    { ...lmeParams, dfMethod: "auto" });
  check("181: mixed-effects auto runs", !("error" in lmeAuto),
    "error" in lmeAuto ? lmeAuto.error : "");
  // Parity is judged on the coefficient rows themselves (t, df, p): the
  // stats table has no "Condition (B vs A) p" row to compare (comparing two
  // undefineds passes vacuously), and AIC comes from the same fit either
  // way, so it cannot establish DF-method parity.
  const coefParity = (a: typeof lmeAuto, b: typeof lmeKr) => {
    if (!("coefficients" in a) || !("coefficients" in b)) return false;
    const ca = a.coefficients ?? [];
    const cb = b.coefficients ?? [];
    if (ca.length === 0 || ca.length !== cb.length) return false;
    return ca.every((row, i) => {
      const other = cb[i];
      const finite = (n: number | null | undefined) => typeof n === "number" && Number.isFinite(n);
      return other !== undefined
        && row.term === other.term
        && finite(row.t) && finite(row.df) && finite(row.p)
        && row.t === other.t && row.df === other.df && row.p === other.p;
    });
  };
  check("181: mixed-effects auto ≡ kenward-roger bit-identical (coefficients)",
    !("error" in lmeAuto) && !("error" in lmeKr) && coefParity(lmeAuto, lmeKr),
    `auto AIC=${"stats" in lmeAuto ? lmeAuto.stats.find((s) => s.label === "AIC")?.value : "?"} kr AIC=${"stats" in lmeKr ? lmeKr.stats.find((s) => s.label === "AIC")?.value : "?"}`);
  check("181: mixed-effects auto notes identify Kenward-Roger as the method used",
    !("error" in lmeAuto) && /Auto used Kenward-Roger/.test(lmeAuto.notes ?? ""),
    "error" in lmeAuto ? lmeAuto.error : (lmeAuto.notes ?? "").slice(0, 200));
}

// --- batch analyze planner + collected results ---
{
  const col = (name: string): ProjectNode => ({
    id: name, type: "table", name, parentId: null, tableType: "column",
    data: { columns: ["Title", "A", "B"], rows: [["r1", "1", "2"], ["r2", "3", "4"], ["r3", "5", "6"]] },
  } as ProjectNode);
  const xyTable: ProjectNode = {
    id: "xy1", type: "table", name: "XY data", parentId: null, tableType: "xy",
    data: { columns: ["Title", "X", "Y"], rows: [["r1", "1", "2"], ["r2", "3", "4"]] },
  } as ProjectNode;
  const thin: ProjectNode = {
    id: "thin1", type: "table", name: "Thin", parentId: null, tableType: "column",
    data: { columns: ["Title", "A"], rows: [["r1", "1"], ["r2", "2"], ["r3", "3"]] },
  } as ProjectNode;
  const nodes = { t1: col("First"), xy1: xyTable, thin1: thin };
  const params = { sets: ["A", "B"], paired: false, gaussian: true, equalVariance: false, ratio: false, tails: "two-sided" } as Parameters<typeof planBatchAnalysis>[2];
  let n = 0;
  const planned = planBatchAnalysis(
    { nodes, childOrder: {} }, "compare-two-groups", params, ["t1", "xy1", "thin1", "missing1"],
    undefined, () => `analysis_pin${++n}`,
  );
  check("batch: created on the matching column table only",
    planned.report.created.length === 1 && planned.report.created[0].tableId === "t1");
  check("batch: every skip named with its reason",
    planned.report.skipped.length === 3
      && planned.report.skipped.every((s) => s.reason.length > 0),
    JSON.stringify(planned.report.skipped));
  const createdNode = planned.nodes[planned.report.created[0].analysisId];
  check("batch: params deep-copied into the node",
    createdNode?.analysisType === "compare-two-groups"
      && eq(createdNode?.analysisParams, params));
  (params as { sets: string[] }).sets.push("C");
  check("batch: later caller mutation does not reach the node",
    eq((createdNode?.analysisParams as { sets: string[] })?.sets, ["A", "B"]));

  let threw = "";
  try {
    planBatchAnalysis({ nodes, childOrder: {} }, "compare-two-groups",
      { tails: "bogus" } as unknown as typeof params, ["t1"]);
  } catch (e) {
    threw = e instanceof Error ? e.message : String(e);
  }
  check("batch: invalid params throw before planning", /must be one of/.test(threw), threw);

  const outcomes = new Map<string, AnalysisOutcome | { error: string } | null>([
    [planned.report.created[0].analysisId,
      { stats: [{ label: "P value", value: 0.03, p: true }] } as unknown as AnalysisOutcome],
  ]);
  const table = batchResultsTableData(planned.report, outcomes);
  check("batch results: ok row carries the P value",
    eq(table.rows[0], [null, "First", createdNode?.name, "ok", "0.03"]),
    JSON.stringify(table.rows[0]));
  const pending = batchResultsTableData(planned.report, new Map());
  check("batch results: uncomputed outcome says so, never blank-as-result",
    pending.rows[0][3] === "not computed");
  const errored = batchResultsTableData(planned.report,
    new Map([[planned.report.created[0].analysisId, { error: "no convergence" }]]));
  check("batch results: error outcome names the error", errored.rows[0][3] === "error: no convergence");
}

// --- 762: MCP build-graph creates with its name in one call (no rename) ---
{
  const graphType = GRAPH_OPTIONS_BY_TABLE["column"][0].value;
  const createCalls: unknown[][] = [];
  const renameCalls: unknown[][] = [];
  const deps: GraphJobDeps = {
    getState: () => ({
      nodes: { t1: { id: "t1", type: "table", name: "Data", parentId: null, tableType: "column", data: prismOneWayMixed } as ProjectNode },
      rootOrder: ["t1"], childOrder: {}, activeNodeId: "t1",
    }),
    createGraph: (...args: unknown[]) => { createCalls.push(args); return "graph_1"; },
    renameNode: (...args: unknown[]) => { renameCalls.push(args); },
  };
  const job = {
    job_id: "j1", project_id: "project-1", action: "build-graph", status: "queued",
    args: { table_id: "t1", graph_type: graphType, name: "My graph" },
  } as unknown as McpJob;
  const out = executeBuildGraph(job, deps);
  check("762: named build-graph passes the name at create",
    createCalls.length === 1 && createCalls[0][4] === "My graph", JSON.stringify(createCalls));
  check("762: no follow-up rename (one undo step)", renameCalls.length === 0);
  check("762: result carries the graph id", out.result.graph_id === "graph_1");
}

// --- 94: production workflow host + on-import triggers ---
{
  const nodes = new Map<string, ProjectNode>();
  let seq = 0;
  const deps: WorkflowHostDeps = {
    createTableWithData: (tableType, data, name) => {
      const id = `table_${++seq}`;
      nodes.set(id, { id, type: "table", name, parentId: null, tableType, data } as ProjectNode);
      return id;
    },
    getNode: (id) => nodes.get(id),
    updateTable: (id, data) => {
      const node = nodes.get(id);
      if (node) nodes.set(id, { ...node, data });
    },
    createAnalysis: (parentId, analysisType) => {
      const id = `analysis_${++seq}`;
      nodes.set(id, { id, type: "analysis", name: `${analysisType} (default title)`, parentId, analysisType } as ProjectNode);
      return id;
    },
    renameNode: (id, name) => {
      const node = nodes.get(id);
      if (node) nodes.set(id, { ...node, name });
    },
    createGraph: (parentId, graphType) => {
      const id = `graph_${++seq}`;
      nodes.set(id, { id, type: "graph", name: graphType, parentId, graphType } as unknown as ProjectNode);
      return id;
    },
    createFigure: (graphIds) => {
      const id = `figure_${++seq}`;
      nodes.set(id, { id, type: "figure", name: "Figure", parentId: null, panels: (graphIds ?? []).map((graphId) => ({ graphId })) } as unknown as ProjectNode);
      return id;
    },
    updateFigure: () => {},
    runAnalysis: async () => ({ stats: [{ label: "P value", value: 0.01 }], comparisons: [] } as unknown as AnalysisOutcome),
    exportFile: async (req) => ({ path: `/tmp/${req.fileName}` }),
  };
  const input: TableData = {
    columns: ["Title", "A", "B"],
    rows: [["r1", "1", "2"], ["", null, null], ["r2", "3", "4"], ["r3", "5", "6"]],
  };
  const workflow: Workflow = {
    id: "wf-pin", name: "Pin flow",
    triggers: { onImport: { tableType: "column" } },
    steps: [
      { kind: "import", id: "imp", tableType: "column" },
      { kind: "clean", id: "cln", table: { source: "import-step", stepId: "imp" }, ops: [{ op: "drop-empty-rows" }] },
      {
        kind: "analyze", id: "tt", table: { source: "import-step", stepId: "imp" },
        analysisType: "compare-two-groups",
        params: { sets: ["A", "B"], paired: false, gaussian: true, equalVariance: false, ratio: false, tails: "two-sided" },
        bindings: { sets: [{ role: "set", name: "A" }, { role: "set", name: "B" }] },
        name: "Groups compared",
      },
      { kind: "graph", id: "gph", table: { source: "import-step", stepId: "imp" }, graphType: GRAPH_OPTIONS_BY_TABLE["column"][0].value, options: DEFAULT_GRAPH_OPTIONS },
      { kind: "export", id: "exp", targetStep: "gph", format: "png", dpi: "300", fileName: "pin.png" },
    ],
  };
  const { runWorkflow } = await import("../../src/workflows/index");
  const host = createProductionWorkflowHost(deps);
  const report = await runWorkflow(workflow, host, { inputs: [input] });
  check("host: run succeeds end to end", report.status === "succeeded", JSON.stringify(report.steps));
  const analysisNode = [...nodes.values()].find((n) => n.type === "analysis");
  check("host: analyze step's recorded name lands on the node", analysisNode?.name === "Groups compared");
  const tableNode = [...nodes.values()].find((n) => n.type === "table");
  check("host: clean step rewrote the table (empty row dropped)",
    tableNode?.data?.rows.length === 3, JSON.stringify(tableNode?.data?.rows));
  check("host: export writer received the step's file",
    report.exports.length === 1 && report.exports[0].path === "/tmp/pin.png", JSON.stringify(report.exports));

  const { exportFile: _drop, ...depsNoExport } = deps;
  const noExport = await runWorkflow(workflow, createProductionWorkflowHost(depsNoExport), { inputs: [input] });
  check("host: missing export writer fails the step loudly, not silently",
    noExport.status === "completed-with-failures"
      && noExport.steps.find((s) => s.stepId === "exp")?.status === "failed",
    JSON.stringify(noExport.steps));

  const matched = await runWorkflowsOnImport(deps, [workflow], "column", input);
  check("on-import: matching trigger runs the workflow", matched.length === 1 && matched[0].status === "succeeded");
  const unmatched = await runWorkflowsOnImport(deps, [workflow], "xy", input);
  check("on-import: non-matching trigger does not run", unmatched.length === 0);
}

console.log(`\n${total - failures}/${total} ok`);
repoServer?.close();
process.exit(failures ? 1 : 0);
