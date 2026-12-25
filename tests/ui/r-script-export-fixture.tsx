import { createRoot } from "react-dom/client";
import { AnalysisResultsView } from "../../src/views/analyses/analysis-results-view";
import type { AnalysisResult } from "../../src/stats/types";
import type { TableData } from "../../src/store/types";
import "../../src/styles.css";

const SAMPLE_TABLE: TableData = {
  columns: ["Title", "Control", "Treated"],
  rows: [
    ["R1", "10.1", "14.2"],
    ["R2", "10.5", "15.1"],
    ["R3", "9.8", "13.9"],
    ["R4", "10.3", "16.0"],
    ["R5", "10.3", "14.8"],
  ],
};

const SAMPLE_RESULT: AnalysisResult = {
  testType: "compare-two-groups",
  subtitle: "Unpaired t test",
  summary: "Treated differed significantly from Control.",
  stats: [
    { label: "t", value: 4.12 },
    { label: "df", value: 8 },
    { label: "P value", value: 0.0033, p: true },
  ],
  groups: [
    { name: "Control", n: 5, mean: 10.2, sd: 0.25, sem: 0.11, median: 10.3 },
    { name: "Treated", n: 5, mean: 14.8, sd: 0.82, sem: 0.37, median: 14.8 },
  ],
  notes: "Two-tailed test at alpha = 0.05.",
};

createRoot(document.getElementById("root")!).render(
  <main className="p-6">
    <AnalysisResultsView
      result={SAMPLE_RESULT}
      checkInR={{ data: SAMPLE_TABLE }}
    />
  </main>,
);
