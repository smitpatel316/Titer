// Navigator/zoom fixture (Plane Round 2 lane B): the real ProjectSidebar
// beside the real GraphView/FigureView for the active sheet, seeded with
// two column tables, one XY table, a graph on the first, and an empty
// figure — enough for search chips, source tooltips, hover previews,
// keyboard zoom, and drag-a-table-onto-a-graph.
import React from "react";
import { createRoot } from "react-dom/client";
import { ProjectSidebar } from "../../src/components/project-sidebar";
import { GraphView } from "../../src/views/graphs/graph-view";
import { FigureView } from "../../src/views/figures/figure-view";
import { LayoutProvider } from "../../src/store/use-layout";
import { SearchProvider } from "../../src/store/use-search";
import { ProjectProvider, useProjectActions, useProjectStore } from "../../src/store/use-project-store";
import type { ProjectNode } from "../../src/store/types";
import "../../src/styles.css";

function tableNode(id: string, name: string, tableType: string): ProjectNode {
  return {
    id,
    type: "table",
    name,
    tableType: tableType as ProjectNode["tableType"],
    parentId: null,
    data: {
      columns: ["Title", "A", "B"],
      rows: [
        ["R1", "1", "4"],
        ["R2", "2", "5"],
        ["R3", "3", "6"],
        ["R4", "4", "7"],
      ],
    },
  } as ProjectNode;
}

function Seed() {
  const { loadProject } = useProjectStore();
  const { createGraph, setActiveNode } = useProjectActions();
  const seeded = React.useRef(false);
  React.useEffect(() => {
    if (seeded.current) return;
    seeded.current = true;
    const figure: ProjectNode = {
      id: "fig1",
      type: "figure",
      name: "Figure 1",
      parentId: null,
      panels: [],
      grid: { rows: 1, cols: 1 },
    } as unknown as ProjectNode;
    loadProject({
      nodes: {
        t1: tableNode("t1", "Alpha Data", "column"),
        t2: tableNode("t2", "Beta Data", "column"),
        t3: tableNode("t3", "Gamma XY", "xy"),
        fig1: figure,
      },
      rootOrder: ["t1", "t2", "t3", "fig1"],
      childOrder: { t1: [], t2: [], t3: [], fig1: [] },
      activeNodeId: "t1",
      filePath: null,
    });
    const gid = createGraph("t1", "individual");
    setActiveNode(gid);
  }, [loadProject, createGraph, setActiveNode]);
  return null;
}

function Main() {
  const { activeNode } = useProjectStore();
  if (activeNode?.type === "graph") return <GraphView node={activeNode} />;
  if (activeNode?.type === "figure") return <FigureView node={activeNode} />;
  return <div data-testid="blank-pane">Select a graph</div>;
}

function App() {
  return (
    <ProjectProvider>
      <LayoutProvider>
        <SearchProvider>
        <Seed />
        <div style={{ width: "100vw", height: "100vh" }} className="flex h-full">
          <div style={{ width: 280 }} className="shrink-0 border-r border-separator">
            <ProjectSidebar />
          </div>
          <main className="flex min-w-0 flex-1 flex-col">
            <Main />
          </main>
        </div>
        </SearchProvider>
      </LayoutProvider>
    </ProjectProvider>
  );
}

createRoot(document.getElementById("root")!).render(<App />);
