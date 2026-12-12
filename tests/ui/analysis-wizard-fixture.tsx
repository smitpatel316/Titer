import { useEffect } from "react";
import { createRoot } from "react-dom/client";
import { AnalysisWizard } from "../../src/views/analyses/analysis-wizard";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import "../../src/styles.css";

function AnalysisWizardHarness() {
  const { loadProject, openSelector, nodes, selector } = useProjectStore();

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

  const analyses = Object.values(nodes)
    .filter((n) => n.type === "analysis")
    .map((n) => ({
      id: n.id,
      analysisType: n.analysisType,
      analysisParams: n.analysisParams,
    }));

  const firstAnalysis = analyses[0];

  return (
    <div className="p-4 flex flex-col gap-3">
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() => openSelector({ kind: "analysis-params", tableId: "t1", testType: "compare-two-groups" })}
        >
          Open Compare Two Groups
        </button>
        <button
          type="button"
          disabled={!firstAnalysis}
          onClick={() => firstAnalysis && openSelector({ kind: "edit-analysis-params", nodeId: firstAnalysis.id })}
        >
          Edit First Analysis
        </button>
      </div>
      <p data-testid="active-selector">{selector?.kind ?? "none"}</p>
      <pre data-testid="analyses-json">{JSON.stringify(analyses)}</pre>
      <AnalysisWizard />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <ProjectProvider>
    <AnalysisWizardHarness />
  </ProjectProvider>,
);
