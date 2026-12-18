// Verification fixture for seq 944 (committed with tests/ui/seq944-formulas.spec.ts).
// Mounts the real TableView with a small XY table so the spec can drive the
// real grid `=` gesture (type an A1 formula into a cell), edit a source
// cell, and watch the formula column follow. The dataset summary line
// renders what readTable hands to graphs and analyses (the numeric columns
// with their values), so "the formula column updates the graph's data" is
// asserted on the same values a graph would plot.
import { setTauriInvokeHandler } from "./tauri-internals-mock";
import { version } from "../../package.json";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import { LayoutProvider } from "../../src/store/use-layout";
import { SearchProvider } from "../../src/store/use-search";
import { TableView } from "../../src/views/tables/table-view";
import { readTable } from "../../src/lib/dataset";
import "../../src/styles.css";

setTauriInvokeHandler((command: string) => {
  if (command === "plugin:app|version") return Promise.resolve(version);
  if (command === "plugin:dialog|message" || command === "dialog_message") return Promise.resolve("Ok");
  return Promise.resolve(undefined);
});

const ROWS: (string | null)[][] = [
  ["r1", "3", "30"],
  ["r2", "4", "40"],
];

function Fixture() {
  const store = useProjectStore();
  const loaded = React.useRef(false);
  React.useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    store.loadProject({
      nodes: {
        table: {
          id: "table",
          type: "table",
          parentId: null,
          name: "Data 1",
          tableType: "xy",
          data: { columns: ["Title", "X", "Y1"], rows: ROWS },
        },
      },
      rootOrder: ["table"],
      childOrder: { table: [] },
      activeNodeId: "table",
      filePath: null,
    });
  }, [store]);
  const node = store.nodes["table"];
  const numeric = node?.data ? readTable(node.data).numeric.map((c) => [c.name, c.values] as const) : [];
  return (
    <div style={{ height: "600px", display: "flex", flexDirection: "column" }}>
      {node ? <TableView node={node} /> : null}
      <div data-testid="seq944-dataset" style={{ flexShrink: 0, padding: "4px 8px" }}>
        {JSON.stringify(numeric)}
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
