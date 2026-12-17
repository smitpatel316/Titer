/// <reference types="node" />
// L6 stress pins: a many-object project (hundreds to thousands of
// tables, each with an analysis and a graph). Synthetic seeded data,
// built programmatically at run time — no committed fixtures.
//
// What is pinned here:
//  1. Save/load loses nothing at lane scale (200 tables / 600 objects):
//     every node's content, the root order and every child order
//     round-trip, and the file opens with no issues. (Content, not just
//     counts/order — Low #165: a loader that blanked cell data would
//     previously have passed.)
//  2. Search stays honest at scale: the UI search caps hits at
//     MAX_HITS (the component announces "500 results or more"), a
//     unique term still finds the last of 600 objects, and the
//     uncapped sheet search finds every object.
//  3. Loading does not go quadratic in the object count. The child
//     order used to be built by scanning every node once per table
//     (O(tables × nodes)): 9,000 objects took ~13 s to parse — a hang
//     with no progress on the UI thread. The cliff pin below parses
//     9,000 objects and requires completion far under the 5 s hang
//     bar (the fix takes ~1 s); on the pre-fix loader it fails by
//     seconds. Timings are asserted only against that wide bar.
//  4. Undo trimming and tab listing stay correct at scale.
//  5. One parent with many children: filtering the saved child order
//     against the child list must not go quadratic either (the spread
//     2-per-table shape above never exercises it).
//
// Run: `node --import tsx tests/stress/many-objects-project.ts`
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import { parseProjectFile, serializeProjectFile, type ProjectFilePayload } from "../../src/lib/project-file";
import { MAX_HITS, searchProject } from "../../src/lib/search";
import { searchProject as searchEverySheet } from "../../src/lib/project-search";
import { newGraphOptions } from "../../src/views/graphs";
import { tabInfos, trimUndoPast, type ProjectState, type Step } from "../../src/store/use-project-store";
import type { ProjectNode, TableData } from "../../src/store/types";

/** mulberry32: the same numbers on every run. */
function generator(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** `nTables` small XY tables, each with one descriptive-statistics
 *  analysis and one scatter graph — 3 objects per table. */
function buildProject(nTables: number, rowsPerTable = 10): ProjectFilePayload {
  const rand = generator(42);
  const nodes: Record<string, ProjectNode> = {};
  const rootOrder: string[] = [];
  const childOrder: Record<string, string[]> = {};
  for (let i = 0; i < nTables; i++) {
    const tid = `t${i}`;
    const rows = Array.from({ length: rowsPerTable }, (_, r) => [
      `row${r}`,
      String(r),
      (rand() * 100).toFixed(3),
    ]);
    nodes[tid] = {
      id: tid,
      type: "table",
      name: `Table ${i}`,
      parentId: null,
      tableType: "xy",
      data: { columns: ["Title", "X", `Y1-${i}`], rows },
    };
    nodes[`a${i}`] = {
      id: `a${i}`,
      type: "analysis",
      name: `Analysis ${i}`,
      parentId: tid,
      analysisType: "descriptive-statistics",
      analysisParams: {},
    };
    nodes[`g${i}`] = {
      id: `g${i}`,
      type: "graph",
      name: `Graph ${i}`,
      parentId: tid,
      graphType: "xy-scatter",
      graphOptions: newGraphOptions("xy-scatter"),
    };
    rootOrder.push(tid);
    childOrder[tid] = [`a${i}`, `g${i}`];
  }
  return { nodes, rootOrder, childOrder, activeNodeId: "t0" };
}

// 1. Lane scale: 200 tables / 600 objects round-trip losslessly.
{
  const payload = buildProject(200);
  const result = parseProjectFile(JSON.parse(serializeProjectFile(payload)));
  if ("error" in result) throw new Error(result.error);
  strictEqual(Object.keys(result.project.nodes).length, 600, "every object survives save/load");
  deepStrictEqual(result.project.nodes, payload.nodes, "every node's content survives save/load (Low #165)");
  deepStrictEqual(result.issues, [], "a well-formed 600-object file opens with no issues");
  deepStrictEqual(result.project.rootOrder, payload.rootOrder, "root order preserved");
  for (const [tid, children] of Object.entries(payload.childOrder))
    deepStrictEqual(result.project.childOrder[tid], children, `child order of ${tid} preserved`);
  console.log("ok 1 — 600-object save/load round-trip is lossless");
}

// 2. Search at 600 objects: capped loudly, unique terms still found.
{
  const payload = buildProject(200);
  const order = payload.rootOrder.flatMap((id) => [id, ...(payload.childOrder[id] ?? [])]);
  // A term in every name hits the cap exactly; the sidebar announces
  // "500 results or more" for this count (project-search.tsx).
  strictEqual(searchProject(payload.nodes, order, "a").length, MAX_HITS, "broad search caps at MAX_HITS");
  // The last object is still findable by its own name.
  const last = searchProject(payload.nodes, order, "Graph 199");
  strictEqual(last.length, 1);
  strictEqual(last[0].nodeId, "g199");
  // A kind listing under the cap returns every table.
  strictEqual(searchProject(payload.nodes, order, "#t").length, 200);
  // Past the cap, a kind listing is also capped, never silently short:
  // the hit count itself is the announcement the UI checks.
  const big = buildProject(600);
  const bigOrder = big.rootOrder.flatMap((id) => [id, ...(big.childOrder[id] ?? [])]);
  strictEqual(searchProject(big.nodes, bigOrder, "#t").length, MAX_HITS, "600-table listing caps at MAX_HITS");
  // The per-sheet search has no cap and finds all 600 sheets.
  strictEqual(searchEverySheet(payload.nodes, payload.rootOrder, payload.childOrder, "a").length, 600);
  console.log("ok 2 — search caps honestly and still finds the last object");
}

// 3. The cliff: loading 9,000 objects must not hang. Pre-fix this scan
//    took ~13 s (median of 3 on the stress machine); the fixed loader
//    takes ~1 s. The bar is the lane's 5 s hang threshold, with margin.
{
  const payload = buildProject(3000);
  const text = serializeProjectFile(payload);
  const t0 = performance.now();
  const result = parseProjectFile(JSON.parse(text));
  const ms = performance.now() - t0;
  if ("error" in result) throw new Error(result.error);
  strictEqual(Object.keys(result.project.nodes).length, 9000, "every object loads at ceiling scale");
  deepStrictEqual(result.project.childOrder["t2999"], ["a2999", "g2999"], "child order intact at scale");
  ok(ms < 4000, `loading 9,000 objects took ${ms.toFixed(0)}ms — over the no-hang bar (quadratic load?)`);
  console.log(`ok 3 — 9,000-object load completes in ${ms.toFixed(0)}ms (bar 4000ms)`);
}

// 4. Undo trimming keeps shared-version history intact at scale, and
//    500 tabs list completely.
{
  const payload = buildProject(200);
  const current = { nodes: payload.nodes, rootOrder: payload.rootOrder, childOrder: payload.childOrder };
  const edited: TableData = {
    columns: ["Title", "X", "Y"],
    rows: Array.from({ length: 10 }, (_, r) => [`r${r}`, "1", String(r)]),
  };
  const past: Step[] = Array.from({ length: 100 }, (_, s) => ({
    label: `edit ${s}`,
    content: {
      nodes: { ...payload.nodes, t0: { ...payload.nodes["t0"], data: edited } },
      rootOrder: payload.rootOrder,
      childOrder: payload.childOrder,
    },
  }));
  // One shared edited version across 100 steps: nothing is freed by
  // dropping a step, so the whole history stays.
  strictEqual(trimUndoPast(past, [], current).length, 100, "undo history kept at 600 objects");

  const tabs: Record<string, ProjectState> = {};
  const order: string[] = [];
  for (let i = 0; i < 500; i++) {
    order.push(`tab${i}`);
    tabs[`tab${i}`] = { projectName: "Proj", filePath: null, isDirty: i % 2 === 0 } as ProjectState;
  }
  const infos = tabInfos({ tabs, order, activeId: "tab250" });
  strictEqual(infos.length, 500, "every tab lists");
  strictEqual(infos[250].active, true);
  strictEqual(infos[499].title, "Proj (500)", "duplicate tab titles stay distinguishable");
  console.log("ok 4 — undo history and 500-tab listing stay correct");
}

// 5. Single parent, 20,000 children, saved child order reversed (the
//    normal saved-file shape): the saved-order filter used to scan the
//    child list per saved id — O(saved × children), ~200M comparisons
//    here. Shape: the reversed saved order wins exactly, a ghost id is
//    dropped and a duplicate collapses. Timing: same wide no-hang bar
//    as pin 3.
{
  const nChildren = 20_000;
  const nodes: Record<string, ProjectNode> = {
    t0: {
      id: "t0",
      type: "table",
      name: "Table 0",
      parentId: null,
      tableType: "xy",
      data: { columns: ["Title", "X", "Y"], rows: [["row0", "0", "1"]] },
    },
  };
  const childIds: string[] = [];
  for (let i = 0; i < nChildren; i++) {
    const id = `a${i}`;
    childIds.push(id);
    nodes[id] = {
      id,
      type: "analysis",
      name: `Analysis ${i}`,
      parentId: "t0",
      analysisType: "descriptive-statistics",
      analysisParams: {},
    };
  }
  const reversed = [...childIds].reverse();
  const payload: ProjectFilePayload = {
    nodes,
    rootOrder: ["t0"],
    childOrder: { t0: ["ghost", ...reversed, reversed[0]] },
    activeNodeId: "t0",
  };
  const text = serializeProjectFile(payload);
  const t0 = performance.now();
  const result = parseProjectFile(JSON.parse(text));
  const ms = performance.now() - t0;
  if ("error" in result) throw new Error(result.error);
  strictEqual(Object.keys(result.project.nodes).length, nChildren + 1, "every child loads");
  deepStrictEqual(result.project.childOrder["t0"], reversed, "saved child order wins, ghost dropped, duplicate collapsed");
  ok(ms < 4000, `loading one table with 20,000 children took ${ms.toFixed(0)}ms — over the no-hang bar (quadratic saved-order filter?)`);
  console.log(`ok 5 — single-parent 20,000-child load completes in ${ms.toFixed(0)}ms (bar 4000ms)`);
}

console.log("many-objects-project stress pins passed");
