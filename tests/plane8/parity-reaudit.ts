// Lane A — Prism-parity gap re-audit (seq 315–425) pins.
// Standalone: node --import tsx tests/plane8/parity-reaudit.ts
//
// FIX pins (365 summary path): fail on base c122cf5d, pass on head. On a
// summary-format grouped table the grouped builders draw no individual
// points (grouped-common.ts: points trace only when replicates; bars
// points overlay likewise), and the Format panel already refuses nudge
// rows there (graph-view.tsx nudge gate) — but MCP validation stored
// pointOffsets silently. The fix refuses them by name, mirroring the
// panel, on both build-graph and update-graph.
//
// PIN pins (398 step position, 410 origin composition, 371 vector
// restore): pass on base and head by design — they lock the shipped
// honest subset of each partial so the remainder stays precise.
import { readTable } from "../../src/lib/dataset";
import { kaplanMeier } from "../../src/lib/kaplan-meier";
import { GRAPHS, newGraphOptions } from "../../src/views/graphs";
import { paintOf, vectorTraces } from "../../src/views/graphs/plot-helpers";
import { applyAxisFrame } from "../../src/views/graphs/axis-frame";
import { executeBuildGraph, executeUpdateGraph, type GraphJobDeps } from "../../src/store/mcp-graphs";
import type { GraphFigure } from "../../src/views/graphs";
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

// Grouped replicates fixture (A row0 values 10/20, B row0 30/40).
const groupedReplicates: TableData = {
  columns: ["Title", "A:Y1", "A:Y2", "B:Y1", "B:Y2"],
  rows: [
    ["r1", "10", "20", "30", "40"],
    ["r2", "20", "40", "60", "80"],
  ],
};
// The same groups as stored summaries: sub-columns Mean/SD/N per group.
const groupedSummary: TableData = {
  columns: ["Title", "A:Mean", "A:SD", "A:N", "B:Mean", "B:SD", "B:N"],
  summaryFormat: "mean-sd-n",
  rows: [
    ["r1", "15", "7.07", "2", "35", "7.07", "2"],
    ["r2", "30", "14.14", "2", "70", "14.14", "2"],
  ],
};

const offsets = { pointOffsets: { "A:Y1#0": { x: 1, y: 1 } } };

function depsFor(data: TableData, withGraph = false): GraphJobDeps {
  const nodes: Record<string, unknown> = {
    t1: { id: "t1", type: "table", name: "T", parentId: null, tableType: "grouped", data },
  };
  if (withGraph)
    nodes.g1 = { id: "g1", type: "graph", name: "G", parentId: "t1", graphType: "grouped-scatter", graphOptions: {} };
  const state = { nodes, rootOrder: withGraph ? ["t1"] : ["t1"], childOrder: { t1: withGraph ? ["g1"] : [] }, activeNodeId: "t1" } as never;
  return {
    getState: () => state,
    createGraph: () => "g1",
    updateGraph: () => undefined,
  } as GraphJobDeps;
}
const buildJob = (graph_type: string, options: unknown): never =>
  ({ job_id: "j", project_id: "p1", action: "build-graph", args: { table_id: "t1", graph_type, options }, status: "queued" }) as never;
const updateJob = (options: unknown): never =>
  ({ job_id: "j", project_id: "p1", action: "update-graph", args: { graph_id: "g1", options }, status: "queued" }) as never;

function outcome(fn: () => unknown): string {
  try {
    fn();
    return "ok";
  } catch (e) {
    return String(e);
  }
}

// ── 365 FIX: MCP refuses pointOffsets over a summary grouped table ──────────
for (const gt of ["grouped-scatter", "grouped-bars-scatter", "grouped-bars"]) {
  const refused = outcome(() => executeBuildGraph(buildJob(gt, offsets), depsFor(groupedSummary)));
  check(
    `365 FIX MCP build-graph refuses pointOffsets on summary ${gt}`,
    refused.includes("pointOffsets") && refused.includes("summary-format"),
    refused,
  );
}
{
  const refused = outcome(() => executeUpdateGraph(updateJob(offsets), depsFor(groupedSummary, true)));
  check(
    "365 FIX MCP update-graph refuses pointOffsets on summary grouped-scatter",
    refused.includes("pointOffsets") && refused.includes("summary-format"),
    refused,
  );
}
{
  const refused = outcome(() =>
    executeBuildGraph(buildJob("grouped-bars", { showPoints: false, ...offsets }), depsFor(groupedReplicates)),
  );
  check(
    "365 FIX MCP refuses pointOffsets on grouped-bars with showPoints off",
    refused.includes("pointOffsets") && refused.includes("showPoints"),
    refused,
  );
}
// Positive controls: the same offsets still build over replicates, and a
// summary graph without offsets still builds (the refusal is nudge-only).
{
  const built = outcome(() => executeBuildGraph(buildJob("grouped-scatter", offsets), depsFor(groupedReplicates)));
  check("365 CONTROL MCP accepts pointOffsets on replicates grouped-scatter", built === "ok", built);
  const sumBuilt = outcome(() => executeBuildGraph(buildJob("grouped-scatter", { showPoints: true }), depsFor(groupedSummary)));
  check("365 CONTROL MCP still builds summary grouped-scatter without offsets", sumBuilt === "ok", sumBuilt);
  const updBuilt = outcome(() => executeUpdateGraph(updateJob(offsets), depsFor(groupedReplicates, true)));
  check("365 CONTROL MCP update-graph accepts pointOffsets on replicates grouped-scatter", updBuilt === "ok", updBuilt);
}
// Builder fact underpinning the refusal: summary grouped-scatter draws no
// individual-points trace for the offsets to move.
{
  const cols = readTable(groupedSummary).columns;
  const opts = { ...newGraphOptions("grouped-scatter"), pointOffsets: offsets.pointOffsets } as GraphOptions;
  const fig = GRAPHS["grouped-scatter"].build(cols, opts, paintOf(opts, 2), undefined, "mean-sd-n");
  check(
    "365 PIN summary grouped-scatter builder draws no markers trace named A",
    !(fig.data as Trace[]).some((t) => t.mode === "markers" && t.name === "A"),
    JSON.stringify(fig.data),
  );
}

// ── 398 PIN: KM step position stays hv (right-continuous estimator) ─────────
// Hand KM: events at 1,2,4, censor at 3 → S = 1, .75, .5, 0 at t = 0,1,2,4.
// A "vh" step choice would drop at the previous time and misstate it.
{
  const cols = readTable({
    columns: ["Title", "Time", "G1"],
    rows: [
      ["s1", "1", "1"],
      ["s2", "2", "1"],
      ["s3", "3", "0"],
      ["s4", "4", "1"],
    ],
  }).columns;
  const opts = newGraphOptions("survival") as GraphOptions;
  const fig = GRAPHS["survival"].build(cols, opts, paintOf(opts, 1));
  const km = kaplanMeier([1, 2, 3, 4], [1, 1, 0, 1]);
  const curve = (fig.data as Trace[]).find((t) => t.name === "G1" && t.mode === "lines")!;
  check(
    "398 PIN survival step traces are hv dropping at the event times",
    !!curve &&
      (curve.line as Record<string, unknown>).shape === "hv" &&
      JSON.stringify(curve.x) === JSON.stringify(km.t) &&
      JSON.stringify(curve.y) === JSON.stringify(km.s.map((v) => v * 100)),
    JSON.stringify([curve?.x, curve?.y, (curve?.line as Record<string, unknown>)?.shape]),
  );
}

// ── 410 PIN: origin lines compose in the shipped subset ─────────────────────
// No fractional spine placement exists in Plotly's axis schema, so the
// honest subset is full-span crossing lines with edge spines retained
// and no overlay axis emitted.
{
  const mk = (layout: Record<string, unknown>): GraphFigure => ({ data: [], layout });
  const opts = { ...newGraphOptions("xy-scatter"), xOrigin: 0, yOrigin: 0 } as GraphOptions;
  const fig = mk({ xaxis: { type: "linear" }, yaxis: { type: "linear" } });
  applyAxisFrame(fig, opts);
  const shapes = (fig.layout.shapes as Record<string, unknown>[]) ?? [];
  const layout = fig.layout as Record<string, unknown>;
  check(
    "410 PIN origin lines full-span, no xaxis2/yaxis2, edge spines retained",
    shapes.length === 2 &&
      shapes.some((s) => s.type === "line" && s.xref === "x" && s.x0 === 0 && s.x1 === 0) &&
      shapes.some((s) => s.type === "line" && s.yref === "y" && s.y0 === 0 && s.y1 === 0) &&
      layout.xaxis2 === undefined &&
      layout.yaxis2 === undefined &&
      (layout.xaxis as Record<string, unknown>).showline === undefined,
    JSON.stringify([shapes, layout.xaxis2]),
  );
}

// ── 371 PIN: vector export restores decimated points whole ──────────────────
// Screen stride-thinning (screenPointCap) must never reach a vector
// export: vectorTraces swaps the decimated trace for its stored full
// trace. (The raster sibling's restore is open PR #191's remainder.)
{
  const full = { type: "scatter", mode: "markers", x: [1, 2, 3], y: [4, 5, 6] };
  const decimated = { type: "scatter", mode: "markers", x: [1], y: [4], meta: { denseFullPoints: full } };
  const restored = vectorTraces([decimated]) as Trace[];
  check(
    "371 PIN vectorTraces restores the full point arrays",
    restored.length === 1 && JSON.stringify(restored[0].x) === "[1,2,3]" && restored[0].meta === undefined,
    JSON.stringify(restored),
  );
}

console.log(`\n${pass} passed, ${fail} failed`);
if (fail > 0) process.exit(1);
console.log("All parity-reaudit checks pass.");
