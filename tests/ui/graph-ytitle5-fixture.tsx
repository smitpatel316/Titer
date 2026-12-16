// Plane5 lane B visual fixture: a relocated Y title at an extreme
// (location 0 rotated −90°, or location 1 turned horizontal — the two
// cases the frame visual proof saw clipped off the sheet).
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
    const params = new URLSearchParams(window.location.search);
    const high = params.get("loc") === "1";
    loadProject({
      nodes: {
        t1: {
          id: "t1",
          type: "table",
          name: "Groups",
          tableType: "column",
          parentId: null,
          data: {
            columns: ["Title", "Ctrl", "Treated", "Wide"],
            rows: [
              ["R1", "9", "18", "2"],
              ["R2", "10", "19", "3"],
              ["R3", "10.5", "20", "3.2"],
              ["R4", "11", "21", "12"],
              ["R5", "10", "20.5", "13"],
              ["R6", "9.5", "19.5", "12.5"],
            ],
          },
        },
        g1: {
          id: "g1",
          type: "graph",
          name: "Y Title Extreme",
          graphType: "individual",
          parentId: "t1",
          graphOptions: {
            ...newGraphOptions("individual"),
            yLabel: "My Y Axis Title",
            yTitleLocation: high ? 1 : 0,
            yTitleRotation: high ? 0 : -90,
          },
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
