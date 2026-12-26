import { useState } from "react";
import { createRoot } from "react-dom/client";
import { RScriptDialog } from "../../src/components/r-script-dialog";
import type { ProjectRScriptInput } from "../../src/lib/r-script-batch";
import type { AnalysisType } from "../../src/stats/types";
import type { TableData } from "../../src/store/types";

const TABLE: TableData = {
  columns: ["Title", "Ctrl", "Drug"],
  rows: [
    ["1", "10", "25"],
    ["2", "12", "29"],
    ["3", "11", "27"],
  ],
};

const INPUTS: ProjectRScriptInput[] = [
  {
    analysisId: "a1",
    analysisType: "descriptive-statistics",
    title: "Baseline Stats",
    tableName: "Assay",
    data: TABLE,
  },
  {
    analysisId: "u1",
    analysisType: "custom-unsupported" as AnalysisType,
    title: "Unsupported Op",
    data: TABLE,
  },
];

function Fixture() {
  const [downloaded, setDownloaded] = useState("none");
  return (
    <main>
      <RScriptDialog
        open
        onClose={() => undefined}
        inputs={INPUTS}
        onDownloadScript={(filename, script) =>
          setDownloaded(`${filename}:${script.startsWith("#!/usr/bin/env Rscript")}`)
        }
      />
      <p id="downloaded">{downloaded}</p>
    </main>
  );
}

createRoot(document.getElementById("root")!).render(<Fixture />);
