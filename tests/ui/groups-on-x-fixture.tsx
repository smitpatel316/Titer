// Seq 950 fixture (simulated, headless mocked bridge — no native app):
// a grouped table's Separated bars graph with group bands on, plus an
// ungrouped column graph as the no-bands control. ?view=bands|plain picks
// the opening graph; the buttons switch live.
import * as React from "react";
import { createRoot } from "react-dom/client";
import { GraphView } from "../../src/views/graphs/graph-view";
import { LayoutProvider, useLayout } from "../../src/store/use-layout";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import { DEFAULT_GRAPH_OPTIONS } from "../../src/store/types";
import "../../src/styles.css";

function Harness() {
  const { loadProject, nodes, activeNode, setActiveNode } = useProjectStore();
  const { setLayout } = useLayout();
  const loaded = React.useRef(false);

  React.useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    const view = new URLSearchParams(window.location.search).get("view");
    loadProject({
      nodes: {
        t1: {
          id: "t1",
          type: "table",
          name: "Dose Groups",
          tableType: "grouped",
          parentId: null,
          data: {
            columns: ["Title", "Drug:Y1", "Drug:Y2", "Placebo:Y1", "Placebo:Y2"],
            rows: [
              ["r1", "1", "2", "3", "4"],
              ["r2", "2", "3", "4", "5"],
              ["r3", "3", "4", "5", "6"],
            ],
            groups: 2,
            replicates: 2,
          },
        },
        g1: {
          id: "g1",
          type: "graph",
          name: "Separated Bars",
          graphType: "grouped-bars",
          parentId: "t1",
          graphOptions: { ...DEFAULT_GRAPH_OPTIONS, groupLayout: "separated", groupBands: true },
        },
        t2: {
          id: "t2",
          type: "table",
          name: "Plain Columns",
          tableType: "column",
          parentId: null,
          data: {
            columns: ["Title", "A", "B"],
            rows: [
              ["r1", "1", "2"],
              ["r2", "2", "3"],
              ["r3", "3", "4"],
            ],
          },
        },
        g2: {
          id: "g2",
          type: "graph",
          name: "Plain Values",
          graphType: "individual",
          parentId: "t2",
        },
      },
      rootOrder: ["t1", "t2"],
      childOrder: { t1: ["g1"], g1: [], t2: ["g2"], g2: [] },
      activeNodeId: view === "plain" ? "g2" : "g1",
      filePath: null,
    });
    setLayout({ inspector: true });
  }, [loadProject, setLayout]);

  return (
    <div style={{ width: "100vw", height: "100vh" }} className="flex flex-col">
      <div className="flex gap-2 border-b border-separator px-3 py-1.5">
        <button type="button" onClick={() => setActiveNode("g1")}>
          Show Bands Graph
        </button>
        <button type="button" onClick={() => setActiveNode("g2")}>
          Show Plain Graph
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
