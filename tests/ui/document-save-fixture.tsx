// The Tauri mock MUST load first (see tauri-internals-mock.ts): the app's
// `native` module reads `isNative` once at load time.
import { setTauriInvokeHandler } from "./tauri-internals-mock";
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

setTauriInvokeHandler((command: string, args?: unknown) => {
  if (command === "plugin:dialog|save") {
    return new Promise<string>((resolve) => {
      reportPending({ label: "Choosing save path", finish: () => resolve("/example/saved.hlx") });
    });
  }
  if (command === "plugin:dialog|open") {
    return new Promise<string>((resolve) => {
      reportPending({ label: "Choosing move folder", finish: () => resolve("/example/moved") });
    });
  }
  if (command === "plugin:dialog|message" || command === "dialog_message") {
    // The Revert confirm's OK button reads "Revert"; alerts ignore the answer.
    return Promise.resolve("Revert");
  }
  if (command.startsWith("dialog_gate_")) return Promise.resolve(undefined);
  if (command === "plugin:app|version") return Promise.resolve("2.0.30");
  if (command === "plugin:event|listen") return Promise.resolve(1);
  if (command === "plugin:event|unlisten") return Promise.resolve(undefined);
  // Mount-time bookkeeping with no fixture-visible effect.
  if (command === "set_recent_documents") return Promise.resolve(undefined);
  if (command === "set_document") return Promise.resolve(undefined);
  if (command === "take_opening") return Promise.resolve(null);
  if (command === "plugin:window|is_focused") return Promise.resolve(true);
  if (command === "move_file") {
    return new Promise<void>((resolve) => {
      reportPending({ label: "Moving Alpha", finish: resolve });
    });
  }
  if (command === "backup_status") return Promise.resolve(null);
  if (command === "backup_write") return Promise.resolve({ key: "backup" });
  if (command === "read_text") {
    if (++reads === 1) return Promise.resolve(savedFile());
    return new Promise<string>((resolve) => {
      reportPending({ label: "Reading Alpha", finish: () => resolve(savedFile()) });
    });
  }
  if (command === "write_file") {
    const text = new TextDecoder().decode(args as Uint8Array);
    return new Promise<void>((resolve) => {
      reportPending({ label: text.includes("Alpha") ? "Writing Alpha" : "Writing Beta", finish: resolve });
    });
  }
  return Promise.reject(new Error(`Unexpected native command: ${command}`));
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
          Open {tab.title}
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
      <button onClick={() => void document.moveProject().then((ok) => setResult(ok ? "Move complete" : "Move failed"))}>
        Move To
      </button>
      <button onClick={() => void document.renameProject("Alpha2").then((ok) => setResult(ok ? "Rename complete" : "Rename failed"))}>
        Rename
      </button>
      {pending && (
        <button onClick={() => { setPending(null); pending.finish(); }}>{pending.label}</button>
      )}
      <output>{result}</output>
    </>
  );
}

createRoot(document.getElementById("root")!).render(<ProjectProvider><SaveFixture /></ProjectProvider>);
