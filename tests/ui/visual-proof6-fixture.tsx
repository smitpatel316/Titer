// Plane6 lane C visual-proof probe (disposable): renders the #168 surfaces
// at adversarial shapes — raincloud ties, 100-item slopegraph crowding,
// XY pooled-replicate density, MV chosen-variable density/ridgeline.
import * as React from "react";
import { createRoot } from "react-dom/client";
import { GraphView } from "../../src/views/graphs/graph-view";
import { LayoutProvider, useLayout } from "../../src/store/use-layout";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import { newGraphOptions } from "../../src/views/graphs";
import type { ProjectNode } from "../../src/store/types";
import "../../src/styles.css";

type View = "raincloud" | "raincloud-classic" | "slope100" | "slope8" | "densityxy" | "densitymv" | "ridgelinexy";

function buildFor(view: View): { table: ProjectNode; graph: ProjectNode } {
  const graph = (graphType: ProjectNode["graphType"], extra: Record<string, unknown> = {}) => ({
    id: "g1",
    type: "graph" as const,
    name: "Proof",
    graphType,
    parentId: "t1",
    graphOptions: { ...newGraphOptions(graphType!), ...extra },
  });
  if (view === "raincloud" || view === "raincloud-classic") {
    // Ties: 14 of 20 values identical in "Tied"; a one-value series "One".
    const rows: string[][] = [];
    for (let i = 0; i < 20; i++) rows.push([`r${i + 1}`, i < 14 ? "5" : `${i}`, i === 0 ? "7" : ""]);
    return {
      table: {
        id: "t1", type: "table", name: "Groups", tableType: "column", parentId: null,
        data: { columns: ["Title", "Tied", "One"], rows },
      } as ProjectNode,
      graph: graph("raincloud-plot", view === "raincloud-classic" ? { scatterStyle: "classic" } : {}) as ProjectNode,
    };
  }
  if (view === "slope100" || view === "slope8") {
    const n = view === "slope100" ? 100 : 8;
    const rows = Array.from({ length: n }, (_, i) => {
      const before = 10 + (i % 7); // tightly clustered endpoints: worst crowding
      return [`item${i + 1}`, `${before}`, `${before + ((i * 3) % 5)}`];
    });
    return {
      table: {
        id: "t1", type: "table", name: "Conditions", tableType: "column", parentId: null,
        data: { columns: ["Title", "Before", "After"], rows },
      } as ProjectNode,
      graph: graph("slopegraph") as ProjectNode,
    };
  }
  if (view === "densityxy" || view === "ridgelinexy") {
    // XY with grouped-metadata replicates: A:Y1 clusters near 0, A:Y2 near 10.
    // Pooled truth = bimodal A. B is a plain single set.
    const rows: string[][] = [];
    for (let i = 0; i < 12; i++) {
      const y1 = (i % 4) * 0.4;
      const y2 = 10 + (i % 4) * 0.4;
      rows.push(["", `${i + 1}`, `${y1}`, `${y2}`, `${2 + (i % 5)}`]);
    }
    return {
      table: {
        id: "t1", type: "table", name: "XY", tableType: "xy", parentId: null,
        data: { columns: ["Title", "X", "A:Y1", "A:Y2", "B"], groups: 2, replicates: 2, rows },
      } as unknown as ProjectNode,
      graph: graph(view === "densityxy" ? "density-plot" : "ridgeline-plot") as ProjectNode,
    };
  }
  // densitymv: Dose decoy variable, Resp chosen; Note is categorical text.
  const rows = Array.from({ length: 14 }, (_, i) => [`s${i + 1}`, `${i + 1}`, `${1 + (i % 6) * 0.7}`, i % 2 ? "x" : "y"]);
  return {
    table: {
      id: "t1", type: "table", name: "MV", tableType: "multiple", parentId: null,
      data: { columns: ["Title", "Dose", "Resp", "Note"], rows },
    } as ProjectNode,
    graph: graph("density-plot", { xVariable: "Resp" }) as ProjectNode,
  };
}

function Harness() {
  const { loadProject, activeNode } = useProjectStore();
  const { setLayout } = useLayout();
  const loaded = React.useRef(false);
  React.useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    const view = (new URLSearchParams(window.location.search).get("view") ?? "raincloud") as View;
    const { table, graph } = buildFor(view);
    loadProject({
      nodes: { t1: table, g1: graph },
      rootOrder: ["t1"],
      childOrder: { t1: ["g1"] },
      activeNodeId: "g1",
      filePath: null,
    });
    setLayout({ inspector: false });
  }, [loadProject, setLayout]);
  return (
    <div style={{ width: "100vw", height: "100vh" }} className="flex flex-col">
      <div className="min-h-0 flex-1">{activeNode?.type === "graph" && <GraphView node={activeNode} />}</div>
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
