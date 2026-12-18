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

// Round 30 lane C fixture: a grouped profile table (groups = polygons, rows
// = radar axes) and a Parts-of-Whole table (data sets = polygons), each with
// a Radar graph. Grouped per-row means by hand: Control [3,5,4,6], Drug
// [7,3,7,5] (see tests/plane30/radar-power.ts).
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
          name: "Profiles",
          tableType: "grouped",
          parentId: null,
          data: {
            columns: ["Title", "Control:Y1", "Control:Y2", "Drug:Y1", "Drug:Y2"],
            rows: [
              ["Speed", "2", "4", "6", "8"],
              ["Strength", "4", "6", "2", "4"],
              ["Endurance", "3", "5", "8", "6"],
              ["Flexibility", "5", "7", "4", "6"],
            ],
            groups: 2,
            replicates: 2,
          },
        },
        g1: {
          id: "g1",
          type: "graph",
          name: "Grouped Radar",
          graphType: "radar",
          parentId: "t1",
        },
        t2: {
          id: "t2",
          type: "table",
          name: "Before After",
          tableType: "parts-of-whole",
          parentId: null,
          data: {
            columns: ["Title", "Pre", "Post"],
            rows: [
              ["A", "1", "4"],
              ["B", "2", "3"],
              ["C", "3", "2"],
              ["D", "4", "1"],
            ],
          },
        },
        g2: {
          id: "g2",
          type: "graph",
          name: "Parts Radar",
          graphType: "radar",
          parentId: "t2",
        },
      },
      rootOrder: ["t1", "t2"],
      childOrder: { t1: ["g1"], g1: [], t2: ["g2"], g2: [] },
      activeNodeId: viewParam === "pow" ? "g2" : "g1",
      filePath: null,
    });
    setLayout({ inspector: true });
  }, [loadProject, setLayout]);

  return (
    <div style={{ width: "100vw", height: "100vh" }} className="flex flex-col">
      <div className="flex gap-2 border-b border-separator px-3 py-1.5">
        <button type="button" onClick={() => setActiveNode("g1")}>
          Show grouped radar
        </button>
        <button type="button" onClick={() => setActiveNode("g2")}>
          Show parts-of-whole radar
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
