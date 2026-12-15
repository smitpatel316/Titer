import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { StatusBar } from "../../src/components/status-bar";
import { clearSaveFailure, noteSaveFailure } from "../../src/lib/save-status";
import { setLoadWarnings } from "../../src/lib/load-warnings";
import { setUpdateStatus } from "../../src/lib/update-status";
import { LayoutProvider, useLayout } from "../../src/store/use-layout";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import "../../src/styles.css";

function StatusLiveHarness() {
  const { activeTabId, loadProject, renameNode, setActiveNode } = useProjectStore();
  const { setLayout } = useLayout();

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
            ],
          },
        },
        t2: {
          id: "t2",
          type: "table",
          name: "Second Table",
          tableType: "column",
          parentId: null,
          data: {
            columns: ["Title", "Ctrl"],
            rows: [["R1", "3"]],
          },
        },
      },
      rootOrder: ["t1", "t2"],
      childOrder: { t1: [], t2: [] },
      activeNodeId: "t1",
      filePath: null,
    });
  }, [loadProject]);

  return (
    <div className="flex h-screen flex-col">
      <div className="flex flex-col gap-2 p-4">
        <button
          type="button"
          onClick={() =>
            noteSaveFailure(
              activeTabId,
              true,
              "the folder is read-only and the disk is full — Titer could not write the project file anywhere",
            )
          }
        >
          Trigger save failure
        </button>
        <button type="button" onClick={() => clearSaveFailure(activeTabId)}>
          Clear save failure
        </button>
        <button
          type="button"
          onClick={() =>
            setLoadWarnings(activeTabId, [
              "Panel X couldn't be read as it was.",
              "Linked image Y is missing.",
            ])
          }
        >
          Trigger load warnings
        </button>
        <button type="button" onClick={() => setUpdateStatus("Downloading Titer 9.9.9…")}>
          Trigger update status
        </button>
        <button type="button" onClick={() => setUpdateStatus(null)}>
          Clear update status
        </button>
        <button type="button" onClick={() => setActiveNode("t2")}>
          Switch sheet
        </button>
        <button type="button" onClick={() => renameNode("t1", "Renamed Groups")}>
          Make undoable edit
        </button>
        <button type="button" onClick={() => setLayout({ terminal: true })}>
          Show terminal toggle state
        </button>
      </div>
      <div className="flex-1" />
      <StatusBar />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <ProjectProvider>
    <LayoutProvider>
      <StatusLiveHarness />
    </LayoutProvider>
  </ProjectProvider>,
);
