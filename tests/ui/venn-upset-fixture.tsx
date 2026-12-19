import * as React from "react";
import { createRoot } from "react-dom/client";
import { GraphView } from "../../src/views/graphs/graph-view";
import { loadPlotly } from "../../src/views/graphs/plotly";
import { LayoutProvider, useLayout } from "../../src/store/use-layout";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import "../../src/styles.css";

// Sweep 140: expose Plotly so the spec's toImage export leg
// runs unconditionally instead of skipping on a missing global.
void loadPlotly().then((p) => {
  (window as unknown as { Plotly?: unknown }).Plotly = p;
});

// Seq 939 fixture: a grouped membership table (each group a set, each row an
// element; 1 = in the set) with a Venn and an UpSet graph on it.
// Counts: Alpha=5, Beta=4, Gamma=3; regions Alpha-only 3, others 1 each.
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
          name: "Membership",
          tableType: "grouped",
          parentId: null,
          data: {
            columns: ["Title", "Alpha:Y1", "Beta:Y1", "Gamma:Y1"],
            rows: [
              ["r1", "1", "0", "0"],
              ["r2", "1", "0", "0"],
              ["r3", "1", "1", "0"],
              ["r4", "0", "1", "0"],
              ["r5", "0", "1", "1"],
              ["r6", "0", "0", "1"],
              ["r7", "1", "1", "1"],
              ["r8", "0", "0", "0"],
              ["r9", "1", "0", "0"],
            ],
            groups: 3,
            replicates: 1,
          },
        },
        g1: {
          id: "g1",
          type: "graph",
          name: "Sets Venn",
          graphType: "venn",
          parentId: "t1",
        },
        g2: {
          id: "g2",
          type: "graph",
          name: "Sets UpSet",
          graphType: "upset",
          parentId: "t1",
        },
      },
      rootOrder: ["t1"],
      childOrder: { t1: ["g1", "g2"], g1: [], g2: [] },
      activeNodeId: viewParam === "upset" ? "g2" : "g1",
      filePath: null,
    });
    setLayout({ inspector: true });
  }, [loadProject, setLayout]);

  return (
    <div style={{ width: "100vw", height: "100vh" }} className="flex flex-col">
      <div className="flex gap-2 border-b border-separator px-3 py-1.5">
        <button type="button" onClick={() => setActiveNode("g1")}>
          Show Venn
        </button>
        <button type="button" onClick={() => setActiveNode("g2")}>
          Show UpSet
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
