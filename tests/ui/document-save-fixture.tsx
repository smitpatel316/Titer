import { useState } from "react";
import { createRoot } from "react-dom/client";
import { serializeProjectFile } from "../../src/lib/project-file";
import { useDocument } from "../../src/store/use-document";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";

type Pending = { label: string; finish: () => void };
let reportPending: (pending: Pending | null) => void;
let reads = 0;
const savedFile = () => serializeProjectFile({
  nodes: { table: { id: "table", type: "table", parentId: null, name: "Data", tableType: "column",
    data: { columns: ["Title", "A"], rows: [["one", "1"]] } } },
  rootOrder: ["table"],
  childOrder: { table: [] },
  activeNodeId: "table",
  projectName: "Saved Alpha",
});

Object.defineProperty(window, "__TAURI_INTERNALS__", {
  value: {
    invoke: (command: string, args: Uint8Array) => {
      if (command === "plugin:dialog|save") {
        return new Promise<string>((resolve) => {
          reportPending({ label: "Choosing save path", finish: () => resolve("/example/saved.hlx") });
        });
      }
      if (command === "read_text") {
        if (++reads === 1) return Promise.resolve(savedFile());
        return new Promise<string>((resolve) => {
          reportPending({ label: "Reading Alpha", finish: () => resolve(savedFile()) });
        });
      }
      if (command === "write_file") {
        const text = new TextDecoder().decode(args);
        return new Promise<void>((resolve) => {
          reportPending({ label: text.includes("Alpha") ? "Writing Alpha" : "Writing Beta", finish: resolve });
        });
      }
      return Promise.reject(new Error(`Unexpected native command: ${command}`));
    },
  },
});

const project = (name: string) => ({
  nodes: {}, rootOrder: [], childOrder: {}, activeNodeId: null, projectName: name,
  filePath: `/example/${name}.hlx`, edited: true,
});

function SaveFixture() {
  const store = useProjectStore();
  const document = useDocument();
  const [pending, setPending] = useState<Pending | null>(null);
  const [result, setResult] = useState("");
  reportPending = setPending;

  const setup = () => {
    const alpha = store.activeTabId;
    store.loadProject(project("Alpha"));
    const beta = store.openTab();
    store.loadProjectIntoTab(beta, project("Beta"));
    store.activateTab(alpha);
  };

  return (
    <>
      <button onClick={setup}>Set up projects</button>
      {store.tabs.map((tab) => (
        <button key={tab.id} onClick={() => store.activateTab(tab.id)}>
          Open {store.getTabState(tab.id)?.projectName ?? "tab"}
        </button>
      ))}
      <p>{store.projectName} | {store.filePath} | {store.isDirty ? "edited" : "clean"}</p>
      <button onClick={() => void document.save(true).then((ok) => setResult(ok ? "Save complete" : "Save failed"))}>
        Save As
      </button>
      <button onClick={() => void document.saveCopy().then((ok) => setResult(ok ? "Copy complete" : "Copy failed"))}>
        Save a Copy
      </button>
      <button onClick={() => void document.revertToSaved().then(() => setResult("Revert complete"))}>
        Revert to Saved
      </button>
      {pending && (
        <button onClick={() => { setPending(null); pending.finish(); }}>{pending.label}</button>
      )}
      <output>{result}</output>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<ProjectProvider><SaveFixture /></ProjectProvider>);
