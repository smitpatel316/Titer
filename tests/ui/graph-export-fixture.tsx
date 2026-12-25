// Lane F remainder (docs/headless-e2e.md "Still open"): graph export
// formats through the UI save path. Mounts the real GraphView (with its
// Format inspector) on the mocked Tauri bridge — the mock MUST be the
// first import so `isNative` is true and Save… reaches the scripted
// native save dialog + in-memory FS instead of a browser download.
import "./tauri-internals-mock";
import type { TauriMock } from "./tauri-internals-mock";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { GraphView } from "../../src/views/graphs/graph-view";
import { LayoutProvider, useLayout } from "../../src/store/use-layout";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import "../../src/styles.css";

declare global {
  interface Window {
    __TITER_E2E__: TauriMock;
  }
}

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
      },
      rootOrder: ["t1"],
      childOrder: { t1: ["g1"], g1: [] },
      activeNodeId: "g1",
      filePath: null,
    });
    setLayout({ inspector: true });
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
