import * as React from "react";
import { createRoot } from "react-dom/client";
import { FigureView } from "../../src/views/figures/figure-view";
import { GraphView } from "../../src/views/graphs/graph-view";
import { LayoutProvider, useLayout } from "../../src/store/use-layout";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import "../../src/styles.css";

function Harness() {
  const { loadProject, nodes, activeNode, setActiveNode } = useProjectStore();
  const { setLayout } = useLayout();
  const loaded = React.useRef(false);

  React.useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    const viewParam = new URLSearchParams(window.location.search).get("view");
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
        f1: {
          id: "f1",
          type: "figure",
          name: "Summary Figure",
          parentId: null,
          grid: { rows: 1, cols: 2 },
          panels: [
            { kind: "graph", graphId: "g1", title: "", row: 0, col: 0, rowSpan: 1, colSpan: 1, label: "A" },
            {
              kind: "graph",
              graphId: "g-missing",
              graphName: "Deleted Curve",
              title: "",
              row: 0,
              col: 1,
              rowSpan: 1,
              colSpan: 1,
              label: "B",
            },
          ],
        },
      },
      rootOrder: ["t1", "f1"],
      childOrder: { t1: ["g1"], g1: [], f1: [] },
      activeNodeId: viewParam === "figure" ? "f1" : "g1",
      filePath: null,
    });
    setLayout({ inspector: true });
  }, [loadProject, setLayout]);

  return (
    <div style={{ width: "100vw", height: "100vh" }} className="flex flex-col">
      <div className="flex gap-2 border-b border-separator px-3 py-1.5">
        <button type="button" onClick={() => setActiveNode("g1")}>
          Show Graph
        </button>
        <button type="button" onClick={() => setActiveNode("f1")}>
          Show Figure
        </button>
      </div>
      <div className="min-h-0 flex-1">
        {activeNode?.type === "figure" && <FigureView node={activeNode} />}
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
