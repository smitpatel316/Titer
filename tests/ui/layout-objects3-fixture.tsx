import * as React from "react";
import { createRoot } from "react-dom/client";
import { GraphView } from "../../src/views/graphs/graph-view";
import { LayoutProvider, useLayout } from "../../src/store/use-layout";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import "../../src/styles.css";

function Harness() {
  const { loadProject, nodes } = useProjectStore();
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
          drawingObjects: [
            { id: "o1", kind: "text", x: 40, y: 40, width: 160, height: 40, text: "Hello", fontSize: 14 },
            { id: "o2", kind: "rect", x: 280, y: 40, width: 120, height: 80, color: "#000000", fill: "none", strokeWidth: 1.5 },
          ],
        },
      },
      rootOrder: ["t1"],
      childOrder: { t1: ["g1"], g1: [] },
      activeNodeId: "g1",
      filePath: null,
    });
    setLayout({ inspector: false });
  }, [loadProject, setLayout]);

  return (
    <div style={{ width: "100vw", height: "100vh" }} className="flex flex-col">
      <div className="min-h-0 flex-1">{nodes.g1 && <GraphView node={nodes.g1} />}</div>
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
