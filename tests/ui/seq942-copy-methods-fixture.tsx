import * as React from "react";
import { createRoot } from "react-dom/client";
import { AnalysisResultsView } from "../../src/views/analyses/analysis-results-view";
import { EXPORT_SIZE_PRESETS, exportFinalWidthIn, journalSizeOptions } from "../../src/views/graphs/graph-export";
import type { AnalysisResult } from "../../src/stats/types";
import "../../src/styles.css";

// Seq 942 fixture: a real-shaped Welch t result (the same numbers the
// plane26 pins hand-derive) rendered through the real results view, so
// the spec drives the actual Copy methods button with a mocked
// clipboard. Below it, the export size picker data (the same composed
// EXPORT_SIZE_PRESETS + journalSizeOptions list and exportFinalWidthIn
// resolution the graph Format panel uses) with a journal preset selected.
const result = {
  testType: "compare-two-groups",
  subtitle: "Welch's t test",
  analyzed: {
    sets: [
      { name: "Ctrl", n: 15 },
      { name: "Treated", n: 15 },
    ],
    how: "vs",
    left: [],
  },
  summary:
    "Ctrl's mean (10.25) is lower than Treated's (12.75): Ctrl − Treated is -2.5 (95% CI -4.957 to -0.043), a significant difference (P = 0.0463).",
  checks: [
    { ok: true, text: "Normality of residuals (Shapiro-Wilk): consistent with a normal distribution (P = 0.31)." },
  ],
  stats: [
    { label: "t", value: 2.137 },
    { label: "df", value: 17.537 },
    { label: "P value", value: 0.0463, p: true },
    { label: "Mean difference", value: 2.5 },
    { label: "95% CI lower", value: 0.043 },
    { label: "95% CI upper", value: 4.957 },
    { label: "Cohen's d", value: 0.781 },
    { label: "Cohen's d 95% CI lower", value: 0.032 },
    { label: "Cohen's d 95% CI upper", value: 1.524 },
  ],
  groups: [
    {
      name: "Ctrl",
      n: 15,
      mean: 10.25,
      median: 10.2,
      sd: 3.1,
      sem: 0.8,
      sum: 153.75,
      min: 5,
      max: 16,
      q1: 8,
      q3: 12,
      range: 11,
      skewness: 0.1,
      kurtosis: 0,
      cv: 30,
      geoMean: 9.8,
      ciLow: 8.5,
      ciHigh: 12,
    },
    {
      name: "Treated",
      n: 15,
      mean: 12.75,
      median: 12.6,
      sd: 3.4,
      sem: 0.88,
      sum: 191.25,
      min: 7,
      max: 19,
      q1: 10,
      q3: 15,
      range: 12,
      skewness: 0.2,
      kurtosis: 0,
      cv: 27,
      geoMean: 12.2,
      ciLow: 10.9,
      ciHigh: 14.6,
    },
  ],
  notes: "Welch's t test.",
} as unknown as AnalysisResult;

function Harness() {
  const [size, setSize] = React.useState("journal-nature-single");
  const widthIn = exportFinalWidthIn(size, undefined, "in");
  return (
    <div className="flex flex-col gap-4 p-4">
      <AnalysisResultsView
        result={result}
        params={{ paired: false, gaussian: true, equalVariance: false, ratio: false, tails: "two-sided" }}
      />
      <label>
        Size (final width)
        <select data-testid="journal-size-select" value={size} onChange={(e) => setSize(e.target.value)}>
          {[...EXPORT_SIZE_PRESETS, ...journalSizeOptions()].map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </label>
      <p data-testid="journal-resolved-width">
        {widthIn === undefined ? "graph own size" : `${widthIn.toFixed(3)} in`}
      </p>
    </div>
  );
}

createRoot(document.getElementById("root")!).render(<Harness />);
