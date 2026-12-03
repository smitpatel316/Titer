import { useState } from "react";
import { createRoot } from "react-dom/client";
import { AiConnectionsDialog } from "../../src/components/ai-connections-dialog";
import { BackupRecoveryDialog } from "../../src/components/backup-recovery-dialog";
import { ExportAllDialog } from "../../src/components/export-all-dialog";
import { ScriptDialog } from "../../src/components/script-dialog";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import "../../src/styles.css";

const backup = {
  identity: "untitled:test",
  entry: {
    key: "test",
    display_name: "Example project",
    source_path: null,
    saved_at_ms: 1795485090205,
    source_mtime_ms: null,
    size_bytes: 1000,
  },
};

function ProjectDialogs() {
  const { loadProject, openSelector } = useProjectStore();
  const [showRecovery, setShowRecovery] = useState(false);

  const showBatchExport = () => {
    loadProject({
      nodes: { graph: { id: "graph", type: "graph", name: "Response", parentId: null } },
      rootOrder: ["graph"],
      childOrder: {},
      activeNodeId: "graph",
      filePath: null,
    });
    openSelector({ kind: "export-all-graphs" });
  };

  return (
    <>
      <button type="button" onClick={() => openSelector({ kind: "script" })}>Open script editor</button>
      <button type="button" onClick={() => setShowRecovery(true)}>Review backup</button>
      <button type="button" onClick={showBatchExport}>Open batch export</button>
      <button type="button" onClick={() => openSelector({ kind: "ai-connections" })}>Open AI Connections</button>
      <ScriptDialog onSave={() => {}} onSaveAs={async () => {}} />
      <BackupRecoveryDialog recovery={showRecovery ? backup : null} onChoose={() => setShowRecovery(false)} />
      <ExportAllDialog />
      <AiConnectionsDialog />
    </>
  );
}

createRoot(document.getElementById("root")!).render(
  <ProjectProvider>
    <ProjectDialogs />
  </ProjectProvider>,
);
