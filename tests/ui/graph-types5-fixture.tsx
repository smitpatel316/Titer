// Plane5 lane B visual fixture (main-branch types): a raincloud graph and
// a slopegraph over the same synthetic table shape, selected by ?view=.
import * as React from "react";
import { createRoot } from "react-dom/client";
import { GraphView } from "../../src/views/graphs/graph-view";
import { LayoutProvider, useLayout } from "../../src/store/use-layout";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import { newGraphOptions } from "../../src/views/graphs";
import "../../src/styles.css";

const ROWS: string[][] = [
  ["alpha", "10", "14"],
  ["beta", "12", "9"],
  ["gamma", "7", "11"],
  ["delta", "15", "18"],
  ["epsilon", "9", "8"],
  ["zeta", "11", "13"],
  ["eta", "13", "10"],
  ["theta", "8", "12"],
];

function Harness() {
  const { loadProject, activeNode, setActiveNode } = useProjectStore();
  const { setLayout } = useLayout();
  const loaded = React.useRef(false);

  React.useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    const view = new URLSearchParams(window.location.search).get("view");
    const table = (id: string, name: string, cols: string[], rows: string[][]) => ({
      id,
      type: "table" as const,
      name,
      tableType: "column" as const,
      parentId: null,
      data: { columns: ["Title", ...cols], rows },
    });
    const slope = view === "slopegraph";
    const t = slope
      ? table("t1", "Conditions", ["Before", "After"], ROWS)
      : table(
          "t1",
          "Groups",
          ["Ctrl", "Treated"],
          ROWS.map((r) => [r[0], r[1], r[2]]),
        );
    const g = {
      id: "g1",
      type: "graph" as const,
      name: slope ? "Slopegraph" : "Raincloud",
      graphType: slope ? ("slopegraph" as const) : ("raincloud-plot" as const),
      parentId: "t1",
      graphOptions: newGraphOptions(slope ? "slopegraph" : "raincloud-plot"),
    };
    loadProject({
      nodes: { t1: t, g1: g },
      rootOrder: ["t1"],
      childOrder: { t1: ["g1"] },
      activeNodeId: "g1",
      filePath: null,
    });
    setLayout({ inspector: false });
    void setActiveNode;
  }, [loadProject, setLayout, setActiveNode]);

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
