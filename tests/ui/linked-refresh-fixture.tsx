// The Tauri mock MUST load first (see tauri-internals-mock.ts).
import { setTauriInvokeHandler } from "./tauri-internals-mock";
import { useState } from "react";
import { createRoot } from "react-dom/client";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import { LayoutProvider } from "../../src/store/use-layout";
import { SearchProvider } from "../../src/store/use-search";
import { TableView } from "../../src/views/tables/table-view";

type Pending = { label: string; finish: () => void };
let reportPending: (pending: Pending | null) => void;

// The linked source's new contents: a single cell, "2" — the link covers
// exactly one cell (row 0, col 1), so the source file holds one value.
// The A value moves from 1 (Alpha) / 9 (Beta) to 2. A refresh that lands
// in the wrong tab shows up at once.
const SOURCE_TEXT = "2\n";

setTauriInvokeHandler((command: string) => {
  if (command === "read_data_text") {
    return new Promise<string>((resolve) => {
      reportPending({ label: "Reading linked source", finish: () => resolve(SOURCE_TEXT) });
    });
  }
  if (command === "plugin:dialog|message" || command === "dialog_message") return Promise.resolve("Ok");
  if (command.startsWith("dialog_gate_")) return Promise.resolve(undefined);
  if (command === "plugin:app|version") return Promise.resolve("2.0.30");
  return Promise.reject(new Error(`Unexpected native command: ${command}`));
});

const tableNode = (value: string) => ({
  id: "table",
  type: "table" as const,
  parentId: null,
  name: "Data",
  tableType: "column" as const,
  data: {
    columns: ["Title", "A"],
    rows: [["one", value]],
    linkedPaste: {
      sourcePath: "/example/source.csv",
      sourceName: "source.csv",
      kind: "csv" as const,
      row: 0,
      col: 1,
      rows: 1,
      cols: 1,
      autoUpdate: true,
    },
  },
});

const project = (name: string, value: string) => ({
  nodes: { table: tableNode(value) },
  rootOrder: ["table"],
  childOrder: { table: [] },
  activeNodeId: "table",
  projectName: name,
  filePath: `/example/${name}.hlx`,
  edited: true,
});

function RefreshFixture() {
  const store = useProjectStore();
  const [pending, setPending] = useState<Pending | null>(null);
  reportPending = setPending;

  const setup = () => {
    const alpha = store.activeTabId;
    store.loadProject(project("Alpha", "1"));
    const beta = store.openTab();
    store.loadProjectIntoTab(beta, project("Beta", "9"));
    store.activateTab(alpha);
  };

  const node = store.nodes["table"];
  const value = (node?.data?.rows?.[0]?.[1] as string | null) ?? "?";

  return (
    <>
      <button onClick={setup}>Set up projects</button>
      {store.tabs.map((tab) => (
        <button key={tab.id} onClick={() => store.activateTab(tab.id)}>
          Open {tab.title}
        </button>
      ))}
      <p>
        {store.projectName} value: {value}
      </p>
      <button
        onClick={() => window.dispatchEvent(new CustomEvent("titer:edit", { detail: "refresh-link" }))}
      >
        Refresh via grid
      </button>
      {node ? <TableView node={node} /> : null}
      {pending && (
        <button
          onClick={() => {
            setPending(null);
            pending.finish();
          }}
        >
          {pending.label}
        </button>
      )}
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <ProjectProvider>
    <LayoutProvider>
      <SearchProvider>
        <RefreshFixture />
      </SearchProvider>
    </LayoutProvider>
  </ProjectProvider>,
);
