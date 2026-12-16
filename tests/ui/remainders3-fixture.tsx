// Lane H (plane3) UI fixture: a Multiple Variables table with a bound
// analysis and a cumulative-incidence graph, plus a figure holding a
// live-results panel for that analysis. Mirrors the
// graph-and-figure fixture's seeding pattern.
import * as React from "react";
import { createRoot } from "react-dom/client";
import { FigureView } from "../../src/views/figures/figure-view";
import { GraphView } from "../../src/views/graphs/graph-view";
import { LayoutProvider, useLayout } from "../../src/store/use-layout";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import "../../src/styles.css";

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
          name: "Subjects",
          tableType: "multiple",
          parentId: null,
          data: {
            columns: ["Title", "Time", "Outcome", "Arm"],
            rows: [
              ["s1", "1", "1", "A"],
              ["s2", "2", "2", "A"],
              ["s3", "3", "1", "A"],
              ["s4", "4", "0", "A"],
              ["s5", "5", "2", "A"],
              ["s6", "6", "1", "A"],
              ["s7", "7", "0", "A"],
              ["s8", "8", "0", "A"],
              ["s9", "1", "2", "B"],
              ["s10", "2", "1", "B"],
              ["s11", "5", "1", "B"],
            ],
          },
        },
        a1: {
          id: "a1",
          type: "analysis",
          name: "Welch's t test",
          parentId: "t1",
          analysisType: "compare-two-groups",
          cachedResult: {
            testType: "compare-two-groups",
            stats: [
              { label: "Mean difference", value: 1.5 },
              { label: "P value", value: 0.031, p: true },
            ],
            groups: [],
            notes: "fixture",
          },
        },
        g1: {
          id: "g1",
          type: "graph",
          name: "Cumulative incidence",
          graphType: "competing-risks-cif",
          parentId: "t1",
        },
        f1: {
          id: "f1",
          type: "figure",
          name: "Results Figure",
          parentId: null,
          grid: { rows: 1, cols: 1 },
          panels: [
            {
              kind: "results",
              graphId: "",
              analysisId: "a1",
              analysisName: "Welch's t test",
              title: "",
              row: 0,
              col: 0,
              rowSpan: 1,
              colSpan: 1,
              label: "A",
            },
          ],
        },
      },
      rootOrder: ["t1", "f1"],
      childOrder: { t1: ["a1", "g1"], g1: [], a1: [], f1: [] },
      activeNodeId: viewParam === "figure" ? "f1" : "g1",
      filePath: null,
    });
    setLayout({ inspector: true });
  }, [loadProject, setLayout]);

  return (
    <div style={{ width: "100vw", height: "100vh" }} className="flex flex-col">
      <div className="flex gap-2 border-b border-separator px-3 py-1.5">
        <button type="button" onClick={() => setActiveNode("g1")}>
          Show Graph
        </button>
        <button type="button" onClick={() => setActiveNode("f1")}>
          Show Figure
        </button>
      </div>
      <div className="min-h-0 flex-1">
        {activeNode?.type === "figure" && <FigureView node={activeNode} />}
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
