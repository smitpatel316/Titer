import { parseProjectFile, serializeProjectFile } from "../../src/lib/project-file";
import { DEFAULT_GRAPH_OPTIONS } from "../../src/store/types";

const raw = serializeProjectFile({
  activeNodeId: "t1",
  rootOrder: ["t1"],
  childOrder: { t1: ["g1"] },
  nodes: {
    t1: {
      id: "t1",
      type: "table",
      name: "Pharmacology Demo",
      parentId: null,
      tableType: "xy",
      data: { columns: ["Title", "Log[M]", "Resp"], rows: [["1", "-8", "10"], ["2", "-7", "50"], ["3", "-6", "90"]] },
    },
    g1: {
      id: "g1",
      type: "graph",
      name: "Curve",
      parentId: "t1",
      graphType: "xy-scatter",
      graphOptions: { ...DEFAULT_GRAPH_OPTIONS, title: "Demo Curve" },
    },
  },
});
const parsed = parseProjectFile(JSON.parse(raw));
document.getElementById("result")!.textContent = JSON.stringify({
  ok: !("error" in parsed) && Object.keys(parsed.project.nodes).length === 2,
  tables: "error" in parsed ? 0 : Object.values(parsed.project.nodes).filter((n) => n.type === "table").length,
});
