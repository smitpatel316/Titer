// Seq 968 + 969 fixture: a table holding alternate-spelling numbers
// ("1 234 567", "1'234.5", "−5.5") so the grid's grouped-numbers
// banner and convert run through the real TableView/Grid, plus
// Edit/Undo/Redo buttons and a dirty readout so undoing back to the
// saved state can be driven end to end.
import { setTauriInvokeHandler } from "./tauri-internals-mock";
import { version } from "../../package.json";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { ProjectProvider, useProjectActions, useProjectStore } from "../../src/store/use-project-store";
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
  const actions = useProjectActions();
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
              ["r1", "1", "1 234 567"],
              ["r2", "2", "1'234.5"],
              ["r3", "3", "\u22125.5"],
              ["r4", "4", "2024 01 15"],
            ],
          },
        },
      },
      rootOrder: ["table"],
      childOrder: { table: [] },
      activeNodeId: "table",
      filePath: null,
    });
    // The clean load is the saved state (seq 968's baseline); the
    // Save button below re-baselines through markSaved.
  }, [store, actions]);
  const node = store.nodes["table"];
  return (
    <div style={{ height: "600px", display: "flex", flexDirection: "column" }}>
      <div>
        <span data-testid="dirty-state">{store.isDirty ? "dirty" : "clean"}</span>
        <button onClick={() => actions.renameNode("table", "Renamed")}>Edit</button>
        <button onClick={() => actions.renameNode("table", "Renamed again")}>Edit2</button>
        <button onClick={() => actions.markProjectSaved(null, actions.get().revision)}>Save</button>
        <button onClick={() => actions.undo()}>Undo</button>
        <button onClick={() => actions.redo()}>Redo</button>
      </div>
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
