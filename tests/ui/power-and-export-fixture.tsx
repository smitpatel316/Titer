import * as React from "react";
import { createRoot } from "react-dom/client";
import { SampleSizePowerDialog } from "../../src/components/sample-size-power-dialog";
import { TableDataExportDialog } from "../../src/components/table-data-export-dialog";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import "../../src/styles.css";

function Harness() {
  const { loadProject, openSelector, selector } = useProjectStore();
  const loaded = React.useRef(false);

  React.useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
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
    <div className="flex gap-2 p-4">
      <button type="button" onClick={() => openSelector({ kind: "sample-size-power" })}>
        Open Power Calculator
      </button>
      <button type="button" onClick={() => openSelector({ kind: "export-table-data", tableId: "t1", format: "csv" })}>
        Open Table Export
      </button>
      <p data-testid="active-selector">{selector?.kind ?? "none"}</p>
      <SampleSizePowerDialog />
      <TableDataExportDialog />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <ProjectProvider>
    <Harness />
  </ProjectProvider>,
);
