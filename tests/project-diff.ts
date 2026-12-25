/// <reference types="node" />
// C8-2 Phase 1 regression tests: async project diff & selective node merge.
// Run: node --import tsx tests/project-diff.ts
import { deepStrictEqual, ok, strictEqual } from "node:assert/strict";
import {
  applySelectiveMerge,
  diffProjects,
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

console.log(`\n${passed}/${passed} checks passed.`);
