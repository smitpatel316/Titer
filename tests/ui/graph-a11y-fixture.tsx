import * as React from "react";
import { createRoot } from "react-dom/client";
import { GraphView } from "../../src/views/graphs/graph-view";
import { LayoutProvider, useLayout } from "../../src/store/use-layout";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import "../../src/styles.css";

function Harness() {
  const { loadProject, nodes, activeNode, setActiveNode, updateTable } = useProjectStore();
  const { setLayout } = useLayout();
  const loaded = React.useRef(false);

  React.useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    loadProject({
      nodes: {
        t1: {
          id: "t1",
          type: "table",
          name: "Dose Groups",
          tableType: "column",
          parentId: null,
          data: {
            columns: ["Title", "Ctrl", "Treated"],
            rows: [
              ["R1", "10", "14"],
              ["R2", "11", "15"],
              ["R3", "12", "16"],
              ["R4", "13", "17"],
            ],
          },
        },
        g1: {
          id: "g1",
          type: "graph",
          name: "Group Comparison",
          graphType: "individual",
          parentId: "t1",
        },
        t2: {
          id: "t2",
          type: "table",
          name: "Empty Table",
          tableType: "column",
          parentId: null,
          data: {
            columns: ["Title", "Ctrl"],
            rows: [
              ["R1", ""],
              ["R2", ""],
            ],
          },
        },
        g2: {
          id: "g2",
          type: "graph",
          name: "Empty Graph",
          graphType: "individual",
          parentId: "t2",
        },
      },
      rootOrder: ["t1", "t2"],
      childOrder: { t1: ["g1"], g1: [], t2: ["g2"], g2: [] },
      activeNodeId: "g1",
      filePath: null,
    });
    setLayout({ inspector: true, panel: "settings" });
  }, [loadProject, setLayout]);

  const addRow = () => {
    const t = nodes["t1"];
    if (!t?.data) return;
    const rows = [...t.data.rows, ["R5", "14", "18"]];
    updateTable("t1", { ...t.data, rows }, "Add row");
  };

  return (
    <div style={{ width: "100vw", height: "100vh" }} className="flex flex-col">
      <div className="flex gap-2 border-b border-separator px-3 py-1.5">
        <button type="button" onClick={() => setActiveNode("g1")}>
          Show Graph
        </button>
        <button type="button" onClick={() => setActiveNode("g2")}>
          Show Empty Graph
        </button>
        <button type="button" onClick={addRow}>
          Add data row
        </button>
      </div>
      <div className="min-h-0 flex-1">
        {activeNode?.type === "graph" && nodes[activeNode.id] && <GraphView node={activeNode} />}
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <ProjectProvider>
    <LayoutProvider>
      <Harness />
    </LayoutProvider>
  </ProjectProvider>,
);
