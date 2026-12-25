// Seq 966/967 fixture (simulated, headless mocked bridge): one sheet per
// ?view= — xy | grouped | frozen | integer tables for the Excel-style keyboard
// paths, a graph with drawing/text objects and a 2x2 figure with one
// panel for the Shift-constrain / Escape-cancel drag paths. The undo
// depth probe lets the spec pin "no undo step recorded" directly.
import { setTauriInvokeHandler } from "./tauri-internals-mock";
import { version } from "../../package.json";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import { LayoutProvider, useLayout } from "../../src/store/use-layout";
import { SearchProvider } from "../../src/store/use-search";
import { TableView } from "../../src/views/tables/table-view";
import { GraphView } from "../../src/views/graphs/graph-view";
import { FigureView } from "../../src/views/figures/figure-view";
import "../../src/styles.css";

setTauriInvokeHandler((command: string) => {
  if (command === "plugin:app|version") return Promise.resolve(version);
  if (command === "plugin:dialog|message" || command === "dialog_message") return Promise.resolve("Ok");
  if (command.startsWith("dialog_gate_")) return Promise.resolve(undefined);
  return Promise.resolve(undefined);
});

const view = new URLSearchParams(window.location.search).get("view") ?? "xy";

function Fixture() {
  const store = useProjectStore();
  const { setLayout } = useLayout();
  const loaded = React.useRef(false);
  React.useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    const xyData = {
      columns: ["Title", "X", "Y1", "Y2"],
      rows: [
        ["r1", "1", "10", "100"],
        ["r2", "2", "20", "200"],
        ["r3", "3", "30", "300"],
        ["r4", "4", "40", "400"],
      ],
    };
    store.loadProject({
      nodes: {
        table: {
          id: "table",
          type: "table",
          parentId: null,
          name: view === "grouped" ? "Grouped" : "Data 1",
          tableType: view === "grouped" ? "grouped" : "xy",
          ...(view === "frozen" ? { frozen: true } : {}),
          data:
            view === "grouped"
              ? {
                  columns: ["Title", "Drug:Y1", "Drug:Y2", "Placebo:Y1", "Placebo:Y2"],
                  rows: [
                    ["r1", "1", "2", "3", "4"],
                    ["r2", "5", "6", "7", "8"],
                    ["r3", "9", "10", "11", "12"],
                  ],
                  groups: 2,
                  replicates: 2,
                }
              : view === "integer"
                ? // Sweep 170: Y1 takes integers only, so a Tab commit
                  // mid-run can be refused with the editor staying open.
                  { ...xyData, integerColumns: { Y1: true } }
                : xyData,
        },
        g1: {
          id: "g1",
          type: "graph",
          name: "Group Comparison",
          graphType: "individual",
          parentId: "table",
          // Only on the graph sheet: inside a figure panel the drawing
          // layer would own the pointer and the panel drag never starts.
          ...(view === "graph"
            ? {
                drawingObjects: [
                  { id: "o1", kind: "text", x: 40, y: 40, width: 160, height: 40, text: "Hello", fontSize: 14 },
                  {
                    id: "o2",
                    kind: "rect",
                    x: 280,
                    y: 40,
                    width: 120,
                    height: 80,
                    color: "#000000",
                    fill: "none",
                    strokeWidth: 1.5,
                  },
                ],
              }
            : {}),
        },
        f1: {
          id: "f1",
          type: "figure",
          name: "Summary Figure",
          parentId: null,
          grid: { rows: 2, cols: 2 },
          panels: [{ kind: "graph", graphId: "g1", title: "", row: 0, col: 0, rowSpan: 1, colSpan: 1, label: "A" }],
        },
      },
      rootOrder: ["table", "f1"],
      childOrder: { table: ["g1"], g1: [], f1: [] },
      activeNodeId: view === "graph" ? "g1" : view === "figure" ? "f1" : "table",
      filePath: null,
    });
    setLayout({ inspector: false });
  }, [store, setLayout]);
  const node = store.nodes[view === "graph" ? "g1" : view === "figure" ? "f1" : "table"];
  return (
    <div style={{ height: "100vh", display: "flex", flexDirection: "column" }}>
      <div data-testid="undo-depth">{store.undoName ?? ""}</div>
      <div className="min-h-0 flex-1">
        {node && view === "graph" ? (
          <GraphView node={node} />
        ) : node && view === "figure" ? (
          <FigureView node={node} />
        ) : node ? (
          <TableView node={node} />
        ) : null}
      </div>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <ProjectProvider>
    <LayoutProvider>
      <SearchProvider>
        <Fixture />
      </SearchProvider>
    </LayoutProvider>
  </ProjectProvider>,
);
