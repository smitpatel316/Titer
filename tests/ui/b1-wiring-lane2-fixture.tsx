// Sweep 173 B1 lane 2 fixture: the Compare dialog, the Run Script
// dry-run preview, and the RO-Crate/provenance export actions over a
// seeded project (mocked Tauri bridge, headless). The incoming .hlx
// is seeded into the mock FS; the probe line renders the live sheet
// names so the spec can see exactly what an apply changed.
import { tauriMock } from "./tauri-internals-mock";
import * as React from "react";
import { createRoot } from "react-dom/client";
import { ProjectDiffDialog } from "../../src/components/project-diff-dialog";
import { ScriptDialog } from "../../src/components/script-dialog";
import { exportProvenanceWithPanel, exportRoCrateWithPanel } from "../../src/lib/repro-export";
import { serializeProjectFile } from "../../src/lib/project-file";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import type { ProjectNode } from "../../src/store/types";
import "../../src/styles.css";

const table = (id: string, name: string, rows: string[][]): ProjectNode =>
  ({
    id,
    type: "table",
    name,
    parentId: null,
    tableType: "column",
    data: { columns: ["Title", "Ctrl", "Drug"], rows },
  }) as unknown as ProjectNode;

const current = {
  nodes: {
    t1: table("t1", "ELISA", [
      ["1", "10", "20"],
      ["2", "11", "22"],
    ]),
    t2: table("t2", "Old Sheet", [["1", "5", "6"]]),
  },
  rootOrder: ["t1", "t2"],
  childOrder: { t1: [], t2: [] },
  activeNodeId: "t1",
  filePath: null,
};

// The other file: t1 modified (one cell), t2 removed, t3 added.
const incoming = {
  nodes: {
    t1: table("t1", "ELISA", [
      ["1", "10", "25"],
      ["2", "11", "22"],
    ]),
    t3: table("t3", "New Plate", [["1", "9", "9"]]),
  },
  rootOrder: ["t1", "t3"],
  childOrder: { t1: [], t3: [] },
  activeNodeId: "t1",
};
tauriMock.setFile(
  "/mock/other.hlx",
  serializeProjectFile(incoming as Parameters<typeof serializeProjectFile>[0]),
);

function Harness() {
  const store = useProjectStore();
  const loaded = React.useRef(false);
  React.useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    store.loadProject(current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const names = Object.values(store.nodes)
    .map((node) => node.name)
    .sort()
    .join(", ");
  const project = {
    nodes: store.nodes,
    rootOrder: store.rootOrder,
    childOrder: store.childOrder,
    projectName: "Lane Two",
  };
  return (
    <main className="p-6">
      <p data-testid="sheet-names">{names}</p>
      <button type="button" onClick={() => store.openSelector({ kind: "project-diff" })}>
        Open Compare
      </button>
      <button type="button" onClick={() => store.openSelector({ kind: "script" })}>
        Open Run Script
      </button>
      <button type="button" onClick={() => void exportRoCrateWithPanel(project)}>
        Export RO-Crate
      </button>
      <button type="button" onClick={() => void exportProvenanceWithPanel(project)}>
        Export Provenance
      </button>
      <ProjectDiffDialog />
      <ScriptDialog onSave={() => {}} onSaveAs={async () => {}} />
    </main>
  );
}

createRoot(document.getElementById("root")!).render(
  <ProjectProvider>
    <Harness />
  </ProjectProvider>,
);
