import { createRoot } from "react-dom/client";
import { AnalysisResultsView } from "../../src/views/analyses/analysis-results-view";
import type { AnalysisResult } from "../../src/stats/types";
import "../../src/styles.css";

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
    { name: "Control", n: 5, mean: 10.2, sd: 1.1, sem: 0.49, median: 10.1 },
    { name: "Treated", n: 5, mean: 14.8, sd: 2.2, sem: 0.98, median: 14.5 },
  ],
  checks: [{ ok: true, text: "Normality passed in both groups." }],
  notes: "Two-tailed test at alpha = 0.05.",
};

createRoot(document.getElementById("root")!).render(
  <main className="p-6">
    <AnalysisResultsView result={SAMPLE_RESULT} />
  </main>,
);
