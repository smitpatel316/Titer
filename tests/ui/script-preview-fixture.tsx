import { previewScriptExecution } from "../../src/lib/script-preview";
import type { ScriptDoc } from "../../src/lib/prism-script";
import type { ProjectNode } from "../../src/store/types";

const doc: ScriptDoc = {
  activeNodeId: "t1",
  rootOrder: ["t1"],
  childOrder: { t1: [] },
  nodes: {
    t1: {
      id: "t1",
      type: "table",
      name: "Data",
      parentId: null,
      tableType: "column",
      data: { columns: ["Title", "A"], rows: [["1", "5"]] },
    } as unknown as ProjectNode,
  },
};

const before = JSON.stringify(doc);
const valid = previewScriptExecution(doc, "GoTo D 1\nDuplicateDataTable");
const invalid = previewScriptExecution(doc, "GoTo D 1\nNoSuchCmd");
document.getElementById("result")!.textContent = JSON.stringify({
  liveUnchanged: JSON.stringify(doc) === before,
  validOk: valid.ok,
  createdCount: valid.created.length,
  invalidOk: invalid.ok,
  invalidLine: invalid.errorLine,
});
