// Plane Round 7 lane E fixture: the real FigureView with one filled and
// one EMPTY grid cell (the role=button stop the keyboard walk found), and
// the real TableView of a multiple-variables table whose Group column
// auto-detects categorical (2 levels) — the Variable Types inspector
// section with its levels disclosure. Switchable via the two buttons,
// like graph-and-figure-fixture.tsx.
import { setTauriInvokeHandler } from "./tauri-internals-mock";
import { version } from "../../package.json";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { FigureView } from "../../src/views/figures/figure-view";
import { TableView } from "../../src/views/tables/table-view";
import { LayoutProvider, useLayout } from "../../src/store/use-layout";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import { SearchProvider } from "../../src/store/use-search";
import "../../src/styles.css";

setTauriInvokeHandler((command: string) => {
  if (command === "plugin:app|version") return Promise.resolve(version);
  if (command === "plugin:dialog|message" || command === "dialog_message") return Promise.resolve("Ok");
  if (command.startsWith("dialog_gate_")) return Promise.resolve(undefined);
  return Promise.resolve(undefined);
});

function Harness() {
  const { loadProject, activeNode, setActiveNode } = useProjectStore();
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
        f1: {
          id: "f1",
          type: "figure",
          name: "Summary Figure",
          parentId: null,
          grid: { rows: 1, cols: 2 },
          panels: [
            { kind: "graph", graphId: "g1", title: "", row: 0, col: 0, rowSpan: 1, colSpan: 1, label: "A" },
          ],
        },
        mt1: {
          id: "mt1",
          type: "table",
          name: "Multi",
          tableType: "multiple",
          parentId: null,
          data: {
            columns: ["Title", "Group", "Dose"],
            rows: [
              ["R1", "Ctrl", "1"],
              ["R2", "Ctrl", "2"],
              ["R3", "Drug", "3"],
              ["R4", "Drug", "4"],
            ],
          },
        },
      },
      rootOrder: ["t1", "f1", "mt1"],
      childOrder: { t1: ["g1"], g1: [], f1: [], mt1: [] },
      activeNodeId: "f1",
      filePath: null,
    });
    setLayout({ inspector: true });
  }, [loadProject, setLayout]);

  return (
    <div style={{ width: "100vw", height: "100vh" }} className="flex flex-col">
      <div className="flex gap-2 border-b border-separator px-3 py-1.5">
        <button type="button" onClick={() => setActiveNode("f1")}>
          Show Figure
        </button>
        <button type="button" onClick={() => setActiveNode("mt1")}>
          Show Table
        </button>
      </div>
      <div className="min-h-0 flex-1">
        {activeNode?.type === "figure" && <FigureView node={activeNode} />}
        {activeNode?.id === "mt1" && <TableView node={activeNode} />}
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <ProjectProvider>
    <LayoutProvider>
      <SearchProvider>
        <Harness />
      </SearchProvider>
    </LayoutProvider>
  </ProjectProvider>,
);
