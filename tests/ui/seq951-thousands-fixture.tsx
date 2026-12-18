// Seq 951 (#12 remainder) fixture: an XY table whose Y column holds
// Excel-thousands text ("10,000", "1,234.5"), so the grid's
// thousands-separator banner and its one-click convert can be driven
// through the real TableView/Grid.
import { setTauriInvokeHandler } from "./tauri-internals-mock";
import { version } from "../../package.json";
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
          name: "Pasted",
          tableType: "xy",
          data: {
            columns: ["Title", "X", "Y1"],
            rows: [
              ["r1", "1", "10,000"],
              ["r2", "2", "1,234.5"],
              ["r3", "3", "42"],
            ],
          },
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
