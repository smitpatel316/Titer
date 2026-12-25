import { expect, test } from "./fixtures";
import {
  applySelectiveMerge,
  diffProjects,
  type ProjectDiffInput,
} from "../../src/lib/project-diff";
import type { ProjectNode } from "../../src/store/types";

test("project diff and selective merge preserve undo snapshot in browser runtime", async () => {
  const base: ProjectDiffInput = {
    rootOrder: ["t1"],
    childOrder: { t1: [] },
    nodes: {
      t1: {
        id: "t1",
        type: "table",
        name: "Base",
        parentId: null,
        tableType: "column",
        data: { columns: ["Title", "A"], rows: [["1", "10"]] },
      } as unknown as ProjectNode,
    },
  };
  const inc: ProjectDiffInput = JSON.parse(JSON.stringify(base)) as ProjectDiffInput;
  inc.nodes.t1!.data!.rows[0]![1] = "42";
  inc.nodes.t2 = {
    id: "t2",
    type: "table",
    name: "Extra",
    parentId: null,
    tableType: "column",
    data: { columns: ["Title", "B"], rows: [["1", "7"]] },
  } as unknown as ProjectNode;

  const report = diffProjects(base, inc);
  expect(report.summary).toEqual({ added: 1, removed: 0, modified: 1, unchanged: 0 });
  const merged = applySelectiveMerge(base, inc, { t1: "accept", t2: "reject" });
  expect(merged.merged.nodes.t1!.data!.rows[0]![1]).toBe("42");
  expect(merged.merged.nodes.t2).toBeUndefined();
  expect(merged.previousSnapshot.nodes.t1!.data!.rows[0]![1]).toBe("10");
});
