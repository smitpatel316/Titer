// Seq 947 headless fixture: the real GraphView (with its Format panel)
// over a two-group column table, driven through the mocked-bridge
// Playwright harness. The graph's reference lines are mirrored onto
// `window.__seq947RefLines` each render so the spec can assert what the
// Format panel stored, beside what Plotly drew.
import * as React from "react";
import { createRoot } from "react-dom/client";
import { GraphView } from "../../src/views/graphs/graph-view";
import { LayoutProvider, useLayout } from "../../src/store/use-layout";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import type { RefLine } from "../../src/store/types";
import "../../src/styles.css";

declare global {
  interface Window {
    __seq947RefLines?: RefLine[];
  }
}

function Harness() {
  const { loadProject, nodes, activeNode } = useProjectStore();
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
            columns: ["Title", "Sham", "Drug"],
            rows: [
              ["R1", "10", "20"],
              ["R2", "11", "22"],
              ["R3", "12", "24"],
              ["R4", "13", "26"],
              ["R5", "14", "28"],
            ],
          },
        },
        g1: {
          id: "g1",
          type: "graph",
          name: "Dose Graph",
          graphType: "individual",
          parentId: "t1",
        },
      },
      rootOrder: ["t1"],
      childOrder: { t1: ["g1"], g1: [] },
      activeNodeId: "g1",
      filePath: null,
    });
    setLayout({ inspector: true, panel: "settings" });
  }, [loadProject, setLayout]);

  React.useEffect(() => {
    window.__seq947RefLines = nodes["g1"]?.graphOptions?.refLines;
  }, [nodes]);

  return (
    <div style={{ width: "100vw", height: "100vh" }} className="flex flex-col">
      <div className="min-h-0 flex-1">{activeNode?.type === "graph" && nodes[activeNode.id] && <GraphView node={activeNode} />}</div>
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
