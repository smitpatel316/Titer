// Lane B (plane9) — seq 365 remainders: merged-options validation +
// grouped-hbars honour. Stacked on PR #200 (plane8/parity-reaudit), whose
// summary-path refusal left two precise remainders:
//   (a) a patch-only update carrying pointOffsets against a grouped-bars
//       graph whose STORED options have showPoints off (or an xy-scatter
//       whose stored xyReplicates is "mean") still stored inert offsets —
//       the validator saw patch-only options;
//   (b) grouped-hbars: the builder honours offsets (shared grouped-bars
//       path, axis-swapped) but panel + MCP refused nudges outright.
// Standalone: node --import tsx tests/plane9/fix-forward.ts
// FIX pins fail on the stacked base (beab0a33) and pass on head. CONTROL /
// PIN pins pass on both — they lock the ordinary paths bit-identical.
import { readFileSync } from "node:fs";
import { readTable } from "../../src/lib/dataset";
import { GRAPHS, newGraphOptions } from "../../src/views/graphs";
import { paintOf } from "../../src/views/graphs/plot-helpers";
import { executeBuildGraph, executeUpdateGraph, type GraphJobDeps } from "../../src/store/mcp-graphs";
import type { GraphOptions, TableData } from "../../src/store/types";

let pass = 0;
let fail = 0;
const check = (name: string, ok: boolean, detail = "") => {
  if (ok) {
    pass++;
    console.log(`ok   ${name}`);
  } else {
    fail++;
    console.log(`FAIL ${name} ${detail}`);
  }
};

type Trace = Record<string, unknown> & { type?: string; mode?: string; x?: unknown[]; y?: unknown[]; name?: string };

const groupedReplicates: TableData = {
  columns: ["Title", "A:Y1", "A:Y2", "B:Y1", "B:Y2"],
  rows: [
    ["r1", "10", "20", "30", "40"],
    ["r2", "20", "40", "60", "80"],
  ],
};
const groupedSummary: TableData = {
  columns: ["Title", "A:Mean", "A:SD", "A:N", "B:Mean", "B:SD", "B:N"],
  summaryFormat: "mean-sd-n",
  rows: [
    ["r1", "15", "7.07", "2", "35", "7.07", "2"],
    ["r2", "30", "14.14", "2", "70", "14.14", "2"],
  ],
};
const xyReplicatesTable: TableData = {
  columns: ["Title", "X", "Y:Y1", "Y:Y2"],
  groups: 1,
  replicates: 2,
  rows: [
    ["r1", "1", "10", "12"],
    ["r2", "2", "20", "22"],
  ],
};

const offsets = { pointOffsets: { "A:Y1#0": { x: 1, y: 1 } } };
const xyOffsets = { pointOffsets: { "Y:Y1#0": { x: 1, y: 1 } } };

function depsFor(
  data: TableData,
  tableType: string,
  graph?: { graphType: string; graphOptions: GraphOptions },
): GraphJobDeps {
  const nodes: Record<string, unknown> = {
    t1: { id: "t1", type: "table", name: "T", parentId: null, tableType, data },
  };
  if (graph)
    nodes.g1 = { id: "g1", type: "graph", name: "G", parentId: "t1", graphType: graph.graphType, graphOptions: graph.graphOptions };
  const state = { nodes, rootOrder: ["t1"], childOrder: { t1: graph ? ["g1"] : [] }, activeNodeId: "t1" } as never;
  return {
    getState: () => state,
    createGraph: () => "g1",
    updateGraph: () => undefined,
    changeGraphType: () => undefined,
    setGraphSources: () => undefined,
  } as GraphJobDeps;
}
const buildJob = (graph_type: string, options: unknown, table_id = "t1"): never =>
  ({ job_id: "j", project_id: "p1", action: "build-graph", args: { table_id, graph_type, options }, status: "queued" }) as never;
const updateJob = (options: unknown, graph_type?: string): never =>
  ({
    job_id: "j",
    project_id: "p1",
    action: "update-graph",
    args: { graph_id: "g1", ...(graph_type ? { graph_type } : {}), options },
    status: "queued",
  }) as never;

function outcome(fn: () => unknown): string {
  try {
    fn();
    return "ok";
  } catch (e) {
    return String(e);
  }
}
const refusedWith = (r: string, ...subs: string[]) => r !== "ok" && subs.every((s) => r.includes(s));

// ── (a) FIX: patch path sees merged (stored / default) options ─────────────
{
  // Stored grouped-bars, points overlay off; patch carries offsets only.
  const storedOff = { ...newGraphOptions("grouped-bars"), showPoints: false };
  const r = outcome(() => executeUpdateGraph(updateJob(offsets), depsFor(groupedReplicates, "grouped", { graphType: "grouped-bars", graphOptions: storedOff })));
  check("365a FIX update offsets-only vs stored showPoints off refuses", refusedWith(r, "pointOffsets", "showPoints"), r);
}
{
  // Stored xy-scatter summarizing replicates to their mean; offsets only.
  const storedMean = { ...newGraphOptions("xy-scatter"), xyReplicates: "mean" as const };
  const r = outcome(() => executeUpdateGraph(updateJob(xyOffsets), depsFor(xyReplicatesTable, "xy", { graphType: "xy-scatter", graphOptions: storedMean })));
  check("365a FIX update offsets-only vs stored xyReplicates mean refuses", refusedWith(r, "pointOffsets", "mean"), r);
}
{
  // Stored spaghetti strands carry keys under mean — effective options allow.
  // (Passes on base too: the in-call check needed raw.xyReplicates spelled
  // out. CONTROL here: the plumbing must not over-refuse the exception.)
  const storedSpaghetti = { ...newGraphOptions("xy-scatter"), xyReplicates: "mean" as const, xyStyle: "spaghetti" as const };
  const r = outcome(() => executeUpdateGraph(updateJob(xyOffsets), depsFor(xyReplicatesTable, "xy", { graphType: "xy-scatter", graphOptions: storedSpaghetti })));
  check("365a CONTROL update offsets-only vs stored spaghetti accepts", r === "ok", r);
}
{
  // Build grouped-bars with offsets only: the new-graph default has the
  // points overlay off, so nothing would move.
  const r = outcome(() => executeBuildGraph(buildJob("grouped-bars", offsets), depsFor(groupedReplicates, "grouped")));
  check("365a FIX build grouped-bars offsets-only refuses (default points off)", refusedWith(r, "pointOffsets", "showPoints"), r);
}
{
  // Build xy-scatter with offsets only: replicates default to their mean.
  const r = outcome(() => executeBuildGraph(buildJob("xy-scatter", xyOffsets), depsFor(xyReplicatesTable, "xy")));
  check("365a FIX build xy-scatter offsets-only refuses (default mean)", refusedWith(r, "pointOffsets", "mean"), r);
}

// ── (b) FIX: grouped-hbars honoured like grouped-bars ──────────────────────
{
  const r = outcome(() => executeBuildGraph(buildJob("grouped-hbars", { showPoints: true, ...offsets }), depsFor(groupedReplicates, "grouped")));
  check("365b FIX build grouped-hbars with points on accepts offsets", r === "ok", r);
}
{
  const r = outcome(() => executeBuildGraph(buildJob("grouped-hbars", offsets), depsFor(groupedReplicates, "grouped")));
  check("365b FIX build grouped-hbars offsets-only refuses (points off)", refusedWith(r, "pointOffsets", "showPoints"), r);
}
{
  const r = outcome(() => executeBuildGraph(buildJob("grouped-hbars", { showPoints: true, ...offsets }), depsFor(groupedSummary, "grouped")));
  check("365b FIX build grouped-hbars over summary refuses (summary-format)", refusedWith(r, "pointOffsets", "summary-format"), r);
}
{
  const storedScatter = { ...newGraphOptions("grouped-scatter") };
  const r = outcome(() =>
    executeUpdateGraph(updateJob({ showPoints: true, ...offsets }, "grouped-hbars"), depsFor(groupedReplicates, "grouped", { graphType: "grouped-scatter", graphOptions: storedScatter })),
  );
  check("365b FIX update type-change to grouped-hbars with offsets accepts", r === "ok", r);
}
{
  // Panel gate (source pin): hbars offered under the same conditions as
  // grouped-bars — points on over replicates — not omitted outright.
  const src = readFileSync("src/views/graphs/graph-view.tsx", "utf8");
  const gate = src.slice(src.indexOf("nudge:"), src.indexOf("dx:", src.indexOf("nudge:")));
  check(
    "365b FIX panel nudge gate covers grouped-hbars like grouped-bars",
    (gate.match(/grouped-hbars/g) ?? []).length >= 2 && gate.includes("!(options.showPoints"),
    "grouped-hbars clause missing from graph-view nudge gate",
  );
}

// ── CONTROL / PIN: ordinary paths unchanged ────────────────────────────────
{
  const storedOn = { ...newGraphOptions("grouped-bars"), showPoints: true };
  const r = outcome(() => executeUpdateGraph(updateJob(offsets), depsFor(groupedReplicates, "grouped", { graphType: "grouped-bars", graphOptions: storedOn })));
  check("365 CONTROL update offsets-only vs stored showPoints on accepts", r === "ok", r);
}
{
  const storedOff = { ...newGraphOptions("grouped-bars"), showPoints: false };
  const r = outcome(() => executeUpdateGraph(updateJob({ showPoints: true, ...offsets }), depsFor(groupedReplicates, "grouped", { graphType: "grouped-bars", graphOptions: storedOff })));
  check("365 CONTROL update patch re-enables points with offsets accepts", r === "ok", r);
}
{
  const r = outcome(() => executeBuildGraph(buildJob("grouped-bars", { showPoints: false, ...offsets }), depsFor(groupedReplicates, "grouped")));
  check("365 CONTROL build grouped-bars showPoints off in-call refuses (PR200)", refusedWith(r, "pointOffsets", "showPoints"), r);
}
{
  const r = outcome(() => executeBuildGraph(buildJob("grouped-bars", { showPoints: true, ...offsets }), depsFor(groupedReplicates, "grouped")));
  check("365 CONTROL build grouped-bars with points on accepts", r === "ok", r);
}
{
  const r = outcome(() => executeBuildGraph(buildJob("xy-scatter", { xyReplicates: "each", ...xyOffsets }), depsFor(xyReplicatesTable, "xy")));
  check("365 CONTROL build xy-scatter each accepts offsets", r === "ok", r);
}
{
  const storedEach = { ...newGraphOptions("xy-scatter"), xyReplicates: "each" as const };
  const r = outcome(() => executeUpdateGraph(updateJob(xyOffsets), depsFor(xyReplicatesTable, "xy", { graphType: "xy-scatter", graphOptions: storedEach })));
  check("365 CONTROL update offsets-only vs stored each accepts", r === "ok", r);
}
{
  // Toggling points off (no offsets in the patch) stays allowed: stored
  // offsets go dormant and return when points come back.
  const storedOn = { ...newGraphOptions("grouped-bars"), showPoints: true, pointOffsets: { "A:Y1#0": { x: 1, y: 1 } } };
  const r = outcome(() => executeUpdateGraph(updateJob({ showPoints: false }), depsFor(groupedReplicates, "grouped", { graphType: "grouped-bars", graphOptions: storedOn })));
  check("365 CONTROL update showPoints off without offsets accepts (dormant)", r === "ok", r);
}
{
  // Builder fact (re-pinned from plane4): hbar overlay points carry keys;
  // the value axis is X, so dx moves the value, dy the category slot.
  const cols = readTable(groupedReplicates).columns;
  const plain = GRAPHS["grouped-hbars"].build(cols, { ...newGraphOptions("grouped-hbars"), showPoints: true }, paintOf(newGraphOptions("grouped-hbars"), 2), undefined, "replicates");
  const plainOv = (plain.data as Trace[]).find((t) => t.type === "scatter");
  const hopts = { ...newGraphOptions("grouped-hbars"), showPoints: true, pointOffsets: { "A:Y1#0": { x: 5, y: 0.2 } } } as GraphOptions;
  const hfig = GRAPHS["grouped-hbars"].build(cols, hopts, paintOf(hopts, 2), undefined, "replicates");
  const hov = (hfig.data as Trace[]).find((t) => t.type === "scatter");
  check(
    "365 PIN grouped-hbars builder moves value 10 -> 15 with dx=5 (plain stays 10)",
    !!(hov?.x as unknown[])?.includes(15) && !!(plainOv?.x as unknown[])?.includes(10) && !(plainOv?.x as unknown[])?.includes(15),
    JSON.stringify({ plain: plainOv?.x, nudged: hov?.x }),
  );
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
console.log("All fix-forward checks pass.");
