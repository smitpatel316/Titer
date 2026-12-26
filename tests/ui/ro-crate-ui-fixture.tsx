import { createRoot } from "react-dom/client";
import { RoCrateDialog } from "../../src/components/ro-crate-dialog";
import type { ProvenanceProjectInput } from "../../src/lib/provenance";
import type { RoCrateInspectionResult } from "../../src/lib/ro-crate";
import type { ProjectNode } from "../../src/store/types";

const PROJECT: ProvenanceProjectInput = {
  rootOrder: ["t1"],
  childOrder: { t1: [] },
  nodes: {
    t1: {
      id: "t1",
      type: "table",
      name: "Assay",
      parentId: null,
      tableType: "column",
      data: {
        columns: ["Title", "Ctrl", "Drug"],
        rows: [
          ["1", "10", "25"],
          ["2", "12", "28"],
        ],
      },
    } as unknown as ProjectNode,
  },
};

const params = new URLSearchParams(window.location.search);
const initialInspection: RoCrateInspectionResult =
  params.get("mode") === "tampered"
    ? {
        valid: false,
        metadataFound: true,
        contextOk: true,
        checkedFiles: ["project.hlx", "report.md"],
        missingFiles: ["tables/Assay.csv"],
        mismatchedFiles: [{ path: "report.md", expected: "aaa", actual: "bbb" }],
        errors: ["SHA-256 mismatch detected."],
      }
    : {
        valid: true,
        metadataFound: true,
        contextOk: true,
        checkedFiles: ["project.hlx", "report.md"],
        missingFiles: [],
        mismatchedFiles: [],
        errors: [],
      };

function Fixture() {
  return (
    <main>
      <RoCrateDialog
        open
        onClose={() => undefined}
        project={PROJECT}
        defaultTitle="Lab Study"
        initialInspection={initialInspection}
      />
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
