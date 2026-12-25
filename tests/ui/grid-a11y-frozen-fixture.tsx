// Verification fixture for seq 687 (committed with the frozen test in
// tests/ui/grid-a11y.spec.ts). Same table as grid-a11y-fixture.tsx, but
// with the Title column frozen, so the grid renders the frozen pane
// alongside the main pane and the gutter — the configuration where each
// data row used to claim its aria-rowindex three times.
import { setTauriInvokeHandler } from "./tauri-internals-mock";
// Seq 700: derive the mocked app version from package.json so the
// fixture cannot drift from the release it verifies.
import pkg from "../../package.json" with { type: "json" };
const version = pkg.version;
import * as React from "react";
import { createRoot } from "react-dom/client";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import { LayoutProvider } from "../../src/store/use-layout";
import { SearchProvider } from "../../src/store/use-search";
import { TableView } from "../../src/views/tables/table-view";
import "../../src/styles.css";

setTauriInvokeHandler((command: string) => {
  if (command === "plugin:app|version") return Promise.resolve(version);
  if (command === "plugin:dialog|message" || command === "dialog_message") return Promise.resolve("Ok");
  if (command.startsWith("dialog_gate_")) return Promise.resolve(undefined);
  return Promise.resolve(undefined);
});

const ROWS: (string | null)[][] = Array.from({ length: 200 }, (_, r) => ["", `${r + 1}`, `${(r + 1) * 10}`]);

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
          data: { columns: ["Title", "X", "Y1"], rows: ROWS, freezeTitle: true },
        },
      },
      rootOrder: ["table"],
      childOrder: { table: [] },
      activeNodeId: "table",
      filePath: null,
    });
  }, [store]);
  const node = store.nodes["table"];
  return (
    <div style={{ height: "600px", display: "flex", flexDirection: "column" }}>
      {node ? <TableView node={node} /> : null}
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
