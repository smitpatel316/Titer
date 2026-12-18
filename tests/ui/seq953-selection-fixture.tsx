// Verification fixture for seq 953 (committed with
// tests/ui/seq953-selection.spec.ts). Mounts a column table, its
// individual-values graph, and a second table+graph pair, switchable
// by buttons, so the spec can select rows in one surface and observe
// the reflection in the other (and a stale selection's refusal in the
// wrong table's graph).
import { setTauriInvokeHandler } from "./tauri-internals-mock";
import { version } from "../../package.json";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import { LayoutProvider, useLayout } from "../../src/store/use-layout";
import { SearchProvider } from "../../src/store/use-search";
import { TableView } from "../../src/views/tables/table-view";
import { GraphView } from "../../src/views/graphs/graph-view";
import "../../src/styles.css";

setTauriInvokeHandler((command: string) => {
  if (command === "plugin:app|version") return Promise.resolve(version);
  if (command === "plugin:dialog|message" || command === "dialog_message") return Promise.resolve("Ok");
  if (command.startsWith("dialog_gate_")) return Promise.resolve(undefined);
  return Promise.resolve(undefined);
});

function Fixture() {
  const store = useProjectStore();
  const { setLayout } = useLayout();
  const loaded = React.useRef(false);
  React.useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    store.loadProject({
      nodes: {
        t1: {
          id: "t1",
          type: "table",
          name: "Dose",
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
        g1: { id: "g1", type: "graph", name: "Dose Graph", graphType: "individual", parentId: "t1" },
        t2: {
          id: "t2",
          type: "table",
          name: "Other",
          tableType: "column",
          parentId: null,
          data: {
            columns: ["Title", "Ctrl"],
            rows: [
              ["R1", "20"],
              ["R2", "21"],
            ],
          },
        },
        g2: { id: "g2", type: "graph", name: "Other Graph", graphType: "individual", parentId: "t2" },
      },
      rootOrder: ["t1", "t2"],
      childOrder: { t1: ["g1"], g1: [], t2: ["g2"], g2: [] },
      activeNodeId: "t1",
      filePath: null,
    });
    setLayout({ inspector: true, panel: "settings" });
  }, [store, setLayout]);
  const node = store.nodes[store.activeNodeId ?? ""];
  const show = (id: string) => () => store.setActiveNode(id);
  return (
    <div style={{ height: "100vh", display: "flex", flexDirection: "column" }}>
      <div className="flex gap-2 border-b border-separator px-3 py-1.5">
        <button type="button" onClick={show("t1")}>Show Table</button>
        <button type="button" onClick={show("g1")}>Show Graph</button>
        <button type="button" onClick={show("t2")}>Show Other Table</button>
        <button type="button" onClick={show("g2")}>Show Other Graph</button>
      </div>
      <div className="min-h-0 flex-1">
        {node?.type === "table" && <TableView node={node} />}
        {node?.type === "graph" && <GraphView node={node} />}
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
