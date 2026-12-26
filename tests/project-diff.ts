/// <reference types="node" />
// C8-2 Phase 1 regression tests: async project diff & selective node merge.
// Run: node --import tsx tests/project-diff.ts
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import {
  applySelectiveMerge,
  diffProjects,
  FOLDER_DECISION_ID,
  formatProjectDiffMarkdown,
  type ProjectDiffInput,
} from "../src/lib/project-diff";
import type { ProjectNode } from "../src/store/types";

function makeBase(): ProjectDiffInput {
  return {
    rootOrder: ["t1", "t2"],
    childOrder: { t1: ["a1"], t2: [] },
    nodes: {
      t1: {
        id: "t1",
        type: "table",
        name: "ELISA",
        parentId: null,
        tableType: "column",
        data: {
          columns: ["Title", "Ctrl", "Drug"],
          rows: [
            ["1", "10", "20"],
            ["2", "11", "22"],
          ],
        },
        floatingNotes: [{ id: "n1", text: "Check blank" }],
      } as unknown as ProjectNode,
      t2: {
        id: "t2",
        type: "table",
        name: "Old Sheet",
        parentId: null,
        tableType: "column",
        data: { columns: ["Title", "A"], rows: [["1", "5"]] },
      } as unknown as ProjectNode,
      a1: {
        id: "a1",
        type: "analysis",
        name: "t test",
        parentId: "t1",
        analysisType: "compare-two-groups",
        analysisParams: { paired: false },
      } as unknown as ProjectNode,
    },
  };
}

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed++;
  console.log(`ok   ${name}`);
};

check("identical projects produce zero changes", () => {
  const base = makeBase();
  const report = diffProjects(base, JSON.parse(JSON.stringify(base)) as ProjectDiffInput);
  deepStrictEqual(report.summary, { added: 0, removed: 0, modified: 0, unchanged: 3 });
  ok(formatProjectDiffMarkdown(report).includes("No differences found"));
});

check("diffProjects detects added, removed, renamed, cell, param, and note changes", () => {
  const base = makeBase();
  const inc = JSON.parse(JSON.stringify(base)) as ProjectDiffInput;
  // Remove t2
  delete inc.nodes.t2;
  inc.rootOrder = ["t1", "t3"];
  // Add t3
  inc.nodes.t3 = {
    id: "t3",
    type: "table",
    name: "New Plate",
    parentId: null,
    tableType: "column",
    data: { columns: ["Title", "X"], rows: [["1", "9"]] },
  } as unknown as ProjectNode;
  // Modify t1: rename, cell delta, new column, note change
  const t1 = inc.nodes.t1!;
  t1.name = "ELISA v2";
  t1.data!.columns.push("High");
  t1.data!.rows[0] = ["1", "10", "25", "40"];
  t1.data!.rows[1] = ["2", "11", "22", "44"];
  (t1 as unknown as { floatingNotes: unknown[] }).floatingNotes.push({ id: "n2", text: "PI approved" });
  // Modify a1 params
  (inc.nodes.a1 as unknown as { analysisParams: { paired: boolean } }).analysisParams.paired = true;

  const report = diffProjects(base, inc);
  deepStrictEqual(report.summary, { added: 1, removed: 1, modified: 2, unchanged: 0 });
  const t1Diff = report.nodes.find((n) => n.id === "t1")!;
  strictEqual(t1Diff.renamedFrom, "ELISA");
  deepStrictEqual(t1Diff.addedColumns, ["High"]);
  strictEqual(t1Diff.noteChanges, 1);
  ok(t1Diff.cellDiffs!.length >= 3);
  const a1Diff = report.nodes.find((n) => n.id === "a1")!;
  deepStrictEqual(a1Diff.changedKeys, ["analysisParams"]);

  const md = formatProjectDiffMarkdown(report);
  ok(md.includes("ADDED"));
  ok(md.includes("REMOVED"));
  ok(md.includes("MODIFIED"));
  ok(md.includes("renamed from \"ELISA\""));
});

check("applySelectiveMerge applies only accepted nodes without mutating inputs and returns undo snapshot", () => {
  const base = makeBase();
  const inc = JSON.parse(JSON.stringify(base)) as ProjectDiffInput;
  delete inc.nodes.t2;
  inc.rootOrder = ["t1", "t3"];
  inc.nodes.t3 = {
    id: "t3",
    type: "table",
    name: "Accepted Table",
    parentId: null,
    tableType: "column",
    data: { columns: ["Title", "X"], rows: [["1", "9"]] },
  } as unknown as ProjectNode;
  inc.nodes.t1!.data!.rows[0]![2] = "99";

  const res = applySelectiveMerge(base, inc, {
    t1: "accept",
    t2: "reject",
    t3: "accept",
  });
  deepStrictEqual(res.appliedIds.sort(), ["t1", "t3"]);
  deepStrictEqual(res.rejectedIds, ["t2"]);
  // Merged state
  strictEqual(res.merged.nodes.t1!.data!.rows[0]![2], "99");
  ok(res.merged.nodes.t2); // rejected removal stays
  ok(res.merged.nodes.t3); // accepted addition appears
  ok(res.merged.rootOrder.includes("t3"));
  // Inputs untouched + undo snapshot matches base
  strictEqual(base.nodes.t1!.data!.rows[0]![2], "20");
  strictEqual(res.previousSnapshot.nodes.t1!.data!.rows[0]![2], "20");
  strictEqual(res.previousSnapshot.nodes.t3, undefined);
});

check("sweep176 E9: all-reject merge is folder identity; folder changes reported/applied", () => {
  const base = makeBase();
  base.tableFolders = [{ id: "f1", name: "Old", color: "red" } as never];
  const inc = JSON.parse(JSON.stringify(base)) as ProjectDiffInput;
  inc.tableFolders = [
    { id: "f1", name: "Renamed", color: "red" } as never,
    { id: "f2", name: "Empty incoming", color: "blue" } as never,
  ];
  const report = diffProjects(base, inc);
  deepStrictEqual(report.folderChanges, { added: ["f2"], removed: [], modified: ["f1"] });
  const rejected = applySelectiveMerge(base, inc, {});
  deepStrictEqual(rejected.merged.tableFolders, base.tableFolders);
  ok(rejected.rejectedIds.includes(FOLDER_DECISION_ID));
  const accepted = applySelectiveMerge(base, inc, { [FOLDER_DECISION_ID]: "accept" });
  deepStrictEqual(
    accepted.merged.tableFolders?.map((fld) => fld.name).sort(),
    ["Empty incoming", "Renamed"],
  );
  // Folder deletion propagates only on the explicit decision.
  const incDeleted = JSON.parse(JSON.stringify(base)) as ProjectDiffInput;
  incDeleted.tableFolders = [];
  deepStrictEqual(diffProjects(base, incDeleted).folderChanges?.removed, ["f1"]);
  strictEqual(applySelectiveMerge(base, incDeleted, {}).merged.tableFolders?.length, 1);
  strictEqual(
    applySelectiveMerge(base, incDeleted, { [FOLDER_DECISION_ID]: "accept" }).merged.tableFolders?.length,
    0,
  );
});

check("sweep176 E10: frozen maps, panel graph, and kind-mismatched refs scrubbed", () => {
  const base = makeBase();
  const fig = {
    id: "fig1", type: "figure", name: "Fig", parentId: null,
    panels: [
      { graphId: "g1", graph: "missing-graph", label: "A", title: "", row: 0, col: 0, rowSpan: 1, colSpan: 1 },
      { graphId: "a1", label: "B", title: "", row: 0, col: 1, rowSpan: 1, colSpan: 1 },
    ],
    frozenDataByGraph: { g1: { columns: ["Title"], rows: [] }, gone: { columns: ["Title"], rows: [] } },
    frozenResultsByAnalysis: { a1: { stats: [] }, t1: { stats: [] } },
  } as unknown as ProjectNode;
  const graph = {
    id: "g1", type: "graph", name: "G", parentId: "t1", graphType: "mean-error",
    sourceTableIds: ["t2", "a1"],
    graphOptions: { sigAnalysisId: "t1", sigAnalysisIds: ["a1", "t2"] },
    frozenDataByTable: { t2: { columns: ["Title"], rows: [] }, g1: { columns: ["Title"], rows: [] } },
  } as unknown as ProjectNode;
  base.nodes.fig1 = fig;
  base.nodes.g1 = graph;
  base.rootOrder.push("fig1");
  base.childOrder.t1 = ["a1", "g1"];
  const inc = JSON.parse(JSON.stringify(base)) as ProjectDiffInput;
  // Force a merge pass over identical projects: scrub still applies.
  const res = applySelectiveMerge(base, inc, {});
  const mergedFig = res.merged.nodes.fig1 as unknown as {
    panels: { graphId: string; graph?: string }[];
    frozenDataByGraph: Record<string, unknown>;
    frozenResultsByAnalysis: Record<string, unknown>;
  };
  strictEqual(mergedFig.panels.length, 1);
  strictEqual(mergedFig.panels[0]!.graph, undefined);
  deepStrictEqual(Object.keys(mergedFig.frozenDataByGraph), ["g1"]);
  deepStrictEqual(Object.keys(mergedFig.frozenResultsByAnalysis), ["a1"]);
  const mergedGraph = res.merged.nodes.g1 as unknown as {
    sourceTableIds: string[];
    graphOptions: { sigAnalysisId?: string; sigAnalysisIds?: string[] };
    frozenDataByTable: Record<string, unknown>;
  };
  deepStrictEqual(mergedGraph.sourceTableIds, ["t2"]);
  strictEqual(mergedGraph.graphOptions.sigAnalysisId, undefined);
  deepStrictEqual(mergedGraph.graphOptions.sigAnalysisIds, ["a1"]);
  deepStrictEqual(Object.keys(mergedGraph.frozenDataByTable), ["t2"]);
});

console.log(`\n${passed}/${passed} checks passed.`);
