/// <reference types="node" />
// Pins for Plane Round 2 lane B (seq 316/317/319/327): the pure
// decisions behind the sidebar preview, the table-onto-graph drop and
// keyboard zoom, plus the search-filter parsing the chips toggle.
// DOM behaviour (chips, live counts, tooltips, preview card, drag) is
// pinned in tests/ui/navigator-zoom2.spec.ts.
// Run: `node --import tsx tests/plane2/navigator-zoom.ts`
import { ok, strictEqual } from "node:assert/strict";
import {
  createThumbnailCache,
  graphSourceDropDecision,
  sidebarPreviewLines,
  zoomKeyAction,
} from "../../src/lib/navigator-zoom";
import { parseQuery, searchProject } from "../../src/lib/search";
import type { ProjectNode } from "../../src/store/types";

// ── 319: keyboard zoom keys ──────────────────────────────────────────
strictEqual(zoomKeyAction("+"), "in");
strictEqual(zoomKeyAction("="), "in"); // Shift+= on many layouts
strictEqual(zoomKeyAction("-"), "out");
strictEqual(zoomKeyAction("_"), "out");
strictEqual(zoomKeyAction("0"), "reset");
strictEqual(zoomKeyAction("a"), null);
strictEqual(zoomKeyAction("Enter"), null);
strictEqual(zoomKeyAction(" "), null);

// ── 316: drop decision ───────────────────────────────────────────────
const dragged = { tableId: "t2", tableName: "Extra", tableType: "column" as string | undefined };
const base = {
  dragged,
  graphId: "g1",
  graphName: "Graph 1",
  primaryTableId: "t1",
  primaryTableType: "column" as string | undefined,
  currentSourceIds: [] as string[],
};
ok(graphSourceDropDecision(base).ok, "same-type table is accepted");
const asPrimary = graphSourceDropDecision({ ...base, dragged: { ...dragged, tableId: "t1" } });
ok(!asPrimary.ok && asPrimary.reason.includes("already this graph's source table"), "primary refused");
const asSource = graphSourceDropDecision({ ...base, currentSourceIds: ["t2"] });
ok(!asSource.ok && asSource.reason.includes("already a source table"), "existing source refused");
const wrongType = graphSourceDropDecision({ ...base, dragged: { ...dragged, tableType: "xy" } });
ok(!wrongType.ok && wrongType.reason.includes("table type differs"), "type mismatch refused");
const noPrimary = graphSourceDropDecision({ ...base, primaryTableId: null, primaryTableType: undefined });
ok(!noPrimary.ok, "a graph with no primary refuses (types differ)");

// ── 327: preview lines ───────────────────────────────────────────────
const table: ProjectNode = {
  id: "t1",
  type: "table",
  name: "Data 1",
  parentId: null,
  tableType: "column",
  data: { columns: ["Title", "A", "B"], rows: [["r1", "1", "2"], ["r2", "3", "4"]] },
};
const lines = sidebarPreviewLines(table, { parentName: null });
ok(lines.includes("column table · 2 rows × 2 data columns"), `table facts: ${lines.join(" | ")}`);
const graph: ProjectNode = { id: "g1", type: "graph", name: "G", parentId: "t1", graphType: "xy-scatter" };
const glines = sidebarPreviewLines(graph, { parentName: "Data 1", graphLabel: "XY scatter" });
strictEqual(glines[0], "From Data 1");
ok(glines.includes("XY scatter"), "graph label line");
const analysis: ProjectNode = {
  id: "a1",
  type: "analysis",
  name: "A",
  parentId: "t1",
  analysisType: "one-sample-t",
};
ok(sidebarPreviewLines(analysis, { parentName: "Data 1" }).includes("one-sample-t"), "analysis line");

// ── 327: thumbnail cache renders once per version ────────────────────
let loads = 0;
const cache = createThumbnailCache(async (key: string) => {
  loads++;
  return `blob:${key}#${loads}`;
});
const v1 = { id: "g1" };
const parent1 = { id: "t1" };
strictEqual(await cache.get("g1", [v1, parent1]), "blob:g1#1");
strictEqual(await cache.get("g1", [v1, parent1]), "blob:g1#1", "same refs: cached");
strictEqual(loads, 1, "loader ran once");
const v2 = { id: "g1" }; // a new node object = an edit in the store
strictEqual(await cache.get("g1", [v2, parent1]), "blob:g1#2", "new refs: re-rendered once");
strictEqual(await cache.get("g1", [v2, parent1]), "blob:g1#2");
strictEqual(loads, 2, "loader ran twice total");
strictEqual(cache.size, 1, "one entry per graph id");
// A failed load is not cached: the retry runs the loader again.
let attempts = 0;
const flaky = createThumbnailCache(async () => {
  attempts++;
  if (attempts === 1) throw new Error("boom");
  return "ok";
});
await flaky.get("x", [v1]).then(
  () => ok(false, "first load must reject"),
  () => undefined,
);
strictEqual(await flaky.get("x", [v1]), "ok");
strictEqual(attempts, 2);

// ── 317: filter parsing the chips toggle (regression pins) ──────────
strictEqual(parseQuery("#t dose").text, "dose");
ok(parseQuery("#t dose").filters.includes("t"), "#t parses");
ok(parseQuery("dose #G").filters.includes("g"), "#G parses case-insensitively");
ok(parseQuery("#t #a").filters.length === 2, "two kind filters combine");
strictEqual(parseQuery("#bogus x").text, "#bogus x", "unknown #word stays text");
strictEqual(parseQuery("").filters.length, 0);

// searchProject honours kind filters: only graphs match under #g.
const nodes: Record<string, ProjectNode> = {
  t1: table,
  g1: graph,
  a1: analysis,
};
const order = ["t1", "g1", "a1"];
const allHits = searchProject(nodes, order, "Data");
ok(allHits.length >= 1, "unfiltered search finds the table name");
const graphHits = searchProject(nodes, order, "G #g");
ok(
  graphHits.every((h) => nodes[h.nodeId]?.type === "graph"),
  `#g keeps graphs only: ${graphHits.map((h) => h.nodeId).join(",")}`,
);
const tableHits = searchProject(nodes, order, "#t");
ok(tableHits.length >= 1 && tableHits.every((h) => h.nodeId === "t1"), "#t alone lists tables");

console.log("plane2/navigator-zoom: all pins pass");
