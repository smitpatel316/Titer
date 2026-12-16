// Plane5 lane B visual fixture: an ln-scale XY scatter whose two graph
// alerts both fire (error bars on with no error values; points above the
// typed yMax), so the stacked-notes fix and the 3-significant-figure ln
// tick labels can be seen rendered, not just structurally pinned.
import * as React from "react";
import { createRoot } from "react-dom/client";
import { GraphView } from "../../src/views/graphs/graph-view";
import { LayoutProvider, useLayout } from "../../src/store/use-layout";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import { newGraphOptions } from "../../src/views/graphs";
import "../../src/styles.css";

function Harness() {
  const { loadProject, activeNode } = useProjectStore();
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
          name: "Growth",
          tableType: "xy",
          parentId: null,
          data: {
            columns: ["Title", "X", "Y"],
            rows: [
              ["", "1", "2.7"],
              ["", "2", "7.4"],
              ["", "3", "20"],
              ["", "4", "55"],
              ["", "5", "150"],
              ["", "6", "400"],
              ["", "7", "1100"],
              ["", "8", "2981"],
            ],
          },
        },
        g1: {
          id: "g1",
          type: "graph",
          name: "Ln growth",
          graphType: "xy-scatter",
          parentId: "t1",
          graphOptions: { ...newGraphOptions("xy-scatter"), yScale: "ln", error: "sd", yMax: 100 },
        },
      },
      rootOrder: ["t1"],
      childOrder: { t1: ["g1"] },
      activeNodeId: "g1",
      filePath: null,
    });
    setLayout({ inspector: false });
  }, [loadProject, setLayout]);

  return (
    <div style={{ width: "100vw", height: "100vh" }} className="flex flex-col">
      <div className="min-h-0 flex-1">
        {activeNode?.type === "graph" && <GraphView node={activeNode} />}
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
