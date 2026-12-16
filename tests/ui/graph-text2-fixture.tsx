// Lane E fixture (seq 355): a graph with its legend shown, so a legend
// entry can be pressed twice and renamed in place. Mirrors the
// graph-and-figure fixture's harness; the graph carries showLegend.
import * as React from "react";
import { createRoot } from "react-dom/client";
import { GraphView } from "../../src/views/graphs/graph-view";
import { LayoutProvider } from "../../src/store/use-layout";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import { DEFAULT_GRAPH_OPTIONS } from "../../src/store/types";
import "../../src/styles.css";

function Harness() {
  const { loadProject, nodes, activeNode } = useProjectStore();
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
          graphOptions: { ...DEFAULT_GRAPH_OPTIONS, showLegend: true },
        },
      },
      rootOrder: ["t1"],
      childOrder: { t1: ["g1"], g1: [] },
      activeNodeId: "g1",
      filePath: null,
    });
  }, [loadProject]);

  return (
    <div style={{ width: "100vw", height: "100vh" }} className="flex flex-col">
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
