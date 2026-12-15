import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ConvertToNestedDialog } from "../../src/components/convert-to-nested-dialog";
import { ConvertNestedImportDialog } from "../../src/components/convert-nested-import-dialog";
import { TestAdvisorDialog } from "../../src/components/test-advisor-dialog";
import { StartupGuideDialog } from "../../src/components/startup-guide-dialog";
import { BackupRecoveryDialog } from "../../src/components/backup-recovery-dialog";
import { RenameDialog } from "../../src/components/rename-dialog";
import { UniversalModal } from "../../src/components/universal-modal";
import { ImportDialog } from "../../src/views/tables/import-dialog";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import "../../src/styles.css";

function DialogsA11yHarness() {
  const { loadProject, openSelector, selector } = useProjectStore();
  const [guideOpen, setGuideOpen] = useState(false);
  const [recovery, setRecovery] = useState<Parameters<typeof BackupRecoveryDialog>[0]["recovery"]>(null);
  const [recoveryChoice, setRecoveryChoice] = useState("none");
  const [universalOpen, setUniversalOpen] = useState(false);
  const [universalPick, setUniversalPick] = useState("none");
  const [importOpen, setImportOpen] = useState(false);
  const [importResult, setImportResult] = useState("none");

  useEffect(() => {
    loadProject({
      nodes: {
        t1: {
          id: "t1",
          type: "table",
          name: "Dose Groups",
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
      },
      rootOrder: ["t1"],
      childOrder: { t1: [] },
      activeNodeId: "t1",
      filePath: null,
    });
  }, [loadProject]);

  return (
    <div className="p-4">
      <button type="button" onClick={() => openSelector({ kind: "test-advisor", tableId: "t1" })}>
        Open Test Advisor
      </button>
      <button type="button" onClick={() => openSelector({ kind: "convert-to-nested", tableId: "t1" })}>
        Open Convert To Nested
      </button>
      <button type="button" onClick={() => openSelector({ kind: "convert-nested-import", tableId: "t1" })}>
        Open Convert Nested Import
      </button>
      <button type="button" onClick={() => openSelector({ kind: "rename-project" })}>
        Open Rename
      </button>
      <button type="button" onClick={() => setGuideOpen(true)}>
        Open Startup Guide
      </button>
      <button
        type="button"
        onClick={() =>
          setRecovery({
            identity: "fixture",
            entry: {
              key: "k1",
              display_name: "Fixture.hlx",
              source_path: null,
              saved_at_ms: 1700000000000,
              source_mtime_ms: null,
              size_bytes: 10,
            },
          })
        }
      >
        Open Backup Recovery
      </button>
      <button type="button" onClick={() => setUniversalOpen(true)}>
        Open Universal List
      </button>
      <button type="button" onClick={() => setImportOpen(true)}>
        Open Import Choices
      </button>
      <p data-testid="active-selector">{selector?.kind ?? "none"}</p>
      <p data-testid="recovery-choice">{recoveryChoice}</p>
      <p data-testid="universal-pick">{universalPick}</p>
      <p data-testid="import-result">{importResult}</p>
      <TestAdvisorDialog />
      <ConvertToNestedDialog />
      <ConvertNestedImportDialog />
      <RenameDialog defaultName="Fixture.hlx" onRename={() => {}} />
      <StartupGuideDialog open={guideOpen} onClose={() => setGuideOpen(false)} />
      <BackupRecoveryDialog
        recovery={recovery}
        onChoose={(choice) => {
          setRecoveryChoice(choice);
          setRecovery(null);
        }}
      />
      <UniversalModal
        open={universalOpen}
        title="Pick a dataset"
        options={[
          { value: "a", label: "Alpha" },
          { value: "b", label: "Beta" },
          { value: "c", label: "Gamma" },
        ]}
        onSelect={(v) => {
          setUniversalPick(v);
          setUniversalOpen(false);
        }}
        onClose={() => setUniversalOpen(false)}
      />
      {importOpen && (
        <ImportDialog
          offer={{ name: "data.csv", path: null, text: "x,y\n1,2\n3,4", xlsxRows: null, sheetName: null, otherSheets: [] }}
          insertionPoint={null}
          onConfirm={() => {
            setImportResult("confirmed");
            setImportOpen(false);
          }}
          onCancel={() => {
            setImportResult("cancelled");
            setImportOpen(false);
          }}
          onChooseFile={() => {}}
        />
      )}
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <ProjectProvider>
    <DialogsA11yHarness />
  </ProjectProvider>,
);
