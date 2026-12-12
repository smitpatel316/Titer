import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { ConvertToNestedDialog } from "../../src/components/convert-to-nested-dialog";
import { TestAdvisorDialog } from "../../src/components/test-advisor-dialog";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import "../../src/styles.css";

function DialogsA11yHarness() {
  const { loadProject, openSelector, selector } = useProjectStore();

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
      <p data-testid="active-selector">{selector?.kind ?? "none"}</p>
      <TestAdvisorDialog />
      <ConvertToNestedDialog />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <ProjectProvider>
    <DialogsA11yHarness />
  </ProjectProvider>,
);
