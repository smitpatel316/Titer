// Plane30 lane D fixture: the real ImportDialog over a synthetic
// microplate export, and the real AnalysisWizard for ICC on a small
// raters table. The native bridge is the stock mocked one (fixtures.ts);
// nothing here touches native dialogs.
import { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { ImportDialog } from "../../src/views/tables/import-dialog";
import { AnalysisWizard } from "../../src/views/analyses/analysis-wizard";
import { computeImport, type ImportChoices, type ImportOffer } from "../../src/lib/import-choices";
import { ProjectProvider, useProjectStore } from "../../src/store/use-project-store";
import "../../src/styles.css";

const PLATE_CSV = [
  "Synthetic Absorbance Plate",
  "Plate Type: 96-well",
  "Wavelength: 450 nm",
  "",
  ",1,2,3,4,5,6,7,8,9,10,11,12",
  "A,0.052,0.061,0.058,0.199,0.412,0.803,1.204,0.071,0.066,0.059,0.055,0.050",
  "B,0.049,0.057,0.063,0.221,0.455,0.861,1.310,0.074,0.062,0.058,0.052,0.049",
  "C,0.056,0.060,0.059,0.205,0.430,0.824,1.255,0.069,0.065,0.060,0.054,0.051",
  "D,0.051,0.059,0.062,0.213,0.442,0.845,1.281,0.072,0.063,0.057,0.053,0.052",
].join("\n");

function Harness() {
  const { loadProject, openSelector, nodes } = useProjectStore();
  const [offer, setOffer] = useState<ImportOffer | null>(null);
  const [confirmed, setConfirmed] = useState<string>("");

  useEffect(() => {
    loadProject({
      nodes: {
        t1: {
          id: "t1",
          type: "table",
          name: "Raters",
          tableType: "column",
          parentId: null,
          data: {
            columns: ["Title", "J1", "J2", "J3"],
            rows: [
              ["S1", "9", "6", "8"],
              ["S2", "8", "7", "9"],
              ["S3", "6", "5", "7"],
              ["S4", "10", "9", "8"],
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
    .map((n) => ({ id: n.id, analysisType: n.analysisType, analysisParams: n.analysisParams }));

  const confirm = (choices: ImportChoices) => {
    if (!offer) return;
    setConfirmed(JSON.stringify(computeImport(offer, choices).rows.slice(0, 3)));
    setOffer(null);
  };

  return (
    <div className="p-4 flex flex-col gap-3">
      <div className="flex gap-2">
        <button
          type="button"
          onClick={() =>
            setOffer({ name: "plate-reader.csv", path: "/simulated/plate-reader.csv", text: PLATE_CSV, xlsxRows: null, sheetName: null, otherSheets: [] })
          }
        >
          Open plate import
        </button>
        <button type="button" onClick={() => openSelector({ kind: "analysis-params", tableId: "t1", testType: "icc" })}>
          Open ICC wizard
        </button>
      </div>
      <pre data-testid="analyses-json">{JSON.stringify(analyses)}</pre>
      <pre data-testid="confirmed-rows">{confirmed}</pre>
      {offer && (
        <ImportDialog offer={offer} insertionPoint={null} onConfirm={confirm} onCancel={() => setOffer(null)} onChooseFile={() => {}} />
      )}
      <AnalysisWizard />
    </div>
  );
}

createRoot(document.getElementById("root")!).render(
  <ProjectProvider>
    <Harness />
  </ProjectProvider>,
);
