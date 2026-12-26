import { refreshLinkedWorkbookSheets } from "../../src/lib/linked-sheet-refresh";
import type { ProjectNode } from "../../src/store/types";

const nodes: Record<string, ProjectNode> = {
  t1: { id: "t1", type: "table", name: "Sheet 1", parentId: null, tableType: "column", data: { columns: ["Title", "V"], rows: [["1", "10"]] } },
  t2: { id: "t2", type: "table", name: "Sheet 2", parentId: null, tableType: "column", data: { columns: ["Title", "V"], rows: [["1", "20"]] } },
};
const res = refreshLinkedWorkbookSheets(
  nodes,
  [
    { nodeId: "t1", sourcePath: "/x.xlsx", sheetName: "S1" },
    { nodeId: "t2", sourcePath: "/x.xlsx", sheetName: "S2" },
  ],
  {
    S1: { columns: ["Title", "V"], rows: [["1", "10"]] },
    S2: { columns: ["Title", "V"], rows: [["1", "42"]] },
  },
);
document.getElementById("result")!.textContent = JSON.stringify({
  updatedCount: res.updatedCount,
  unchangedCount: res.unchangedCount,
  preservedT1: res.nodes.t1 === nodes.t1,
});
