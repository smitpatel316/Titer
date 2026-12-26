import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ScriptPreviewPanel } from "../../src/components/script-preview-panel";
import type { ScriptDoc } from "../../src/lib/prism-script";
import { DEFAULT_GRAPH_OPTIONS, type ProjectNode } from "../../src/store/types";

const doc: ScriptDoc = {
  activeNodeId: "t1",
  rootOrder: ["t1"],
  childOrder: { t1: ["g1"] },
  nodes: {
    t1: {
      id: "t1",
      type: "table",
      name: "Plate 1",
      parentId: null,
      tableType: "column",
      data: { columns: ["Title", "Ctrl", "Drug"], rows: [["1", "10", "20"]] },
    },
    g1: {
      id: "g1",
      type: "graph",
      name: "Graph 1",
      parentId: "t1",
      graphType: "mean-error",
      graphOptions: { ...DEFAULT_GRAPH_OPTIONS, title: "Old Title" },
    } as ProjectNode,
  },
};

function Fixture() {
  const [applied, setApplied] = useState("none");
  return (
    <main>
      <ScriptPreviewPanel
        doc={doc}
        onApply={(nextDoc) => {
          setApplied(String(Object.keys(nextDoc.nodes).length));
        }}
      />
      <p id="applied">{applied}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
